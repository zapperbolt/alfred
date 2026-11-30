// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { memoryStore } from './outbox';
import { chooseMime, RecorderError, startRecording } from './recorder';

class FakeRecorder {
	static instances: FakeRecorder[] = [];
	static supported = ['audio/mp4'];
	static isTypeSupported(t: string) {
		return FakeRecorder.supported.includes(t);
	}
	state = 'inactive';
	ondataavailable: ((e: { data: Blob }) => void) | null = null;
	onstop: (() => void) | null = null;
	constructor(
		public stream: unknown,
		public opts: { mimeType: string }
	) {
		FakeRecorder.instances.push(this);
	}
	start() {
		this.state = 'recording';
	}
	requestData() {}
	stop() {
		this.state = 'inactive';
		queueMicrotask(() => this.onstop?.());
	}
	emit(data: Blob) {
		this.ondataavailable?.({ data });
	}
}

function stubMedia(getUserMedia: () => Promise<unknown>) {
	vi.stubGlobal('MediaRecorder', FakeRecorder);
	Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });
}
const stream = { getTracks: () => [{ stop() {} }] };
const tick = () => new Promise((r) => setTimeout(r, 0));

afterEach(() => {
	vi.unstubAllGlobals();
	FakeRecorder.instances = [];
	FakeRecorder.supported = ['audio/mp4'];
});

describe('recorder', () => {
	it('picks audio/mp4 on Safari', () => {
		stubMedia(async () => stream);
		expect(chooseMime()).toBe('audio/mp4');
	});
	it('reports a denied microphone', async () => {
		stubMedia(async () => {
			throw new DOMException('no', 'NotAllowedError');
		});
		await expect(startRecording({ store: memoryStore(), clientId: 'r1' })).rejects.toMatchObject({ code: 'denied' });
		await expect(startRecording({ store: memoryStore(), clientId: 'r1' })).rejects.toBeInstanceOf(RecorderError);
	});
	it('reports a browser without MediaRecorder', async () => {
		Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: async () => stream } });
		vi.stubGlobal('MediaRecorder', undefined);
		await expect(startRecording({ store: memoryStore(), clientId: 'r1' })).rejects.toMatchObject({ code: 'unsupported' });
	});
	it('recorder keeps chunks when hidden (senate D10)', async () => {
		stubMedia(async () => stream);
		const store = memoryStore();
		await startRecording({ store, clientId: 'r1' });
		const rec = FakeRecorder.instances[0];
		for (const s of ['a', 'b', 'c']) rec.emit(new Blob([s]));
		Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
		document.dispatchEvent(new Event('visibilitychange'));
		await tick();
		await tick();
		const [item] = await store.all();
		expect(item.kind).toBe('audio');
		expect(item.parts![0].chunks).toHaveLength(3);
		expect(item.finalised).toBe(true);
	});
	it('a long recording chains into a new segment instead of stopping', async () => {
		vi.useFakeTimers();
		stubMedia(async () => stream);
		const store = memoryStore();
		const r = await startRecording({ store, clientId: 'r1', segmentMs: 1000 });
		FakeRecorder.instances[0].emit(new Blob(['a']));
		await vi.advanceTimersByTimeAsync(1001);
		expect(FakeRecorder.instances).toHaveLength(2);
		FakeRecorder.instances[1].emit(new Blob(['b']));
		const item = await r.stop();
		vi.useRealTimers();
		expect(item.parts).toHaveLength(2);
		expect(item.parts!.map((p) => p.chunks.length)).toEqual([1, 1]);
		expect(item.finalised).toBe(true);
	});
});
