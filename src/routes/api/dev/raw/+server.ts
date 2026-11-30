import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

// Local only (DEV_TOOLS=1): shows a model's raw response shape for one tiny prompt.
export const GET: RequestHandler = async ({ platform, url }) => {
	const env = platform!.env;
	if (env.DEV_TOOLS !== '1') throw error(404, 'Not found');
	const model = url.searchParams.get('model') ?? '@cf/google/gemma-4-26b-a4b-it';
	const schema = url.searchParams.has('schema');
	const started = Date.now();
	try {
		const out = await env.AI.run(model as never, {
			messages: [
				{ role: 'system', content: 'Return JSON only: {"edits":[{"from":"…","to":"…","class":"spelling"}]}' },
				{ role: 'user', content: '<<<ENTRY\nI recieve too many emails.\nENTRY>>>' }
			],
			...(schema ? { response_format: { type: 'json_schema', json_schema: { type: 'object', properties: { edits: { type: 'array' } }, required: ['edits'] } } } : {}),
			max_tokens: 300,
			temperature: 0
		} as never);
		return json({ ms: Date.now() - started, out });
	} catch (e) {
		return json({ ms: Date.now() - started, error: String(e) });
	}
};
