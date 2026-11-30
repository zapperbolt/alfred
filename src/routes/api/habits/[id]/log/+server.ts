import { json } from '@sveltejs/kit';
import { getSettings } from '$lib/server/db';
import { habitWeek, toggleHabitLog } from '$lib/server/records/habits';
import { InvalidInput } from '$lib/server/records/util';
import { todayIn } from '$lib/time';
import type { RequestHandler } from './$types';

/** Ticks or unticks a habit for a day: { date?, minimum? }. */
export const POST: RequestHandler = async ({ params, platform, request }) => {
	const db = platform!.env.DB;
	const body = (await request.json().catch(() => ({}))) as { date?: unknown; minimum?: unknown };
	const date = typeof body.date === 'string' ? body.date : todayIn((await getSettings(db)).timezone);
	try {
		const done = await toggleHabitLog(db, params.id, date, !!body.minimum);
		return json({ done, week: await habitWeek(db, params.id, date) });
	} catch (e) {
		if (e instanceof InvalidInput) return json({ error: e.message }, { status: 400 });
		throw e;
	}
};
