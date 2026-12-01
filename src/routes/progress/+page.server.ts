import { getSettings } from '$lib/server/db';
import { momentum } from '$lib/server/momentum';
import { patterns } from '$lib/server/patterns';
import { listHabits } from '$lib/server/records/habits';
import { todayIn } from '$lib/time';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ platform }) => {
	const db = platform!.env.DB;
	const tz = (await getSettings(db)).timezone;
	const today = todayIn(tz);
	const [m, p, habits, review] = await Promise.all([
		momentum(db, today, tz),
		patterns(db, today),
		listHabits(db, today),
		db.prepare('SELECT period, kind FROM reviews ORDER BY end_date DESC LIMIT 1').first<{ period: string; kind: string }>()
	]);
	return {
		today,
		momentum: m,
		patterns: p,
		habits: habits.map((h) => ({ id: h.id, name: h.name, consistency: h.consistency, weekDone: h.week.done })),
		review
	};
};
