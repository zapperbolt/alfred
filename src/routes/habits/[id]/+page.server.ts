import { error } from '@sveltejs/kit';
import { getSettings } from '$lib/server/db';
import { habitLogDates, weeksOnTarget, type Habit } from '$lib/server/records/habits';
import { addDays, todayIn } from '$lib/time';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ platform, params }) => {
	const db = platform!.env.DB;
	const habit = await db.prepare('SELECT * FROM habits WHERE id = ?').bind(params.id).first<Habit>();
	if (!habit) throw error(404, 'Not found');
	const today = todayIn((await getSettings(db)).timezone);
	const logs = await habitLogDates(db, habit.id, addDays(today, -7 * 60));
	const notes = (await db.prepare("SELECT date, note FROM habit_log WHERE habit_id = ? AND note IS NOT NULL AND note != '' ORDER BY date DESC LIMIT 20").bind(habit.id).all<{ date: string; note: string }>()).results;
	const goals = (await db.prepare("SELECT id, title FROM goals WHERE status = 'active' ORDER BY title").all<{ id: string; title: string }>()).results;
	return { habit, today, logDates: logs.map((l) => l.date), weeksOnTarget: weeksOnTarget(logs.map((l) => l.date), today, habit.target_per_week), notes, goals };
};
