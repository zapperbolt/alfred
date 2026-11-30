import { json } from '@sveltejs/kit';
import { createCapture, listCaptures, MAX_INPUT_CHARS, processCapture, type CaptureStatus } from '$lib/server/captures';
import { getSettings } from '$lib/server/db';
import type { RequestHandler } from './$types';

const STATUSES: CaptureStatus[] = ['processing', 'waiting', 'question', 'review', 'failed', 'filed', 'discarded'];

export const GET: RequestHandler = async ({ platform, url }) => {
	const status = url.searchParams.getAll('status').filter((s): s is CaptureStatus => (STATUSES as string[]).includes(s));
	return json(await listCaptures(platform!.env.DB, { status, limit: 200 }));
};

/** Saves a capture and its journal page at once; the AI works after the response. */
export const POST: RequestHandler = async ({ request, platform }) => {
	const env = platform!.env;
	const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
	const clientId = typeof body?.client_id === 'string' ? body.client_id : '';
	const raw = typeof body?.raw_input === 'string' ? body.raw_input : '';
	const source = body?.source === 'voice' ? 'voice' : 'text';
	if (!/^[\w-]{8,64}$/.test(clientId)) return json({ error: 'Bad capture id.' }, { status: 400 });
	if (!raw.trim()) return json({ error: 'Nothing to save.' }, { status: 400 });
	if (raw.length > MAX_INPUT_CHARS) return json({ error: 'That is too long for one entry.' }, { status: 413 });
	const { timezone } = await getSettings(env.DB);
	const { capture, created } = await createCapture(env.DB, { client_id: clientId, raw_input: raw, source }, timezone);
	if (created) platform!.ctx.waitUntil(processCapture(env, capture.id).catch(() => undefined));
	return json(capture, { status: created ? 201 : 200 });
};
