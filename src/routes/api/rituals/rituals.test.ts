import { describe, expect, it } from 'vitest';
import { testDb } from '$lib/server/testdb';
import { POST } from './+server';

const call = (db: D1Database, body: unknown) =>
	POST({ platform: { env: { DB: db } }, request: new Request('https://x/api', { method: 'POST', body: JSON.stringify(body) }) } as unknown as Parameters<typeof POST>[0]);

describe('POST /api/rituals', () => {
	it('undo of "start fresh" only takes task ids and real dates', async () => {
		expect((await call(testDb(), { action: 'undo-fresh', undo: [{ id: { x: 1 }, due_date: 'soon' }] })).status).toBe(400);
		expect((await call(testDb(), { action: 'undo-fresh', undo: [{ id: 't1', due_date: '2026-11-20' }] })).status).toBe(200);
	});
});
