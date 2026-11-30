import { getSettings } from '$lib/server/db';
import { listHabits } from '$lib/server/records/habits';
import { todayIn } from '$lib/time';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ platform }) => {
	const db = platform!.env.DB;
	const today = todayIn((await getSettings(db)).timezone);
	return { today, habits: await listHabits(db, today, true) };
};
