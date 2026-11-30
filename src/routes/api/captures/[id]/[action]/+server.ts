import { error, json } from '@sveltejs/kit';
import { answerCapture, discardCapture, getCapture, journalFor, retryCapture } from '$lib/server/captures';
import type { RequestHandler } from './$types';

/** answer | retry | discard (file and note arrive with filing, Task 7). */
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
		default:
			throw error(404, 'Not found');
	}
	return json({ capture, journal: await journalFor(env.DB, params.id) });
};
