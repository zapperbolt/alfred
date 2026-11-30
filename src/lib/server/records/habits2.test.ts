import { describe, expect, it } from 'vitest';
import { testDb } from '../testdb';
import { createHabit, listHabits, logHabitValue, toggleHabitLog, updateHabit } from './habits';

const NOW = new Date('2026-11-30T01:15:00Z');
const TODAY = '2026-11-30'; // a Monday

describe('habit schedules', () => {
	it('a daily habit is created from a schedule and is due today', async () => {
		const db = testDb();
		const h = await createHabit(db, { name: 'Wake at 6', schedule: 'daily', time_of_day: 'morning' }, NOW);
		expect(h).toMatchObject({ schedule: 'daily', target_per_week: 7, time_of_day: 'morning' });
		const [l] = await listHabits(db, TODAY);
		expect(l).toMatchObject({ dueToday: true, doneToday: false, days: [] });
		expect(l.last7.map((d) => d.date)).toEqual(['2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29', '2026-11-30']);
	});
	it('set days count their days as the weekly target and are due only then', async () => {
		const db = testDb();
		const h = await createHabit(db, { name: 'Gym', schedule: 'days', days: [2, 4, 6] }, NOW);
		expect(h.target_per_week).toBe(3);
		expect((await listHabits(db, TODAY))[0].dueToday).toBe(false);
		expect((await listHabits(db, '2026-12-01'))[0].dueToday).toBe(true);
	});
	it('a frequency alone sets the schedule', async () => {
		const db = testDb();
		expect(await createHabit(db, { name: 'Read', frequency: '3 times a week' }, NOW)).toMatchObject({ schedule: 'weekly', target_per_week: 3 });
		expect(await createHabit(db, { name: 'Eat properly', frequency: 'every day' }, NOW)).toMatchObject({ schedule: 'daily', target_per_week: 7 });
	});
	it('rejects days outside 0–6 and an unknown time of day', async () => {
		const db = testDb();
		await expect(createHabit(db, { name: 'x', schedule: 'days', days: [9] }, NOW)).rejects.toThrow();
		await expect(createHabit(db, { name: 'x', time_of_day: 'noon' as never }, NOW)).rejects.toThrow();
		await expect(createHabit(db, { name: 'x', schedule: 'days', days: [] }, NOW)).rejects.toThrow();
	});
	it('changing a daily habit to weekly keeps the target sensible', async () => {
		const db = testDb();
		const h = await createHabit(db, { name: 'Read', schedule: 'daily' }, NOW);
		expect(await updateHabit(db, h.id, { schedule: 'weekly', target_per_week: 4 })).toMatchObject({ schedule: 'weekly', target_per_week: 4 });
		expect(await updateHabit(db, h.id, { schedule: 'daily' })).toMatchObject({ target_per_week: 7 });
	});
});

describe('measured habits', () => {
	it('logs a number for a day and counts it as done', async () => {
		const db = testDb();
		const h = await createHabit(db, { name: 'Sleep', unit: 'hours', target_value: 7 }, NOW);
		await logHabitValue(db, h.id, TODAY, 6.5);
		await logHabitValue(db, h.id, TODAY, 7.5);
		const [l] = await listHabits(db, TODAY);
		expect(l).toMatchObject({ doneToday: true, valueToday: 7.5, unit: 'hours', target_value: 7 });
		expect((await db.prepare('SELECT COUNT(*) AS n FROM habit_log').first<{ n: number }>())!.n).toBe(1);
	});
	it('a null value clears the day', async () => {
		const db = testDb();
		const h = await createHabit(db, { name: 'Water', unit: 'glasses' }, NOW);
		await logHabitValue(db, h.id, TODAY, 5);
		await logHabitValue(db, h.id, TODAY, null);
		expect((await listHabits(db, TODAY))[0].doneToday).toBe(false);
	});
	it('consistency and back-on-it come through the list', async () => {
		const db = testDb();
		const h = await createHabit(db, { name: 'Walk', schedule: 'daily' }, new Date('2026-11-20T00:00:00Z'));
		for (const d of ['2026-11-21', '2026-11-22', '2026-11-26', TODAY]) await toggleHabitLog(db, h.id, d);
		const [l] = await listHabits(db, TODAY);
		expect(l.backOnIt).toBe(true);
		expect(l.consistency).toBe(36); // 4 of 11 days since the 20th
	});
});

describe('habit targets stay true to the schedule', () => {
	it('a daily or set-day habit keeps its own weekly target', async () => {
		const db = testDb();
		const d = await createHabit(db, { name: 'Wake at 6', schedule: 'daily' }, NOW);
		expect(await updateHabit(db, d.id, { target_per_week: 3 })).toMatchObject({ schedule: 'daily', target_per_week: 7 });
		const s = await createHabit(db, { name: 'Gym', schedule: 'days', days: [1, 3, 5] }, NOW);
		expect(await updateHabit(db, s.id, { target_per_week: 1 })).toMatchObject({ schedule: 'days', target_per_week: 3 });
	});
	it('lists only the habits asked for', async () => {
		const db = testDb();
		const a = await createHabit(db, { name: 'A', schedule: 'daily' }, NOW);
		await createHabit(db, { name: 'B', schedule: 'daily' }, NOW);
		await toggleHabitLog(db, a.id, TODAY);
		const only = await listHabits(db, TODAY, true, { id: a.id });
		expect(only.map((h) => h.name)).toEqual(['A']);
		expect(only[0].doneToday).toBe(true);
	});
});
