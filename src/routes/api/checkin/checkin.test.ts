import { describe, expect, it } from 'vitest';
import { createHabit, toggleHabitLog } from '$lib/server/records/habits';
import { testDb } from '$lib/server/testdb';
import { POST } from './+server';

const call = (db: D1Database, body: unknown) =>
	POST({ platform: { env: { DB: db }, ctx: { waitUntil: () => undefined } }, request: new Request('https://x/api', { method: 'POST', body: JSON.stringify(body) }) } as unknown as Parameters<typeof POST>[0]);

describe('POST /api/checkin', () => {
	it('refuses a date that is not a real date', async () => {
		expect((await call(testDb(), { date: '2026-02-31', answers: { day: 'ok' } })).status).toBe(400);
	});
	it('adds the day up for the goodnight screen: habits done, what is left, and days shown up', async () => {
		const db = testDb();
		const made = new Date('2026-11-01T00:00:00Z');
		const gym = await createHabit(db, { name: 'Gym', schedule: 'daily' }, made);
		await createHabit(db, { name: 'Read', schedule: 'daily' }, made);
		await toggleHabitLog(db, gym.id, '2026-11-30');
		const r = await call(db, { date: '2026-11-30', answers: { day: 'good day' } });
		const body = (await r.json()) as { day: { shownUp: number; habitsDone: number; habitsAsked: number; missed: string[] } };
		expect(body.day).toEqual({ shownUp: 1, habitsDone: 1, habitsAsked: 2, missed: ['Read'] });
	});
});
