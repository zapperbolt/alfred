import { getSettings } from '$lib/server/db';
import { loadToday } from '$lib/server/today';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ platform }) => {
	const db = platform!.env.DB;
	const { timezone } = await getSettings(db);
	return loadToday(db, timezone);
};
