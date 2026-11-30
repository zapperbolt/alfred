import { getSettings } from '$lib/server/db';
import { listPeople } from '$lib/server/records/people';
import { todayIn } from '$lib/time';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ platform }) => {
	const db = platform!.env.DB;
	const today = todayIn((await getSettings(db)).timezone);
	return { today, people: await listPeople(db, today) };
};
