import { listCaptures } from '$lib/server/captures';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ platform, url }) => {
	const db = platform!.env.DB;
	const waiting = url.searchParams.has('waiting');
	const captures = await listCaptures(db, { status: waiting ? ['review', 'question', 'failed', 'waiting'] : undefined, limit: 300 });
	const quick = new Set(
		(await db.prepare('SELECT source_capture_id FROM journal WHERE quick = 1 AND source_capture_id IS NOT NULL').all<{ source_capture_id: string }>()).results.map((r) => r.source_capture_id)
	);
	return { captures: captures.map((c) => ({ ...c, quick: quick.has(c.id) })), waiting };
};
