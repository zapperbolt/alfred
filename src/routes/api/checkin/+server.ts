import { json } from '@sveltejs/kit';
import { processCapture } from '$lib/server/captures';
import { coachReply } from '$lib/server/coach';
import { checkinDate, checkinStatus, saveCheckin } from '$lib/server/checkin';
import { getSettings } from '$lib/server/db';
import { momentum } from '$lib/server/momentum';
import { listHabits } from '$lib/server/records/habits';
import { intentionFor } from '$lib/server/rituals';
import { isIsoDate } from '$lib/time';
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
	if (!b || !isIsoDate(b.date)) return json({ error: 'Bad check-in.' }, { status: 400 });
	const answers: Record<string, string> = {};
	if (b.answers && typeof b.answers === 'object') for (const [k, v] of Object.entries(b.answers)) if (typeof v === 'string') answers[k] = v.slice(0, 8000);
	const oneThing = ['yes', 'partly', 'not_today'].includes(String(b.oneThing)) ? (b.oneThing as 'yes') : undefined;
	const { timezone } = await getSettings(env.DB);
	const r = await saveCheckin(
		env.DB,
		{ date: b.date, answers, mood: typeof b.mood === 'number' ? b.mood : undefined, tomorrow: typeof b.tomorrow === 'string' ? b.tomorrow.slice(0, 300) : undefined, oneThing },
		timezone
	);
	if (r.created && r.captureId) {
		const id = r.captureId;
		platform!.ctx.waitUntil(
			processCapture(env, id)
				.catch(() => undefined)
				.then(() => coachReply(env, id, timezone))
				.catch(() => undefined)
		);
	}
	// The day, added up, for the goodnight screen.
	const [m, habits] = await Promise.all([momentum(env.DB, b.date, timezone), listHabits(env.DB, b.date)]);
	const asked = habits.filter((h) => h.dueToday || h.doneToday);
	// Checking in is showing up, even before the page is written.
	const shownUp = m.week.some((d) => d.date === b.date && d.shown) ? m.shownUp : m.shownUp + 1;
	const day = { shownUp, habitsDone: asked.filter((h) => h.doneToday).length, habitsAsked: asked.length, missed: asked.filter((h) => !h.doneToday).map((h) => h.name).slice(0, 3) };
	return json({ ...r, day }, { status: r.created ? 201 : 200 });
};
