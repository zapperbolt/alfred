import { json } from '@sveltejs/kit';
import { getSettings } from '$lib/server/db';
import { reflect } from '$lib/server/reflect';
import { addDays, todayIn } from '$lib/time';
import type { RequestHandler } from './$types';

/** "Generate now": yesterday's learnings and today's briefing, at most every 10 minutes. */
export const POST: RequestHandler = async ({ platform }) => {
	const env = platform!.env;
	if (await env.KV.get('reflect:lock')) return json({ error: 'Try again in a few minutes.' }, { status: 429 });
	await env.KV.put('reflect:lock', '1', { expirationTtl: 600 });
	const { timezone } = await getSettings(env.DB);
	const result = await reflect(env, addDays(todayIn(timezone), -1), timezone);
	return json({ result });
};
