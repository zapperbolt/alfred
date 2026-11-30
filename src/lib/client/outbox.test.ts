import { describe, expect, it } from 'vitest';
import { enqueueText, flush, memoryStore, type OutboxItem, type SendResult } from './outbox';

const ok = (capture_id = 'cap'): SendResult => ({ ok: true, capture_id });

describe('outbox', () => {
	it('a sent item leaves the outbox', async () => {
		const store = memoryStore();
		const item = await enqueueText(store, 'hello');
		const r = await flush(store, async () => ok('c1'));
		expect(r.sent).toEqual([{ client_id: item.client_id, capture_id: 'c1' }]);
		expect(await store.all()).toEqual([]);
	});
	it('flush keeps items on 401 and asks for sign-in', async () => {
		const store = memoryStore();
		await enqueueText(store, 'a');
		await enqueueText(store, 'b');
		const r = await flush(store, async () => 'auth');
		expect(r.needsLogin).toBe(true);
		expect(await store.all()).toHaveLength(2);
	});
	it('a failed send stays, with the reason', async () => {
		const store = memoryStore();
		await enqueueText(store, 'a');
		const r = await flush(store, async () => 'retry');
		expect(r.kept).toHaveLength(1);
		expect((await store.all())[0].last_error).toBeTruthy();
	});
	it('two flushes at once send each item once', async () => {
		const store = memoryStore();
		await enqueueText(store, 'a');
		let sends = 0;
		const send = async () => {
			sends++;
			await new Promise((r) => setTimeout(r, 10));
			return ok();
		};
		await Promise.all([flush(store, send), flush(store, send)]);
		expect(sends).toBe(1);
	});
	it('a recording still in progress is not sent', async () => {
		const store = memoryStore();
		const rec: OutboxItem = { client_id: 'r1', kind: 'audio', parts: [{ mime: 'audio/mp4', chunks: [] }], texts: [], finalised: false, created_at: new Date().toISOString() };
		await store.put(rec);
		let sends = 0;
		await flush(store, async () => (sends++, ok()));
		expect(sends).toBe(0);
		expect(await store.all()).toHaveLength(1);
	});
	it('delta IV-C1: a long recording still being saved is not sent, however old it is', async () => {
		const store = memoryStore();
		await store.put({ client_id: 'r1', kind: 'audio', parts: [{ mime: 'audio/mp4', chunks: [] }], texts: [], finalised: false, created_at: new Date(Date.now() - 11 * 60_000).toISOString(), updated_at: new Date().toISOString() });
		let sends = 0;
		await flush(store, async () => (sends++, ok()));
		expect(sends).toBe(0);
	});
	it('delta IV-C2: an item the send removed (silence) is not brought back', async () => {
		const store = memoryStore();
		await store.put({ client_id: 'a1', kind: 'audio', parts: [{ mime: 'audio/webm', chunks: [] }], finalised: true, created_at: new Date().toISOString() });
		const r = await flush(store, async (i) => {
			await store.remove(i.client_id);
			return 'retry';
		});
		expect(await store.all()).toEqual([]);
		expect(r.kept).toEqual([]);
	});
	it('an abandoned recording (app killed mid-recording) is sent after 10 minutes', async () => {
		const store = memoryStore();
		await store.put({ client_id: 'r1', kind: 'audio', parts: [{ mime: 'audio/mp4', chunks: [new Blob(['x'])] }], texts: [], finalised: false, created_at: new Date(Date.now() - 11 * 60_000).toISOString() });
		let sends = 0;
		await flush(store, async () => (sends++, ok()));
		expect(sends).toBe(1);
	});
});
