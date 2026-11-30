import { search } from '$lib/server/search';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ platform, url }) => {
	const q = (url.searchParams.get('q') ?? '').slice(0, 200);
	return { q, hits: q.trim() ? await search(platform!.env.DB, q, 30) : [] };
};
