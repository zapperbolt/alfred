import { json } from '@sveltejs/kit';
import { getSettings } from '$lib/server/db';
import { logGoalValue } from '$lib/server/records/goals';
import { InvalidInput } from '$lib/server/records/util';
import { todayIn } from '$lib/time';
import type { RequestHandler } from './$types';

/** Adds a reading to a measurable goal: { value, date?, note? }. */
export const POST: RequestHandler = async ({ params, platform, request }) => {
	const db = platform!.env.DB;
	const body = (await request.json().catch(() => ({}))) as { value?: unknown; date?: unknown; note?: unknown };
	const date = typeof body.date === 'string' && body.date ? body.date : todayIn((await getSettings(db)).timezone);
	try {
		await logGoalValue(db, params.id, date, Number(body.value === '' || body.value === null ? NaN : body.value), typeof body.note === 'string' ? body.note : null);
		return json({ ok: true });
	} catch (e) {
		if (e instanceof InvalidInput) return json({ error: e.message }, { status: 400 });
		throw e;
	}
};
