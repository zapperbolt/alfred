import { error, json } from '@sveltejs/kit';
import { InvalidInput, isRecordKind, RECORDS } from '$lib/server/records';
import type { RequestHandler } from './$types';

/** Adds a task, goal, habit or note by hand (no AI). */
export const POST: RequestHandler = async ({ params, platform, request }) => {
	if (!isRecordKind(params.kind)) throw error(404, 'Not found');
	const create = RECORDS[params.kind].create;
	if (!create) throw error(405, 'Journal pages come from captures.');
	const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
	if (!body || typeof body !== 'object' || Array.isArray(body)) throw error(400, 'Bad request');
	try {
		return json(await create(platform!.env.DB, body), { status: 201 });
	} catch (e) {
		if (e instanceof InvalidInput) return json({ error: e.message }, { status: 400 });
		throw e;
	}
};
