import { describe, expect, it, vi } from 'vitest';
import { testDb } from '../testdb';
import { createGoal, deleteGoalLog, getGoal, listGoals, logGoalValue, measureProgress, updateGoal } from './goals';
import { createHabit, toggleHabitLog } from './habits';

const NOW = new Date('2026-11-30T01:15:00Z');

describe('measureProgress', () => {
	it('is how far from start to target, up or down', () => {
		expect(measureProgress(0, 2000, 500)).toBe(0.25);
		expect(measureProgress(80, 72, 78)).toBe(0.25); // losing weight
		expect(measureProgress(80, 72, 70)).toBe(1);
		expect(measureProgress(80, 72, 83)).toBe(0);
	});
	it('is null without a target or a reading', () => {
		expect(measureProgress(0, null, 5)).toBeNull();
		expect(measureProgress(0, 100, null)).toBeNull();
		expect(measureProgress(5, 5, 5)).toBe(1);
	});
});

describe('goals', () => {
	it('a plain goal has no progress number at all', async () => {
		const db = testDb();
		const g = await createGoal(db, { title: 'See abs', why: 'Feel good in my body' }, NOW);
		const page = (await getGoal(db, g.id))!;
		expect(page.why).toBe('Feel good in my body');
		expect(page.measured).toBe(false);
		expect(page.progress).toBeNull();
	});
	it('a measured goal tracks readings; the latest is current', async () => {
		const db = testDb();
		const g = await createGoal(db, { title: 'Save for a car', unit: '$', start_value: 0, target_value: 2000 }, NOW);
		await logGoalValue(db, g.id, '2026-11-20', 300);
		await logGoalValue(db, g.id, '2026-11-29', 500, 'paycheck');
		const page = (await getGoal(db, g.id))!;
		expect(page).toMatchObject({ measured: true, current: 500, progress: 0.25 });
		expect(page.log.map((l) => l.value)).toEqual([300, 500]);
		await deleteGoalLog(db, page.log[1].id);
		expect((await listGoals(db))[0]).toMatchObject({ current: 300, progress: 0.15 });
	});
	it('rejects a reading that is not a number or a bad date', async () => {
		const db = testDb();
		const g = await createGoal(db, { title: 'Weight', unit: 'kg', start_value: 80, target_value: 72 }, NOW);
		await expect(logGoalValue(db, g.id, '2026-13-01', 5)).rejects.toThrow();
		await expect(logGoalValue(db, g.id, '2026-11-30', Number.NaN)).rejects.toThrow();
	});
	it('ticking a milestone stamps when; unticking clears it', async () => {
		const db = testDb();
		const g = await createGoal(db, { title: 'Run 10k', milestones: [{ text: '5k', done: false }] }, NOW);
		const ticked = (await updateGoal(db, g.id, { milestones: [{ text: '5k', done: true }] }, new Date('2026-12-02T09:00:00Z')))!;
		expect(ticked.milestones[0].done_at).toBe('2026-12-02T09:00:00.000Z');
		const again = (await updateGoal(db, g.id, { milestones: [{ text: '5k', done: true }] }, new Date('2026-12-05T09:00:00Z')))!;
		expect(again.milestones[0].done_at).toBe('2026-12-02T09:00:00.000Z');
		expect((await updateGoal(db, g.id, { milestones: [{ text: '5k', done: false }] }))!.milestones[0].done_at).toBeUndefined();
	});
	it('marking a goal done stamps done_at', async () => {
		const db = testDb();
		const g = await createGoal(db, { title: 'x' }, NOW);
		expect((await updateGoal(db, g.id, { status: 'done' }, NOW))!.done_at).toBe(NOW.toISOString());
	});
	it('a goal shows how consistent its linked habits have been', async () => {
		const db = testDb();
		const g = await createGoal(db, { title: 'See abs' }, NOW);
		const h = await createHabit(db, { name: 'Core', schedule: 'daily', goal_id: g.id }, new Date('2026-11-26T00:00:00Z'));
		for (const d of ['2026-11-26', '2026-11-27']) await toggleHabitLog(db, h.id, d);
		const page = (await getGoal(db, g.id, '2026-11-30'))!;
		expect(page.habits[0]).toMatchObject({ name: 'Core', consistency: 50 });
	});
});

describe('goals, timezones', () => {
	it('getGoal without a date uses the owner’s today', async () => {
		const db = testDb();
		const g = await createGoal(db, { title: 'Abs' }, NOW);
		const h = await createHabit(db, { name: 'Core', schedule: 'daily', goal_id: g.id }, NOW);
		await toggleHabitLog(db, h.id, '2026-12-01');
		vi.useFakeTimers();
		vi.setSystemTime(new Date('2026-11-30T20:00:00Z')); // 04:00 on 1 December in Singapore
		try {
			expect((await getGoal(db, g.id))!.habits[0].doneToday).toBe(true);
		} finally {
			vi.useRealTimers();
		}
	});
	it('rejects an unknown linked goal on a habit', async () => {
		const db = testDb();
		await expect(createHabit(db, { name: 'x', goal_id: 'nope' }, NOW)).rejects.toThrow(/goal/);
	});
});
