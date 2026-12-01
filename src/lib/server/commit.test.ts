import { describe, expect, it } from 'vitest';
import { loadToday } from './today';
import { createGoal, updateGoal } from './records/goals';
import { createTask } from './records/tasks';
import { lapseFollowUps } from './reflect';
import { answerFollowUp, becoming, holdForWeek, isWeekReviewTime, nextFollowUp, openHolds } from './rituals';
import { testDb } from './testdb';

const TZ = 'UTC';
const SUNDAY = '2026-12-06';

describe('weekly commitments are held tasks for a week (coach senate D14)', () => {
	it('made on Sunday evening, they belong to the coming week, with no due date', async () => {
		const db = testDb();
		const made = await holdForWeek(db, [{ title: 'Gym three times', if_then: 'If I get home late, then 10 push-ups' }, { title: 'Call Nan' }], SUNDAY);
		expect(made).toHaveLength(2);
		const rows = (await db.prepare('SELECT title, hold, due_date, week_of, if_then FROM tasks ORDER BY title').all()).results;
		expect(rows).toEqual([
			{ title: 'Call Nan', hold: 1, due_date: null, week_of: '2026-12-07', if_then: null },
			{ title: 'Gym three times', hold: 1, due_date: null, week_of: '2026-12-07', if_then: 'If I get home late, then 10 push-ups' }
		]);
	});
	it('made on a Monday, they belong to this week', async () => {
		const db = testDb();
		await holdForWeek(db, [{ title: 'Read' }], '2026-12-07');
		expect((await db.prepare('SELECT week_of FROM tasks').first<{ week_of: string }>())!.week_of).toBe('2026-12-07');
	});
	it('never more than three open, counting the ones already held', async () => {
		const db = testDb();
		const old = await createTask(db, { title: 'Old promise' });
		await db.prepare('UPDATE tasks SET hold = 1 WHERE id = ?').bind(old.id).run();
		await expect(holdForWeek(db, [{ title: 'a' }, { title: 'b' }, { title: 'c' }], SUNDAY)).rejects.toThrow(/three/);
		expect(await openHolds(db)).toBe(1);
	});
	it('asked about once, on the last day of their week, not before', async () => {
		const db = testDb();
		await holdForWeek(db, [{ title: 'Gym three times' }], SUNDAY);
		expect(await nextFollowUp(db, '2026-12-08')).toBeNull();
		expect(await nextFollowUp(db, '2026-12-12')).toBeNull();
		expect((await nextFollowUp(db, '2026-12-13'))?.title).toBe('Gym three times');
	});
	it('a lapsed commitment never turns into an overdue task on Today', async () => {
		const db = testDb();
		await holdForWeek(db, [{ title: 'Gym three times' }], SUNDAY);
		await nextFollowUp(db, '2026-12-13', new Date('2026-12-13T10:00:00Z'));
		await lapseFollowUps(db, '2026-12-14', TZ);
		const t = await loadToday(db, TZ, new Date('2026-12-15T10:00:00Z'));
		expect(t.overdue).toEqual([]);
		expect(t.openToday).toEqual([]);
	});
	it('the weekly session stays open from Sunday 18:00 through Tuesday (D15)', () => {
		expect(isWeekReviewTime(TZ, new Date('2026-12-06T17:00:00Z'), 17)).toBe(false);
		expect(isWeekReviewTime(TZ, new Date('2026-12-06T18:30:00Z'), 18)).toBe(true);
		expect(isWeekReviewTime(TZ, new Date('2026-12-08T20:00:00Z'), 20)).toBe(true);
		expect(isWeekReviewTime(TZ, new Date('2026-12-09T09:00:00Z'), 9)).toBe(false);
	});
});

describe('delta pass findings (weekly loop)', () => {
	it('L: asked only on its Sunday; unasked after that, it lapses quietly', async () => {
		const db = testDb();
		await holdForWeek(db, [{ title: 'Gym' }], '2026-11-30');
		expect(await nextFollowUp(db, '2026-12-07')).toBeNull();
		await lapseFollowUps(db, '2026-12-07', TZ);
		expect(await openHolds(db)).toBe(0);
	});
	it('F3: "Still on" for a weekly commitment ends with its week, freeing the slot', async () => {
		const db = testDb();
		const [c] = await holdForWeek(db, [{ title: 'Call mum' }], '2026-11-30');
		expect((await nextFollowUp(db, '2026-12-06'))!.id).toBe(c.id);
		await answerFollowUp(db, c.id, 'still_on');
		await lapseFollowUps(db, '2026-12-07', TZ);
		expect(await openHolds(db)).toBe(0);
	});
	it('M: after midnight still belongs to the evening before, as on Today', () => {
		expect(isWeekReviewTime(TZ, new Date('2026-12-09T01:30:00Z'), 1)).toBe(true);
		expect(isWeekReviewTime(TZ, new Date('2026-12-07T02:00:00Z'), 2)).toBe(true);
	});
});

describe('who you are becoming (coach senate D13)', () => {
	it('is a line on a goal, in your words, at most three', async () => {
		const db = testDb();
		for (const [title, identity] of [
			['Gym', 'Someone who shows up to the gym'],
			['Study', 'A person who finishes what they start'],
			['Sleep', 'Someone rested'],
			['Read', 'A reader']
		]) {
			const g = await createGoal(db, { title });
			await updateGoal(db, g.id, { identity });
		}
		const b = await becoming(db);
		expect(b).toHaveLength(3);
		expect(b[0].identity).toBe('Someone who shows up to the gym');
	});
});
