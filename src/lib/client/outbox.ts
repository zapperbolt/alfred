// The device outbox: every capture is written here before anything is sent,
// and only leaves once the server has it. Nothing said is ever lost.

export type AudioPart = { mime: string; chunks: Blob[] };

export type OutboxItem = {
	client_id: string;
	kind: 'text' | 'audio';
	text?: string;
	/** Audio: one part per 5-minute segment; texts[i] is part i once transcribed. */
	parts?: AudioPart[];
	texts?: string[];
	/** Audio: false while still recording. */
	finalised?: boolean;
	created_at: string;
	/** Audio: when the last chunk was saved. */
	updated_at?: string;
	last_error?: string;
	/** An answer to one of Alfred's questions: the capture it answers. */
	reply_to?: string;
};

export interface OutboxStore {
	all(): Promise<OutboxItem[]>;
	put(item: OutboxItem): Promise<void>;
	remove(clientId: string): Promise<void>;
}

export type SendResult = { ok: true; capture_id: string } | 'auth' | 'retry' | 'transcribe_paused';

export function memoryStore(): OutboxStore {
	const m = new Map<string, OutboxItem>();
	return {
		all: async () => [...m.values()].sort((a, b) => a.created_at.localeCompare(b.created_at)),
		put: async (i) => void m.set(i.client_id, { ...i }),
		remove: async (id) => void m.delete(id)
	};
}

/** IndexedDB "alfred" / "outbox". Survives the app being closed or killed. */
export function idbStore(): OutboxStore {
	const open = () =>
		new Promise<IDBDatabase>((resolve, reject) => {
			const req = indexedDB.open('alfred', 1);
			req.onupgradeneeded = () => req.result.createObjectStore('outbox', { keyPath: 'client_id' });
			req.onsuccess = () => resolve(req.result);
			req.onerror = () => reject(req.error);
		});
	const tx = async <T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>) => {
		const db = await open();
		return new Promise<T>((resolve, reject) => {
			const req = f(db.transaction('outbox', mode).objectStore('outbox'));
			req.onsuccess = () => resolve(req.result);
			req.onerror = () => reject(req.error);
		});
	};
	return {
		all: async () => ((await tx('readonly', (s) => s.getAll())) as OutboxItem[]).sort((a, b) => a.created_at.localeCompare(b.created_at)),
		put: async (i) => void (await tx('readwrite', (s) => s.put(i))),
		remove: async (id) => void (await tx('readwrite', (s) => s.delete(id)))
	};
}

export async function enqueueText(store: OutboxStore, text: string, replyTo?: string | null): Promise<OutboxItem> {
	const item: OutboxItem = { client_id: crypto.randomUUID(), kind: 'text', text, created_at: new Date().toISOString(), ...(replyTo ? { reply_to: replyTo } : {}) };
	await store.put(item);
	return item;
}

const ABANDONED_MS = 10 * 60_000;

function ready(i: OutboxItem): boolean {
	if (i.kind !== 'audio' || i.finalised) return true;
	// The app died mid-recording: nothing has been saved for 10 minutes. A long
	// reflection still being recorded keeps saving a chunk every 5 seconds.
	return Date.now() - Date.parse(i.updated_at ?? i.created_at) > ABANDONED_MS;
}

const running = new WeakMap<OutboxStore, Promise<FlushResult>>();
export type FlushResult = { sent: { client_id: string; capture_id: string }[]; kept: OutboxItem[]; needsLogin: boolean };

/** Sends everything ready, oldest first. One flush at a time per store. */
export function flush(store: OutboxStore, send: (i: OutboxItem) => Promise<SendResult>): Promise<FlushResult> {
	const current = running.get(store);
	if (current) return current;
	const run = (async () => {
		const out: FlushResult = { sent: [], kept: [], needsLogin: false };
		for (const item of await store.all()) {
			if (out.needsLogin || !ready(item)) {
				out.kept.push(item);
				continue;
			}
			let r: SendResult;
			try {
				r = await send(item);
			} catch {
				r = 'retry';
			}
			if (typeof r === 'object') {
				await store.remove(item.client_id);
				out.sent.push({ client_id: item.client_id, capture_id: r.capture_id });
			} else {
				if (r === 'auth') out.needsLogin = true;
				const kept = { ...item, last_error: r === 'transcribe_paused' ? "Alfred's listening is resting until tomorrow." : r === 'auth' ? 'Signed out' : 'Not sent yet' };
				// The send may have saved progress (transcribed parts) on the stored copy,
				// or removed the item (a silent recording): then it stays gone.
				const latest = (await store.all()).find((x) => x.client_id === item.client_id);
				if (!latest) continue;
				await store.put({ ...latest, last_error: kept.last_error });
				out.kept.push({ ...latest, last_error: kept.last_error });
			}
		}
		return out;
	})();
	running.set(store, run);
	run.finally(() => running.delete(store));
	return run;
}
