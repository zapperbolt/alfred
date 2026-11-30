import { getSettings } from '$lib/server/db';
import { timeline } from '$lib/server/timeline';
import { todayIn } from '$lib/time';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ platform }) => {
	const db = platform!.env.DB;
	const today = todayIn((await getSettings(db)).timezone);
	return { months: await timeline(db, today) };
};
