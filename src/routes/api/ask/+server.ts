import { json } from '@sveltejs/kit';
import { ask } from '$lib/server/ask';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ platform, request }) => {
	const body = (await request.json().catch(() => ({}))) as { question?: unknown };
	const question = typeof body.question === 'string' ? body.question.trim() : '';
	if (!question || question.length > 500) return json({ error: 'Ask a question of up to 500 characters.' }, { status: 400 });
	return json(await ask(platform!.env, question));
};
