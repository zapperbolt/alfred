import { error } from '@sveltejs/kit';
import { getGoal } from '$lib/server/records/goals';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ platform, params }) => {
	const goal = await getGoal(platform!.env.DB, params.id);
	if (!goal) throw error(404, 'Not found');
	return { goal };
};
