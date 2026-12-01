import { error, json } from '@sveltejs/kit';
import { failStale, getCapture, journalFor } from '$lib/server/captures';
import { replyFor } from '$lib/server/coach';
import type { RequestHandler } from './$types';

/** One capture with its journal page; the client polls this while Alfred works. */
export const GET: RequestHandler = async ({ platform, params }) => {
	const db = platform!.env.DB;
	await failStale(db);
	const capture = await getCapture(db, params.id);
	if (!capture) throw error(404, 'Not found');
	const [journal, reply] = await Promise.all([journalFor(db, params.id), replyFor(db, params.id)]);
	return json({ capture, journal, reply });
};
