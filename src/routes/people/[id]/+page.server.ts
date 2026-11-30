import { error } from '@sveltejs/kit';
import { getSettings } from '$lib/server/db';
import { getPerson } from '$lib/server/records/people';
import { todayIn } from '$lib/time';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ platform, params }) => {
	const db = platform!.env.DB;
	const today = todayIn((await getSettings(db)).timezone);
	const person = await getPerson(db, params.id, today);
	if (!person) throw error(404, 'Not found');
	return { today, person };
};
