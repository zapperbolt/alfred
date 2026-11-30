import { json } from '@sveltejs/kit';
import { transcribe } from '$lib/server/ai';
import type { RequestHandler } from './$types';

const AUDIO = ['audio/mp4', 'audio/aac', 'audio/x-m4a', 'audio/webm', 'audio/ogg', 'audio/wav', 'audio/mpeg'];
// One 5-minute segment is ~2–5 MB; the recorder never sends more at once. Keeps memory and CPU inside the free plan.
const MAX_BYTES = 8 * 1024 * 1024;

/** Speech to text for one recording (or one segment of a long one). */
export const POST: RequestHandler = async ({ request, platform }) => {
	const type = (request.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
	if (!AUDIO.includes(type)) return json({ error: 'Send audio.' }, { status: 415 });
	const audio = await request.arrayBuffer();
	if (audio.byteLength === 0) return json({ error: 'The recording is empty.' }, { status: 400 });
	if (audio.byteLength > MAX_BYTES) return json({ error: 'That recording is too long.' }, { status: 413 });
	const env = platform!.env;
	const r = await transcribe(env.AI, env.KV, audio);
	return r.ok ? json({ text: r.text }) : json({ reason: r.reason }, { status: 503 });
};
