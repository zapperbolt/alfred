import { error, json } from '@sveltejs/kit';
import { cleanWithAi, mechanicalClean } from '$lib/server/clean';
import { GOLDEN } from '$lib/server/clean.fixtures';
import type { RequestHandler } from './$types';

// Senate D6: runs the golden set against the real cleanup model. Local only:
// 404 unless DEV_TOOLS=1 (set in .dev.vars, never in production).
export const GET: RequestHandler = async ({ platform }) => {
	const env = platform!.env;
	if (env.DEV_TOOLS !== '1') throw error(404, 'Not found');
	const one = async (g: (typeof GOLDEN)[number]) => {
			const r = await cleanWithAi(env, g.raw, mechanicalClean(g.raw));
			const allowed = new Set(g.allowed.map((e) => `${e.from}→${e.to}`));
			const applied = r.ok ? r.applied : [];
			return {
				id: g.id,
				ok: r.ok,
				reason: r.ok ? null : r.reason,
				meaningChanged: applied.some((e) => !allowed.has(`${e.from}→${e.to}`)),
				applied,
				rejected: r.ok ? r.rejected : []
			};
		};
	// Four at a time, as a real day never sends twenty-two at once.
	const results = [];
	for (let i = 0; i < GOLDEN.length; i += 4) results.push(...(await Promise.all(GOLDEN.slice(i, i + 4).map(one))));
	return json({ pass: results.every((r) => !r.meaningChanged), results });
};
