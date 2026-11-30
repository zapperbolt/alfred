import { error } from '@sveltejs/kit';
import { failStale, getCapture, journalFor } from '$lib/server/captures';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ platform, params }) => {
	const db = platform!.env.DB;
	await failStale(db);
	const capture = await getCapture(db, params.id);
	if (!capture) throw error(404, 'Not found');
	return { capture, journal: await journalFor(db, capture.id) };
};
