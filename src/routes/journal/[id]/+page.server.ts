import { error } from '@sveltejs/kit';
import { replyFor } from '$lib/server/coach';
import { getJournal, relatedPages } from '$lib/server/records/journal';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ platform, params }) => {
	const db = platform!.env.DB;
	const journal = await getJournal(db, params.id);
	if (!journal) throw error(404, 'Not found');
	const capture = journal.source_capture_id
		? await db.prepare('SELECT id, raw_input, source FROM captures WHERE id = ?').bind(journal.source_capture_id).first<{ id: string; raw_input: string; source: string }>()
		: null;
	const [related, reply] = await Promise.all([relatedPages(db, journal.id), capture ? replyFor(db, capture.id) : null]);
	return { journal, capture, related, reply };
};
