import { describe, expect, it } from 'vitest';
import type { AiRunner } from './ai';
import { monthData } from './calendar';
import { patterns } from './patterns';
import { createEvent } from './records/events';
import { createGoal, logGoalValue, updateGoal } from './records/goals';
import { createHabit, logHabitValue, toggleHabitLog } from './records/habits';
import { createTask, updateTask } from './records/tasks';
import { makeReview, periodFor, reviewStats } from './reviews';
import { testDb, testKv } from './testdb';
import { timeline } from './timeline';
import { addDays } from '$lib/time';

const OLD = new Date('2026-10-01T00:00:00Z');
const page = (db: D1Database, date: string, mood: number | null, type = 'reflection', tags: string[] = []) =>
	db
		.prepare('INSERT INTO journal (id, date, title, body, type, mood, tags, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
		.bind(crypto.randomUUID(), date, 't', 'b', type, mood, JSON.stringify(tags), `${date}T10:00:00Z`)
		.run();

describe('calendar', () => {
	it('puts events, tasks and journal pages on their days', async () => {
		const db = testDb();
		await createEvent(db, { title: 'Exam', date: '2026-12-10', kind: 'exam' }, OLD);
		await createTask(db, { title: 'Revise', due_date: '2026-12-09' }, OLD);
		await page(db, '2026-12-09', 4);
		const m = await monthData(db, '2026-12');
		expect(m.days['2026-12-10'].events[0].title).toBe('Exam');
		expect(m.days['2026-12-09'].tasks[0].title).toBe('Revise');
		expect(m.days['2026-12-09'].pages).toHaveLength(1);
		expect(m.days['2026-12-01']).toBeUndefined();
	});
	it('refuses a malformed month', async () => {
		await expect(monthData(testDb(), '2026-13')).rejects.toThrow();
	});
});

describe('patterns', () => {
	it('compares mood on days a habit was done and not, once there is enough', async () => {
		const db = testDb();
		const h = await createHabit(db, { name: 'Gym', schedule: 'daily' }, OLD);
		for (let i = 0; i < 12; i++) {
			const d = addDays('2026-11-01', i);
			const did = i % 2 === 0;
			if (did) await toggleHabitLog(db, h.id, d);
			await page(db, d, did ? 4 : 2);
		}
		const p = await patterns(db, '2026-11-30');
		const m = p.mood.find((x) => x.habit === 'Gym')!;
		expect(m).toMatchObject({ withMood: 4, withoutMood: 2, days: 12 });
	});
	it('says nothing from too little data', async () => {
		const db = testDb();
		const h = await createHabit(db, { name: 'Gym', schedule: 'daily' }, OLD);
		await toggleHabitLog(db, h.id, '2026-11-01');
		await page(db, '2026-11-01', 4);
		expect((await patterns(db, '2026-11-30')).mood).toEqual([]);
	});
	it('compares mood after enough sleep with after too little', async () => {
		const db = testDb();
		const h = await createHabit(db, { name: 'Sleep', unit: 'hours', target_value: 7 }, OLD);
		for (let i = 0; i < 10; i++) {
			const d = addDays('2026-11-01', i);
			await logHabitValue(db, h.id, d, i < 5 ? 8 : 5);
			await page(db, d, i < 5 ? 4 : 3);
		}
		const m = (await patterns(db, '2026-11-30')).measured.find((x) => x.habit === 'Sleep')!;
		expect(m).toMatchObject({ threshold: 7, aboveMood: 4, belowMood: 3 });
	});
	it('notices what keeps coming up', async () => {
		const db = testDb();
		for (const d of ['2026-11-10', '2026-11-15', '2026-11-20']) await page(db, d, null, 'struggle', ['exams']);
		await page(db, '2026-11-21', null, 'reflection', ['family']);
		expect((await patterns(db, '2026-11-30')).themes).toEqual([{ tag: 'exams', count: 3, struggles: 3 }]);
	});
});

describe('timeline', () => {
	it('tells your story by month, newest first', async () => {
		const db = testDb();
		const g = await createGoal(db, { title: 'Run a 10k', milestones: [{ text: '5k', done: false }] }, new Date('2026-09-02T00:00:00Z'));
		await updateGoal(db, g.id, { milestones: [{ text: '5k', done: true }] }, new Date('2026-10-05T00:00:00Z'));
		await updateGoal(db, g.id, { status: 'done' }, new Date('2026-11-20T00:00:00Z'));
		await page(db, '2026-11-02', null, 'win');
		await createEvent(db, { title: 'Trip to Bali', date: '2026-10-20', kind: 'trip' }, OLD);
		const t = await timeline(db, '2026-11-30');
		expect(t.map((m) => m.month)).toEqual(['2026-11', '2026-10', '2026-09']);
		expect(t[0].items.map((i) => i.kind)).toEqual(['goal_done', 'win']);
		expect(t[1].items.map((i) => i.title)).toEqual(['Trip to Bali', '5k']);
		expect(t[2].items[0]).toMatchObject({ kind: 'goal_set', title: 'Run a 10k' });
	});
	it('leaves out what has not happened yet', async () => {
		const db = testDb();
		await createEvent(db, { title: 'Future trip', date: '2027-01-20', kind: 'trip' }, OLD);
		expect(await timeline(db, '2026-11-30')).toEqual([]);
	});
});

describe('reviews', () => {
	it('names the period: last week on Monday, last month on the 1st', () => {
		expect(periodFor('2026-11-30')).toEqual([{ period: '2026-W48', kind: 'week', start: '2026-11-23', end: '2026-11-29' }]);
		expect(periodFor('2026-12-01')).toEqual([{ period: '2026-11', kind: 'month', start: '2026-11-01', end: '2026-11-30' }]);
		expect(periodFor('2026-12-02')).toEqual([]);
	});
	it('counts the week in code', async () => {
		const db = testDb();
		const h = await createHabit(db, { name: 'Read', schedule: 'daily' }, OLD);
		for (const d of ['2026-11-23', '2026-11-24', '2026-11-25']) await toggleHabitLog(db, h.id, d);
		const t = await createTask(db, { title: 'Essay' }, OLD);
		await updateTask(db, t.id, { status: 'done' }, new Date('2026-11-25T05:00:00Z'));
		await page(db, '2026-11-24', 4);
		await page(db, '2026-11-26', 2);
		const g = await createGoal(db, { title: 'Save', unit: '$', target_value: 1000 }, OLD);
		await logGoalValue(db, g.id, '2026-11-20', 100);
		await logGoalValue(db, g.id, '2026-11-27', 250);
		const s = await reviewStats(db, '2026-11-23', '2026-11-29');
		expect(s).toMatchObject({ tasksDone: 1, journalDays: 2, moodAvg: 3 });
		expect(s.habits).toEqual([{ name: 'Read', done: 3, expected: 7 }]);
		expect(s.goals).toEqual([{ title: 'Save', from: 100, to: 250, unit: '$', target: 1000 }]);
	});
	it('stores the review even when the AI is unavailable, once', async () => {
		const db = testDb();
		const broken: AiRunner = { run: async () => { throw new Error('down'); } };
		await makeReview({ DB: db, KV: testKv(), AI: broken }, { period: '2026-W48', kind: 'week', start: '2026-11-23', end: '2026-11-29' }, false, OLD);
		await makeReview({ DB: db, KV: testKv(), AI: broken }, { period: '2026-W48', kind: 'week', start: '2026-11-23', end: '2026-11-29' }, false, OLD);
		const rows = (await db.prepare('SELECT period, paragraph FROM reviews').all()).results;
		expect(rows).toEqual([{ period: '2026-W48', paragraph: '' }]);
	});
	it('writes the paragraph from the numbers when the AI answers', async () => {
		const db = testDb();
		const ai: AiRunner = { run: async () => ({ response: 'A steady week. Reading held up.' }) };
		await page(db, '2026-11-24', 3);
		await makeReview({ DB: db, KV: testKv(), AI: ai }, { period: '2026-W48', kind: 'week', start: '2026-11-23', end: '2026-11-29' }, true, OLD);
		expect((await db.prepare('SELECT paragraph FROM reviews').first<{ paragraph: string }>())!.paragraph).toBe('A steady week. Reading held up.');
	});
});

describe('reviews and patterns, more', () => {
	it('counts a task finished early on Monday morning, Singapore time, in that week', async () => {
		const db = testDb();
		const t = await createTask(db, { title: 'Essay' }, OLD);
		// 07:00 on Monday 23 Nov in Singapore is still Sunday 22 Nov in UTC.
		await updateTask(db, t.id, { status: 'done' }, new Date('2026-11-22T23:00:00Z'));
		expect((await reviewStats(db, '2026-11-23', '2026-11-29', 'Asia/Singapore')).tasksDone).toBe(1);
		expect((await reviewStats(db, '2026-11-16', '2026-11-22', 'Asia/Singapore')).tasksDone).toBe(0);
	});
	it('a set-days habit is compared only on its own days', async () => {
		const db = testDb();
		const h = await createHabit(db, { name: 'Gym', schedule: 'days', days: [1] }, OLD); // Mondays
		// Every Monday done (mood 5); every other day it was never asked of you (mood 3).
		for (let d = '2026-10-05'; d <= '2026-11-29'; d = addDays(d, 1)) {
			const monday = new Date(`${d}T12:00:00Z`).getUTCDay() === 1;
			if (monday) await toggleHabitLog(db, h.id, d);
			await page(db, d, monday ? 5 : 3);
		}
		expect((await patterns(db, '2026-11-30')).mood).toEqual([]); // no missed Mondays: nothing to compare
	});
});

describe('timeline, more', () => {
	it('an event links to its day on the calendar', async () => {
		const db = testDb();
		await createEvent(db, { title: 'Trip to Bali', date: '2026-11-10', kind: 'trip' }, OLD);
		const items = (await timeline(db, '2026-11-30')).flatMap((m) => m.items);
		expect(items.find((i) => i.title === 'Trip to Bali')!.href).toBe('/calendar?month=2026-11&day=2026-11-10');
	});
	it('dates what was stored in UTC by the owner’s own day', async () => {
		const db = testDb();
		await createGoal(db, { title: 'Run a 10k' }, new Date('2026-11-29T23:00:00Z')); // 07:00 on 30 Nov in Singapore
		const items = (await timeline(db, '2026-11-30', 'Asia/Singapore')).flatMap((m) => m.items);
		expect(items.find((i) => i.kind === 'goal_set')!.date).toBe('2026-11-30');
	});
});
