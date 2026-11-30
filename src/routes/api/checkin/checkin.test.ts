import { describe, expect, it } from 'vitest';
import { testDb } from '$lib/server/testdb';
import { POST } from './+server';

const call = (db: D1Database, body: unknown) =>
	POST({ platform: { env: { DB: db }, ctx: { waitUntil: () => undefined } }, request: new Request('https://x/api', { method: 'POST', body: JSON.stringify(body) }) } as unknown as Parameters<typeof POST>[0]);

describe('POST /api/checkin', () => {
	it('refuses a date that is not a real date', async () => {
		expect((await call(testDb(), { date: '2026-02-31', answers: { day: 'ok' } })).status).toBe(400);
	});
});
