// Recording that survives interruptions (senate D10): audio is saved to the
// outbox in 5-second slices as it arrives, kept when the app is hidden, and a
// long reflection chains into new 5-minute segments instead of being cut off.
import type { OutboxItem, OutboxStore } from './outbox';

export class RecorderError extends Error {
	constructor(public code: 'denied' | 'unsupported' | 'failed') {
		super(code);
	}
}

const MIMES = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'];

export function chooseMime(): string | null {
	const MR = (globalThis as { MediaRecorder?: typeof MediaRecorder }).MediaRecorder;
	if (!MR) return null;
	return MIMES.find((m) => MR.isTypeSupported?.(m)) ?? '';
}

export type Recording = {
	clientId: string;
	/** Stops and finalises; resolves with the saved outbox item. */
	stop(): Promise<OutboxItem>;
	/** Stops and throws the recording away. */
	cancel(): Promise<void>;
	/** 0–1, for the level meter. */
	level(): number;
};

export async function startRecording(opts: { store: OutboxStore; clientId: string; segmentMs?: number; sliceMs?: number; replyTo?: string | null }): Promise<Recording> {
	const MR = (globalThis as { MediaRecorder?: typeof MediaRecorder }).MediaRecorder;
	if (!MR || !navigator.mediaDevices?.getUserMedia) throw new RecorderError('unsupported');
	let stream: MediaStream;
	try {
		stream = await navigator.mediaDevices.getUserMedia({ audio: true });
	} catch (e) {
		throw new RecorderError(e instanceof DOMException && (e.name === 'NotAllowedError' || e.name === 'SecurityError') ? 'denied' : 'failed');
	}
	const mime = chooseMime() ?? '';
	const item: OutboxItem = { client_id: opts.clientId, kind: 'audio', parts: [], texts: [], finalised: false, created_at: new Date().toISOString(), ...(opts.replyTo ? { reply_to: opts.replyTo } : {}) };
	let writes = Promise.resolve();
	const save = () => (writes = writes.then(() => opts.store.put({ ...item, updated_at: new Date().toISOString(), parts: item.parts!.map((p) => ({ ...p, chunks: [...p.chunks] })) })));

	let recorder: MediaRecorder;
	let stopped = false;
	let segmentTimer: ReturnType<typeof setTimeout> | undefined;

	const begin = () => {
		const part = { mime: mime || 'audio/mp4', chunks: [] as Blob[] };
		item.parts!.push(part);
		recorder = new MR(stream, mime ? { mimeType: mime } : undefined);
		recorder.ondataavailable = (e: BlobEvent) => {
			if (e.data && e.data.size !== 0) {
				part.chunks.push(e.data);
				save();
			}
		};
		recorder.start(opts.sliceMs ?? 5000);
		segmentTimer = setTimeout(rollOver, opts.segmentMs ?? 300_000);
	};
	const endCurrent = () =>
		new Promise<void>((resolve) => {
			if (recorder.state === 'inactive') return resolve();
			recorder.onstop = () => resolve();
			try {
				recorder.requestData();
			} catch {
				/* not recording */
			}
			recorder.stop();
		});
	const rollOver = async () => {
		if (stopped) return;
		await endCurrent();
		if (!stopped) begin();
	};

	// Audio analysis for the level meter, where the browser allows it.
	let analyser: AnalyserNode | null = null;
	try {
		const ctx = new AudioContext();
		analyser = ctx.createAnalyser();
		ctx.createMediaStreamSource(stream).connect(analyser);
	} catch {
		analyser = null;
	}
	const buf = new Uint8Array(256);

	const finish = async (): Promise<OutboxItem> => {
		if (!stopped) {
			stopped = true;
			clearTimeout(segmentTimer);
			document.removeEventListener('visibilitychange', onHidden);
			await endCurrent();
			stream.getTracks().forEach((t) => t.stop());
			item.finalised = true;
			item.parts = item.parts!.filter((p) => p.chunks.length);
			save();
		}
		await writes;
		return item;
	};
	const onHidden = () => {
		if (document.visibilityState === 'hidden') void finish();
	};
	document.addEventListener('visibilitychange', onHidden);

	begin();
	await save();
	return {
		clientId: opts.clientId,
		stop: finish,
		cancel: async () => {
			await finish();
			await opts.store.remove(opts.clientId);
		},
		level: () => {
			if (!analyser) return 0;
			analyser.getByteTimeDomainData(buf);
			let peak = 0;
			for (const v of buf) peak = Math.max(peak, Math.abs(v - 128));
			return Math.min(1, peak / 64);
		}
	};
}
