import { getSettings } from '$lib/server/db';
import { listNotes } from '$lib/server/records/notes';
import { todayIn } from '$lib/time';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ platform, url }) => {
	const db = platform!.env.DB;
	const today = todayIn((await getSettings(db)).timezone);
	const type = url.searchParams.get('type') ?? '';
	const tag = url.searchParams.get('tag') ?? '';
	return { notes: await listNotes(db, { type: type || undefined, tag: tag || undefined }), type, tag, today, open: url.searchParams.get('open') };
};
