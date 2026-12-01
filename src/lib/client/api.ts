// Browser calls to Alfred's API.
import type { Capture, JournalRow } from '$lib/server/captures';
import type { ProposedItem } from '$lib/server/extract';
import { idbStore, flush, type OutboxItem, type OutboxStore, type SendResult } from './outbox';

export type { Capture, JournalRow, ProposedItem };
export type CoachReplyView = { capture_id: string; quote: string; question: string; answer_capture_id: string | null; created_at: string };
export type CaptureView = { capture: Capture; journal: JournalRow | null; reply?: CoachReplyView | null };

export class ApiError extends Error {
	constructor(
		public status: number,
		message: string
	) {
		super(message);
	}
}

async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
	const res = await fetch(url, { method, headers: body === undefined ? {} : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
	if (res.status === 401) {
		location.href = '/login';
		throw new ApiError(401, 'Signed out');
	}
	const data = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
	if (!res.ok) throw new ApiError(res.status, data.error ?? data.message ?? 'Something went wrong.');
	return data as T;
}

export const api = {
	capture: (id: string) => call<CaptureView>('GET', `/api/captures/${id}`),
	action: (id: string, action: 'answer' | 'retry' | 'discard' | 'file' | 'keep', body: Record<string, unknown> = {}) =>
		call<CaptureView>('POST', `/api/captures/${id}/${action}`, body),
	create: (kind: string, body: Record<string, unknown>) => call<Record<string, unknown>>('POST', `/api/${kind}`, body),
	patch: (kind: string, id: string, body: Record<string, unknown>) => call<Record<string, unknown>>('PATCH', `/api/${kind}/${id}`, body),
	remove: (kind: string, id: string) => call<{ ok: true }>('DELETE', `/api/${kind}/${id}`),
	toggleHabit: (id: string, date?: string, minimum = false) => call<{ done: boolean }>('POST', `/api/habits/${id}/log`, { date, minimum }),
	post: <T>(url: string, body: Record<string, unknown> = {}) => call<T>('POST', url, body)
};

/** Sends one outbox item: transcribes any audio first, part by part, saving progress. */
export async function sendItem(item: OutboxItem, store: OutboxStore): Promise<SendResult> {
	let raw = item.text ?? '';
	let source: 'voice' | 'text' = 'text';
	if (item.kind === 'audio') {
		source = 'voice';
		const texts = [...(item.texts ?? [])];
		const parts = item.parts ?? [];
		for (let i = texts.length; i < parts.length; i++) {
			const blob = new Blob(parts[i].chunks, { type: parts[i].mime });
			const res = await fetch('/api/transcribe', { method: 'POST', headers: { 'content-type': parts[i].mime.split(';')[0] }, body: blob });
			if (res.status === 401) return 'auth';
			if (res.status === 503) {
				const r = (await res.json().catch(() => ({}))) as { reason?: string };
				return r.reason === 'paused' || r.reason === 'quota' ? 'transcribe_paused' : 'retry';
			}
			if (!res.ok) return 'retry';
			texts.push(((await res.json()) as { text: string }).text);
			await store.put({ ...item, texts });
		}
		raw = texts.join(' ').trim();
		if (!raw) {
			await store.remove(item.client_id); // silence: nothing was said
			return 'retry';
		}
	}
	const res = await fetch('/api/captures', {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ client_id: item.client_id, raw_input: raw, source, reply_to: item.reply_to ?? null })
	});
	if (res.status === 401) return 'auth';
	if (!res.ok) return 'retry';
	return { ok: true, capture_id: ((await res.json()) as Capture).id };
}

let store: OutboxStore | null = null;
export function outbox(): OutboxStore {
	return (store ??= idbStore());
}

export function flushOutbox() {
	const s = outbox();
	return flush(s, (i) => sendItem(i, s));
}
