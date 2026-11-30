import { json } from '@sveltejs/kit';
import { getSettings } from '$lib/server/db';
import { habitWeek, logHabitValue, toggleHabitLog } from '$lib/server/records/habits';
import { InvalidInput } from '$lib/server/records/util';
import { todayIn } from '$lib/time';
import type { RequestHandler } from './$types';

/** Ticks or unticks a habit for a day: { date?, minimum? }, or sets its number: { value }. */
export const POST: RequestHandler = async ({ params, platform, request }) => {
	const db = platform!.env.DB;
	const body = (await request.json().catch(() => ({}))) as { date?: unknown; minimum?: unknown; value?: unknown };
	const date = typeof body.date === 'string' ? body.date : todayIn((await getSettings(db)).timezone);
	try {
		if ('value' in body) {
			const v = body.value === null || body.value === '' ? null : Number(body.value);
			await logHabitValue(db, params.id, date, v === null ? null : Number.isFinite(v) ? v : (NaN as number));
			return json({ done: v !== null, week: await habitWeek(db, params.id, date) });
		}
		const done = await toggleHabitLog(db, params.id, date, !!body.minimum);
		return json({ done, week: await habitWeek(db, params.id, date) });
	} catch (e) {
		if (e instanceof InvalidInput) return json({ error: e.message }, { status: 400 });
		throw e;
	}
};
