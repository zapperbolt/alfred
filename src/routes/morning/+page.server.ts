import { getSettings } from '$lib/server/db';
import { loadMorning } from '$lib/server/overview';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ platform }) => {
	const db = platform!.env.DB;
	const { timezone } = await getSettings(db);
	return loadMorning(db, timezone);
};
