import { getSettings } from '$lib/server/db';
import { patterns } from '$lib/server/patterns';
import { todayIn } from '$lib/time';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ platform }) => {
	const db = platform!.env.DB;
	const today = todayIn((await getSettings(db)).timezone);
	return { patterns: await patterns(db, today) };
};
