import { listReviews } from '$lib/server/reviews';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ platform }) => {
	return { reviews: await listReviews(platform!.env.DB) };
};
