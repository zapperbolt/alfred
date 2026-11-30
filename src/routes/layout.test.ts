import { describe, expect, it } from 'vitest';
import { testDb } from '$lib/server/testdb';
import { load } from './+layout.server';

const run = (authed: boolean, db: D1Database) => load({ locals: { authed }, platform: { env: { DB: db } } } as unknown as Parameters<typeof load>[0]);

describe('root layout', () => {
	it('gives signed-in pages the owner’s timezone, and nothing when signed out', async () => {
		const db = testDb();
		expect(await run(true, db)).toEqual({ authed: true, timezone: 'Asia/Singapore' });
		expect(await run(false, db)).toEqual({ authed: false, timezone: null });
	});
});
