import { error, json } from '@sveltejs/kit';
import { createBlock, deleteBlock, listBlocks, restoreBlocks, shiftBlocks, tickBlock, updateBlock, type BlockInput, type BlockUndo } from '$lib/server/records/blocks';
import { InvalidInput } from '$lib/server/records/util';
import { isIsoDate } from '$lib/time';
import type { RequestHandler } from './$types';

/** The day schedule (coach senate D16–D19). */
export const GET: RequestHandler = async ({ platform, url }) => {
	const date = url.searchParams.get('date');
	if (!isIsoDate(date)) throw error(400, 'bad date');
	return json(await listBlocks(platform!.env.DB, date));
};

const fields = (b: Record<string, unknown>): BlockInput => {
	const out: BlockInput = {};
	for (const k of ['date', 'start_min', 'end_min', 'title', 'category', 'habit_id', 'task_id'] as const) if (b[k] !== undefined) (out as Record<string, unknown>)[k] = b[k];
	return out;
};

export const POST: RequestHandler = async ({ platform, request }) => {
	const db = platform!.env.DB;
	const b = (await request.json().catch(() => ({}))) as Record<string, unknown>;
	const id = typeof b.id === 'string' ? b.id : '';
	try {
		switch (b.action) {
			case 'create':
				return json(await createBlock(db, fields(b)), { status: 201 });
			case 'update': {
				const r = await updateBlock(db, id, fields(b));
				if (!r) throw error(404, 'Not found');
				return json(r);
			}
			case 'delete':
				await deleteBlock(db, id);
				return json({ ok: true });
			case 'tick': {
				const r = await tickBlock(db, id);
				if (!r) throw error(404, 'Not found');
				return json(r);
			}
			case 'shift':
				if (!isIsoDate(b.date)) throw new InvalidInput('bad date');
				return json({ undo: await shiftBlocks(db, b.date, id, Number(b.minutes)) });
			case 'restore':
				await restoreBlocks(db, (Array.isArray(b.undo) ? b.undo.slice(0, 200) : []) as BlockUndo);
				return json({ ok: true });
			default:
				throw new InvalidInput('Unknown action');
		}
	} catch (e) {
		if (e instanceof InvalidInput) return json({ error: e.message }, { status: 400 });
		throw e;
	}
};
