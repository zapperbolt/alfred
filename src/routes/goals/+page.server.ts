import { getSettings } from '$lib/server/db';
import { listGoals } from '$lib/server/records/goals';
import { listHabits } from '$lib/server/records/habits';
import { todayIn } from '$lib/time';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ platform }) => {
	const db = platform!.env.DB;
	const today = todayIn((await getSettings(db)).timezone);
	const [goals, habits] = await Promise.all([listGoals(db), listHabits(db, today)]);
	// Linked habits, for goals that are not a number: how steady the work has been.
	const habitsByGoal: Record<string, { name: string; consistency: number | null }[]> = {};
	for (const h of habits) if (h.goal_id) (habitsByGoal[h.goal_id] ??= []).push({ name: h.name, consistency: h.consistency });
	return { today, goals, habitsByGoal };
};
