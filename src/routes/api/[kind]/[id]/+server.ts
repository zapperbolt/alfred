import { error, json } from '@sveltejs/kit';
import { InvalidInput, isRecordKind, RECORDS } from '$lib/server/records';
import { getSettings } from '$lib/server/db';
import { todayIn } from '$lib/time';
import type { RequestHandler } from './$types';

export const PATCH: RequestHandler = async ({ params, platform, request }) => {
	if (!isRecordKind(params.kind)) throw error(404, 'Not found');
	const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
	if (!body || typeof body !== 'object' || Array.isArray(body)) throw error(400, 'Bad request');
	try {
		const db = platform!.env.DB;
		const updated = await RECORDS[params.kind].update(db, params.id, body, todayIn((await getSettings(db)).timezone));
		if (!updated) throw error(404, 'Not found');
		return json(updated);
	} catch (e) {
		if (e instanceof InvalidInput) return json({ error: e.message }, { status: 400 });
		throw e;
	}
};

export const DELETE: RequestHandler = async ({ params, platform }) => {
	if (!isRecordKind(params.kind)) throw error(404, 'Not found');
	await RECORDS[params.kind].remove(platform!.env.DB, params.id);
	return json({ ok: true });
};
