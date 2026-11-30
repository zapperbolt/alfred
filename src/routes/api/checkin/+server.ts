import { json } from '@sveltejs/kit';
import { processCapture } from '$lib/server/captures';
import { checkinDate, checkinStatus, saveCheckin } from '$lib/server/checkin';
import { getSettings } from '$lib/server/db';
import { intentionFor } from '$lib/server/rituals';
import type { RequestHandler } from './$types';

/** Whether tonight's check-in is due, and whether there is a morning "one thing" to ask about. */
export const GET: RequestHandler = async ({ platform }) => {
	const db = platform!.env.DB;
	const { timezone } = await getSettings(db);
	const now = new Date();
	const date = checkinDate(timezone, now);
	const intention = await intentionFor(db, date);
	return json({ status: await checkinStatus(db, timezone, now), date, intention: intention?.body ?? null });
};

export const POST: RequestHandler = async ({ platform, request }) => {
	const env = platform!.env;
	const b = (await request.json().catch(() => null)) as Record<string, unknown> | null;
	if (!b || typeof b.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(b.date)) return json({ error: 'Bad check-in.' }, { status: 400 });
	const answers: Record<string, string> = {};
	if (b.answers && typeof b.answers === 'object') for (const [k, v] of Object.entries(b.answers)) if (typeof v === 'string') answers[k] = v.slice(0, 8000);
	const oneThing = ['yes', 'partly', 'not_today'].includes(String(b.oneThing)) ? (b.oneThing as 'yes') : undefined;
	const { timezone } = await getSettings(env.DB);
	const r = await saveCheckin(
		env.DB,
		{ date: b.date, answers, mood: typeof b.mood === 'number' ? b.mood : undefined, tomorrow: typeof b.tomorrow === 'string' ? b.tomorrow.slice(0, 300) : undefined, oneThing },
		timezone
	);
	if (r.created && r.captureId) platform!.ctx.waitUntil(processCapture(env, r.captureId).catch(() => undefined));
	return json(r, { status: r.created ? 201 : 200 });
};
