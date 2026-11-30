import { describe, expect, it } from 'vitest';
import { getSettings } from '$lib/server/db';
import { testDb } from '$lib/server/testdb';
import { actions } from './+page.server';

const save = (db: D1Database, fields: Record<string, string>) => {
	const body = new FormData();
	for (const [k, v] of Object.entries(fields)) body.set(k, v);
	return actions.alfred({ request: new Request('https://x/settings', { method: 'POST', body }), platform: { env: { DB: db } } } as unknown as Parameters<typeof actions.alfred>[0]);
};

describe('settings: reminder times', () => {
	it('only takes the hours the page offers (morning 04–11, evening 17–23, or off)', async () => {
		const db = testDb();
		expect(await save(db, { morning_hour: '3', evening_hour: '21', day_hours: '8' })).toMatchObject({ status: 400 });
		expect(await save(db, { morning_hour: '7', evening_hour: '9', day_hours: '8' })).toMatchObject({ status: 400 });
		expect(await save(db, { morning_hour: '-1', evening_hour: '17', day_hours: '8' })).toEqual({ saved: 'alfred' });
		expect(await getSettings(db)).toMatchObject({ morning_hour: -1, evening_hour: 17 });
	});
});
