import { describe, expect, it } from 'vitest';
import { testDb } from '../testdb';
import { createTask, listOverdue, listTasks, nextDue, updateTask } from './tasks';
import { InvalidInput } from './util';

const NOW = new Date('2026-11-30T01:15:00Z');

describe('nextDue', () => {
	it('moves a repeating task on from its due date', () => {
		expect(nextDue('2026-11-30', 'daily', '2026-11-30')).toBe('2026-12-01');
		expect(nextDue('2026-11-27', 'weekdays', '2026-11-27')).toBe('2026-11-30'); // Fri → Mon
		expect(nextDue('2026-11-30', 'weekly', '2026-11-30')).toBe('2026-12-07');
		expect(nextDue('2026-01-31', 'monthly', '2026-01-31')).toBe('2026-02-28');
	});
	it('never lands in the past when finished late', () => {
		expect(nextDue('2026-11-20', 'weekly', '2026-11-30')).toBe('2026-12-04');
		expect(nextDue(null, 'daily', '2026-11-30')).toBe('2026-12-01');
	});
});

describe('repeating tasks', () => {
	it('finishing one makes the next, with subtasks unticked', async () => {
		const db = testDb();
		const t = await createTask(db, { title: 'Clean room', due_date: '2026-11-30', repeat: 'weekly', subtasks: [{ text: 'desk', done: true }] }, NOW);
		await updateTask(db, t.id, { status: 'done' }, NOW, '2026-11-30');
		const open = await listTasks(db, 'upcoming', '2026-11-30');
		expect(open).toHaveLength(1);
		expect(open[0]).toMatchObject({ title: 'Clean room', due_date: '2026-12-07', repeat: 'weekly' });
		expect(open[0].subtasks).toEqual([{ text: 'desk', done: false }]);
	});
	it('reopening and finishing again does not make a second copy', async () => {
		const db = testDb();
		const t = await createTask(db, { title: 'Pay rent', due_date: '2026-11-30', repeat: 'monthly' }, NOW);
		await updateTask(db, t.id, { status: 'done' }, NOW, '2026-11-30');
		await updateTask(db, t.id, { status: 'todo' }, NOW, '2026-11-30');
		await updateTask(db, t.id, { status: 'done' }, NOW, '2026-11-30');
		expect((await db.prepare("SELECT COUNT(*) AS n FROM tasks WHERE title = 'Pay rent'").first<{ n: number }>())!.n).toBe(2);
	});
});

describe('subtasks, estimates, postponing', () => {
	it('keeps a checklist and an estimate', async () => {
		const db = testDb();
		const t = await createTask(db, { title: 'Essay', subtasks: [{ text: 'outline', done: false }, { text: '', done: false }], estimate_min: 90 }, NOW);
		expect(t.subtasks).toEqual([{ text: 'outline', done: false }]);
		expect(t.estimate_min).toBe(90);
		await expect(createTask(db, { title: 'x', estimate_min: -5 }, NOW)).rejects.toThrow();
		await expect(createTask(db, { title: 'x', repeat: 'hourly' as never }, NOW)).rejects.toThrow();
	});
	it('counts each push to a later date, not the first date or moving earlier', async () => {
		const db = testDb();
		const t = await createTask(db, { title: 'Call bank' }, NOW);
		await updateTask(db, t.id, { due_date: '2026-11-30' }, NOW);
		await updateTask(db, t.id, { due_date: '2026-12-01' }, NOW);
		await updateTask(db, t.id, { due_date: '2026-12-03' }, NOW);
		await updateTask(db, t.id, { due_date: '2026-12-02' }, NOW);
		expect((await updateTask(db, t.id, { due_date: null }, NOW))!.postponed).toBe(3);
	});
	it('lists overdue tasks oldest first', async () => {
		const db = testDb();
		await createTask(db, { title: 'b', due_date: '2026-11-29' }, NOW);
		await createTask(db, { title: 'a', due_date: '2026-11-20' }, NOW);
		await createTask(db, { title: 'today', due_date: '2026-11-30' }, NOW);
		expect((await listOverdue(db, '2026-11-30')).map((t) => t.title)).toEqual(['a', 'b']);
	});
});

describe('tasks, timezones and validation', () => {
	it('a repeating task finished late at night is moved on from the owner’s today, not UTC', async () => {
		const db = testDb();
		const t = await createTask(db, { title: 'Stretch', due_date: '2026-11-30', repeat: 'daily' }, NOW);
		// 04:00 on 1 December in Singapore is still 30 November in UTC.
		await updateTask(db, t.id, { status: 'done' }, new Date('2026-11-30T20:00:00Z'));
		const next = (await listTasks(db, 'upcoming', '2026-11-30')).find((x) => x.title === 'Stretch')!;
		expect(next.due_date).toBe('2026-12-02');
	});
	it('stopping the repeat while finishing makes no next copy', async () => {
		const db = testDb();
		const t = await createTask(db, { title: 'Water plants', due_date: '2026-11-30', repeat: 'weekly' }, NOW);
		await updateTask(db, t.id, { status: 'done', repeat: null }, NOW, '2026-11-30');
		expect((await db.prepare("SELECT COUNT(*) AS n FROM tasks WHERE title = 'Water plants'").first<{ n: number }>())!.n).toBe(1);
	});
	it('checks tags, goal, hold and sort', async () => {
		const db = testDb();
		await expect(createTask(db, { title: 'x', tags: 'work' as never }, NOW)).rejects.toBeInstanceOf(InvalidInput);
		await expect(createTask(db, { title: 'x', goal_id: 'no-such-goal' }, NOW)).rejects.toBeInstanceOf(InvalidInput);
		const t = await createTask(db, { title: 'x', tags: ['Work', 'work', ' '] }, NOW);
		expect(JSON.parse(t.tags)).toEqual(['work']);
		await expect(updateTask(db, t.id, { sort: 'top' as never }, NOW)).rejects.toBeInstanceOf(InvalidInput);
		await expect(updateTask(db, t.id, { project: { a: 1 } as never }, NOW)).rejects.toBeInstanceOf(InvalidInput);
	});
	it('an empty due date clears it', async () => {
		const db = testDb();
		const t = await createTask(db, { title: 'x', due_date: '2026-12-01' }, NOW);
		expect((await updateTask(db, t.id, { due_date: '' as never }, NOW, '2026-11-30'))!.due_date).toBeNull();
	});
});
