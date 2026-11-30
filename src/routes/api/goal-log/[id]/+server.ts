import { json } from '@sveltejs/kit';
import { deleteGoalLog } from '$lib/server/records/goals';
import type { RequestHandler } from './$types';

export const DELETE: RequestHandler = async ({ params, platform }) => {
	await deleteGoalLog(platform!.env.DB, params.id);
	return json({ ok: true });
};
