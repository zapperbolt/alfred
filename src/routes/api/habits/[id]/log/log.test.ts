import { describe, expect, it } from 'vitest';
import { testDb } from '$lib/server/testdb';
import { POST } from './+server';

const call = (db: D1Database, id: string, body: unknown) =>
	POST({ params: { id }, platform: { env: { DB: db } }, request: new Request('https://x/api', { method: 'POST', body: JSON.stringify(body) }) } as unknown as Parameters<typeof POST>[0]);

describe('POST /api/habits/[id]/log', () => {
	it('is a 404 for a habit that does not exist, not a database error', async () => {
		await expect(call(testDb(), 'nope', { date: '2026-11-30' })).rejects.toMatchObject({ status: 404 });
	});
	it('refuses a date that is not a real date', async () => {
		const db = testDb();
		await db.prepare("INSERT INTO habits (id, name, created_at) VALUES ('h', 'Read', 'x')").run();
		expect((await call(db, 'h', { date: 'yesterday' })).status).toBe(400);
		expect((await call(db, 'h', { date: '2026-11-30' })).status).toBe(200);
	});
});
