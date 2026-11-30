import { error } from '@sveltejs/kit';
import { getSettings } from '$lib/server/db';
import { getGoal } from '$lib/server/records/goals';
import { todayIn } from '$lib/time';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ platform, params }) => {
	const db = platform!.env.DB;
	const today = todayIn((await getSettings(db)).timezone);
	const goal = await getGoal(db, params.id, today);
	if (!goal) throw error(404, 'Not found');
	return { goal, today };
};
