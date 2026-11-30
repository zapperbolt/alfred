import { error } from '@sveltejs/kit';
import { getSettings } from '$lib/server/db';
import { habitLogDates, listHabits } from '$lib/server/records/habits';
import { addDays, todayIn } from '$lib/time';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ platform, params }) => {
	const db = platform!.env.DB;
	const today = todayIn((await getSettings(db)).timezone);
	const habit = (await listHabits(db, today, true)).find((h) => h.id === params.id);
	if (!habit) throw error(404, 'Not found');
	const logs = await habitLogDates(db, habit.id, addDays(today, -7 * 12));
	const values = logs
		.filter((l) => l.value !== null)
		.reverse()
		.slice(0, 14)
		.map((l) => ({ date: l.date, value: l.value as number }));
	const notes = (await db.prepare("SELECT date, note FROM habit_log WHERE habit_id = ? AND note IS NOT NULL AND note != '' ORDER BY date DESC LIMIT 20").bind(habit.id).all<{ date: string; note: string }>()).results;
	const goals = (
		await db
			.prepare("SELECT id, title FROM goals WHERE status IN ('active', 'paused') OR id = ? ORDER BY title")
			.bind(habit.goal_id ?? '')
			.all<{ id: string; title: string }>()
	).results;
	return { habit, today, logDates: logs.map((l) => l.date), values, notes, goals };
};
