import { listJournal } from '$lib/server/records/journal';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ platform, url }) => {
	const month = url.searchParams.get('month') ?? undefined;
	const type = url.searchParams.get('type') ?? undefined;
	const tag = url.searchParams.get('tag') ?? undefined;
	return { entries: await listJournal(platform!.env.DB, { month, type, tag, limit: 300 }), month: month ?? '', type: type ?? '', tag: tag ?? '' };
};
