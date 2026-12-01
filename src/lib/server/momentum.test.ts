import { describe, expect, it } from 'vitest';
import { momentum } from './momentum';
import { createHabit, toggleHabitLog } from './records/habits';
import { testDb } from './testdb';

const TZ = 'Asia/Singapore';
const TODAY = '2026-12-02'; // Wednesday
const MADE = new Date('2026-11-20T00:00:00Z');

async function page(db: D1Database, date: string, type = 'reflection', tags = '[]') {
	await db
		.prepare('INSERT INTO journal (id, date, title, body, type, tags, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
		.bind(`${date}-${type}`, date, 't', 'b', type, tags, `${date}T10:00:00Z`)
		.run();
}

describe('momentum', () => {
	it('counts every day you showed up, all time, and never takes one away', async () => {
		const db = testDb();
		const h = await createHabit(db, { name: 'Gym', schedule: 'daily' }, MADE);
		await toggleHabitLog(db, h.id, '2026-11-21');
		await page(db, '2026-11-21');
		await page(db, '2026-11-25');
		await toggleHabitLog(db, h.id, '2026-12-01');
		// An intention written for tomorrow is not showing up.
		await page(db, '2026-12-03', 'intention');
		const m = await momentum(db, TODAY, TZ);
		expect(m.shownUp).toBe(3);
		expect(m.week.map((d) => d.date)).toEqual(['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
		expect(m.week.map((d) => d.shown)).toEqual([false, true, false, false, false, false, false]);
		expect(m.week[2].today).toBe(true);
		expect(m.week[3].future).toBe(true);
	});

	it('a task finished counts for the day it was finished, in your timezone', async () => {
		const db = testDb();
		await db
			.prepare("INSERT INTO tasks (id, title, status, completed_at, created_at) VALUES ('t', 'x', 'done', '2026-11-30T17:30:00Z', '2026-11-29T00:00:00Z')")
			.run();
		const m = await momentum(db, TODAY, TZ);
		expect(m.week[1].shown).toBe(true); // 01:30 on Tuesday in Singapore
	});

	it('habits: this week so far against last week, as a share of what was asked', async () => {
		const db = testDb();
		const a = await createHabit(db, { name: 'Gym', schedule: 'daily' }, MADE);
		// Last week (Nov 23–29): 7 asked, 4 done.
		for (const d of ['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26']) await toggleHabitLog(db, a.id, d);
		// This week to yesterday (Nov 30, Dec 1): 2 asked, 2 done; today not yet done does not count against you.
		for (const d of ['2026-11-30', '2026-12-01']) await toggleHabitLog(db, a.id, d);
		const m = await momentum(db, TODAY, TZ);
		expect(m.habits.lastWeek).toBe(57);
		expect(m.habits.thisWeek).toBe(100);
	});

	it('this month, day by day: how many habits you did, up to today', async () => {
		const db = testDb();
		const a = await createHabit(db, { name: 'Gym', schedule: 'daily' }, MADE);
		const b = await createHabit(db, { name: 'Read', schedule: 'daily' }, MADE);
		await toggleHabitLog(db, a.id, '2026-11-30'); // last month, not in December
		await toggleHabitLog(db, a.id, '2026-12-01');
		await toggleHabitLog(db, b.id, '2026-12-01');
		await toggleHabitLog(db, b.id, '2026-12-02');
		const m = await momentum(db, TODAY, TZ);
		expect(m.month.days).toBe(31);
		expect(m.month.habits).toBe(2);
		expect(m.month.points).toEqual([
			{ date: '2026-12-01', done: 2 },
			{ date: '2026-12-02', done: 1 }
		]);
	});

	it('kept your word: the answers to "did you do the one thing"', async () => {
		const db = testDb();
		await page(db, '2026-11-28', 'intention', '["one-thing:yes"]');
		await page(db, '2026-11-29', 'intention', '["one-thing:partly"]');
		await page(db, '2026-11-30', 'intention', '["one-thing:not_today"]');
		await page(db, '2026-12-01', 'intention', '["one-thing:yes"]');
		const m = await momentum(db, TODAY, TZ);
		expect(m.promises).toEqual({ kept: 2, partly: 1, answered: 4 });
	});

	it('a brand new start has nothing to show and says so plainly', async () => {
		const m = await momentum(testDb(), TODAY, TZ);
		expect(m.shownUp).toBe(0);
		expect(m.habits.thisWeek).toBeNull();
		expect(m.promises.answered).toBe(0);
	});
});
