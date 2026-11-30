import { json } from '@sveltejs/kit';
import { getSettings } from '$lib/server/db';
import { saveMorning } from '$lib/server/morning';
import { InvalidInput } from '$lib/server/records/util';
import { todayIn } from '$lib/time';
import type { RequestHandler } from './$types';

/** Saves this morning's check-in: { priorities: [{ task_id } | { title }], obstacle?, energy? }. */
export const POST: RequestHandler = async ({ platform, request }) => {
	const db = platform!.env.DB;
	const b = (await request.json().catch(() => null)) as Record<string, unknown> | null;
	if (!b || !Array.isArray(b.priorities)) return json({ error: 'Bad check-in.' }, { status: 400 });
	try {
		await saveMorning(db, todayIn((await getSettings(db)).timezone), {
			priorities: b.priorities as { task_id?: string; title?: string }[],
			obstacle: typeof b.obstacle === 'string' ? b.obstacle : '',
			energy: typeof b.energy === 'number' ? b.energy : null
		});
		return json({ ok: true });
	} catch (e) {
		if (e instanceof InvalidInput) return json({ error: e.message }, { status: 400 });
		throw e;
	}
};
