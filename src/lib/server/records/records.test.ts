import { describe, expect, it } from 'vitest';
import { search } from '../search';
import { testDb } from '../testdb';
import { createGoal, getGoal, goalProgress, listGoals, updateGoal } from './goals';
import { createHabit, habitWeek, listHabits, toggleHabitLog, weeksOnTarget } from './habits';
import { deleteJournal, listJournal, onThisDay, updateJournalBody } from './journal';
import { createNote, listNotes, updateNote } from './notes';
import { createTask, listTasks, updateTask } from './tasks';

const NOW = new Date('2026-11-30T01:15:00Z');
const TODAY = '2026-11-30';

describe('tasks', () => {
	it("today's list: overdue, due today and doing; not later or done", async () => {
		const db = testDb();
		const mk = (title: string, due: string | null, status = 'todo') => createTask(db, { title, due_date: due, status: status as never }, NOW);
		await mk('overdue', '2026-11-28');
		await mk('today', TODAY);
		await mk('doing', null, 'doing');
		await mk('later', '2026-12-02');
		await mk('done', '2026-11-29', 'done');
		await mk('someday', null);
		expect((await listTasks(db, 'today', TODAY)).map((t) => t.title).sort()).toEqual(['doing', 'overdue', 'today']);
		expect((await listTasks(db, 'upcoming', TODAY)).map((t) => t.title)).toEqual(['later']);
		expect((await listTasks(db, 'anytime', TODAY)).map((t) => t.title)).toEqual(['someday']);
		expect((await listTasks(db, 'done', TODAY)).map((t) => t.title)).toEqual(['done']);
	});
	it('completing sets completed_at, reopening clears it', async () => {
		const db = testDb();
		const t = await createTask(db, { title: 'x' }, NOW);
		expect((await updateTask(db, t.id, { status: 'done' }, NOW))!.completed_at).toBeTruthy();
		expect((await updateTask(db, t.id, { status: 'todo' }, NOW))!.completed_at).toBeNull();
	});
	it('editing a title updates search; unknown fields are ignored', async () => {
		const db = testDb();
		const t = await createTask(db, { title: 'Book dentist' }, NOW);
		await updateTask(db, t.id, { title: 'Book physio', source_capture_id: 'hack' } as never, NOW);
		expect(await search(db, 'dentist')).toEqual([]);
		expect((await search(db, 'physio'))[0].ref_id).toBe(t.id);
	});
	it('an impossible due date is refused', async () => {
		const db = testDb();
		await expect(createTask(db, { title: 'x', due_date: '2026-02-30' }, NOW)).rejects.toThrow();
	});
});

describe('goals', () => {
	it('progress: milestones first, then linked tasks, else 0', () => {
		expect(goalProgress({ milestones: [{ text: 'a', done: true }, { text: 'b', done: false }, { text: 'c', done: false }, { text: 'd', done: false }] }, [])).toBe(0.25);
		expect(goalProgress({ milestones: [] }, [{ status: 'done' }, { status: 'done' }, { status: 'todo' }])).toBeCloseTo(0.667, 2);
		expect(goalProgress({ milestones: [] }, [])).toBe(0);
	});
	it('a goal page holds its tasks, habits and progress', async () => {
		const db = testDb();
		const g = await createGoal(db, { title: 'Get fit' }, NOW);
		await createTask(db, { title: 'Buy shoes', goal_id: g.id, status: 'done' }, NOW);
		await createHabit(db, { name: 'Run', goal_id: g.id }, NOW);
		const page = (await getGoal(db, g.id))!;
		expect(page.tasks).toHaveLength(1);
		expect(page.habits).toHaveLength(1);
		expect(page.progress).toBe(1);
		await updateGoal(db, g.id, { milestones: [{ text: '5k', done: false }] });
		expect((await listGoals(db))[0].progress).toBe(0);
	});
});

describe('habits: weekly, never a day streak (senate D13)', () => {
	it('weeksOnTarget counts finished weeks that met the target, plus this week once met', () => {
		const days = (start: string, n: number) => Array.from({ length: n }, (_, i) => new Date(Date.parse(`${start}T12:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10));
		// Daily habit, 6 of 7 last week: no week on target, and nothing resets to zero on screen.
		expect(weeksOnTarget(days('2026-11-23', 6), TODAY, 7)).toBe(0);
		// Three times a week: 3, 4 and 3 in the last three weeks.
		const logs = [...days('2026-11-09', 3), ...days('2026-11-16', 4), ...days('2026-11-23', 3)];
		expect(weeksOnTarget(logs, TODAY, 3)).toBe(3);
		// A missed week breaks the run of weeks, not of days.
		expect(weeksOnTarget([...days('2026-11-09', 3), ...days('2026-11-23', 3)], TODAY, 3)).toBe(1);
		// This week counts as soon as it is met.
		expect(weeksOnTarget([...logs, ...days('2026-11-30', 1)], '2026-11-30', 1)).toBe(4);
	});
	it('habitWeek is Monday to Sunday with done days', async () => {
		const db = testDb();
		const h = await createHabit(db, { name: 'Read', target_per_week: 3 }, NOW);
		await toggleHabitLog(db, h.id, '2026-11-30');
		await toggleHabitLog(db, h.id, '2026-12-02', true);
		const w = await habitWeek(db, h.id, '2026-12-03');
		expect(w.days.map((d) => d.date)).toEqual(['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
		expect(w.done).toBe(2);
		expect(w.target).toBe(3);
		expect(w.days[2]).toMatchObject({ done: true, minimum: true });
	});
	it('toggling twice leaves nothing', async () => {
		const db = testDb();
		const h = await createHabit(db, { name: 'Read' }, NOW);
		expect(await toggleHabitLog(db, h.id, TODAY)).toBe(true);
		expect(await toggleHabitLog(db, h.id, TODAY)).toBe(false);
		expect((await db.prepare('SELECT COUNT(*) AS n FROM habit_log').first<{ n: number }>())!.n).toBe(0);
	});
	it('listHabits gives this week and weeks on target for active habits', async () => {
		const db = testDb();
		const h = await createHabit(db, { name: 'Read', target_per_week: 1, minimum: 'one page' }, NOW);
		await createHabit(db, { name: 'Old', active: 0 }, NOW);
		await toggleHabitLog(db, h.id, TODAY);
		const list = await listHabits(db, TODAY);
		expect(list).toHaveLength(1);
		expect(list[0]).toMatchObject({ name: 'Read', minimum: 'one page', doneToday: true, week: { done: 1, target: 1 }, weeksOnTarget: 1 });
	});
});

describe('journal', () => {
	async function page(db: D1Database, id: string, date: string, body: string, quick = 0) {
		await db
			.prepare("INSERT INTO journal (id, date, title, body, quick, created_at) VALUES (?, ?, ?, ?, ?, ?)")
			.bind(id, date, body.slice(0, 20), body, quick, `${date}T10:00:00Z`)
			.run();
	}
	it('the owner editing a page marks it theirs and reindexes', async () => {
		const db = testDb();
		await page(db, 'j1', TODAY, 'first words');
		const j = (await updateJournalBody(db, 'j1', 'my own words now'))!;
		expect(j.clean_method).toBe('owner');
		expect((await search(db, 'own words'))[0].ref_id).toBe('j1');
	});
	it('the timeline hides quick notes-to-self and can filter by month', async () => {
		const db = testDb();
		await page(db, 'a', '2026-11-30', 'a long reflective entry');
		await page(db, 'b', '2026-11-30', 'call mum', 1);
		await page(db, 'c', '2026-10-02', 'october');
		expect((await listJournal(db, {})).map((j) => j.id)).toEqual(['a', 'c']);
		expect((await listJournal(db, { month: '2026-10' })).map((j) => j.id)).toEqual(['c']);
	});
	it('on this day finds a week, a month and a year ago', async () => {
		const db = testDb();
		await page(db, 'y', '2025-11-30', 'a year ago');
		await page(db, 'w', '2026-11-23', 'a week ago');
		const r = await onThisDay(db, TODAY);
		expect(r.map((x) => x.label)).toEqual(['1 week ago', '1 year ago']);
		expect(r[1].entries[0].id).toBe('y');
	});
	it('deleting a page removes it from search', async () => {
		const db = testDb();
		await page(db, 'j1', TODAY, 'zebra words');
		await updateJournalBody(db, 'j1', 'zebra words');
		await deleteJournal(db, 'j1');
		expect(await search(db, 'zebra')).toEqual([]);
	});
});

describe('notes', () => {
	it('pinned notes are Important and filter by type', async () => {
		const db = testDb();
		const n = await createNote(db, { title: 'Passport renewal by Feb', type: 'note' }, NOW);
		await createNote(db, { title: 'Podcast', type: 'idea' }, NOW);
		await updateNote(db, n.id, { pinned: 1 });
		expect((await listNotes(db, { pinned: true })).map((x) => x.title)).toEqual(['Passport renewal by Feb']);
		expect((await listNotes(db, { type: 'idea' })).map((x) => x.title)).toEqual(['Podcast']);
	});
});
