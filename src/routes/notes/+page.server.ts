import { listNotes } from '$lib/server/records/notes';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ platform, url }) => {
	const type = url.searchParams.get('type') ?? '';
	const tag = url.searchParams.get('tag') ?? '';
	return { notes: await listNotes(platform!.env.DB, { type: type || undefined, tag: tag || undefined }), type, tag, open: url.searchParams.get('open') };
};
