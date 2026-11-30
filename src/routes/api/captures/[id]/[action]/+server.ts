import { error, json } from '@sveltejs/kit';
import { answerCapture, discardCapture, getCapture, journalFor, retryCapture } from '$lib/server/captures';
import { getSettings } from '$lib/server/db';
import { fileCapture, HoldLimitError } from '$lib/server/file';
import type { ProposedItem } from '$lib/server/extract';
import type { RequestHandler } from './$types';

/** answer | retry | discard | file (the ticked chips) | keep (just the page). */
export const POST: RequestHandler = async ({ platform, params, request }) => {
	const env = platform!.env;
	if (!(await getCapture(env.DB, params.id))) throw error(404, 'Not found');
	const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
	let capture;
	switch (params.action) {
		case 'answer': {
			const answer = typeof body.answer === 'string' ? body.answer.trim() : '';
			if (!answer) throw error(400, 'Type an answer.');
			capture = await answerCapture(env, params.id, answer);
			break;
		}
		case 'retry':
			capture = await retryCapture(env, params.id);
			break;
		case 'discard':
			capture = await discardCapture(env.DB, params.id);
			break;
		case 'file':
		case 'keep': {
			const items = params.action === 'file' && Array.isArray(body.items) ? (body.items as ProposedItem[]).slice(0, 10) : [];
			try {
				capture = (await fileCapture(env.DB, params.id, items, (await getSettings(env.DB)).timezone)).capture;
			} catch (e) {
				if (e instanceof HoldLimitError) return json({ error: e.message }, { status: 409 });
				throw e;
			}
			break;
		}
		default:
			throw error(404, 'Not found');
	}
	return json({ capture, journal: await journalFor(env.DB, params.id) });
};
