import { describe, expect, it } from 'vitest';
import { getDay, morningStatus, saveMorning } from './morning';
import { dismissNudge, nudges } from './nudges';
import { createEvent } from './records/events';
import { createGoal } from './records/goals';
import { createHabit } from './records/habits';
import { createNote } from './records/notes';
import { createPerson } from './records/people';
import { createTask, updateTask } from './records/tasks';
import { testDb } from './testdb';

const TZ = 'Asia/Singapore';
// 2026-11-30 is a Monday. 01:15Z = 09:15 in Singapore; 11:15Z = 19:15.
const MORNING = new Date('2026-11-30T01:15:00Z');
const EVENING = new Date('2026-11-30T11:15:00Z');
const OLD = new Date('2026-11-01T00:00:00Z');

const page = (db: D1Database, date: string) =>
	db.prepare("INSERT INTO journal (id, date, title, body, created_at) VALUES (?, ?, 't', 'b', ?)").bind(crypto.randomUUID(), date, `${date}T10:00:00Z`).run();
const keys = async (db: D1Database, now = MORNING, honest = false) => (await nudges(db, TZ, now, honest)).map((n) => n.key);

describe('morning check-in', () => {
	it('is due in the morning until saved', async () => {
		const db = testDb();
		expect(await morningStatus(db, TZ, MORNING)).toBe('due');
		expect(await morningStatus(db, TZ, EVENING)).toBe('not_now');
		await saveMorning(db, '2026-11-30', { priorities: [{ title: 'Finish essay' }], obstacle: 'Phone', energy: 3 }, MORNING);
		expect(await morningStatus(db, TZ, MORNING)).toBe('done');
	});
	it('picks existing tasks or adds new ones due today, at most three, once', async () => {
		const db = testDb();
		const t = await createTask(db, { title: 'Call bank' }, OLD);
		const input = { priorities: [{ task_id: t.id }, { title: 'Gym' }, { title: 'Read' }, { title: 'Fourth' }], obstacle: '', energy: null };
		await saveMorning(db, '2026-11-30', input, MORNING);
		await saveMorning(db, '2026-11-30', input, MORNING);
		const day = (await getDay(db, '2026-11-30'))!;
		expect(day.priorities.map((p) => p.title)).toEqual(['Call bank', 'Gym', 'Read']);
		expect((await db.prepare("SELECT COUNT(*) AS n FROM tasks WHERE title = 'Gym' AND due_date = '2026-11-30'").first<{ n: number }>())!.n).toBe(1);
		await updateTask(db, t.id, { status: 'done' });
		expect((await getDay(db, '2026-11-30'))!.priorities[0].done).toBe(true);
	});
});

describe('nudges', () => {
	it('never counts days without writing: welcome back covers that (coach senate D12)', async () => {
		const db = testDb();
		await page(db, '2026-11-20');
		expect(await keys(db)).not.toContain('journal');
		expect(await keys(db, MORNING, true)).not.toContain('journal');
	});
	it('honest mode asks, it never scolds (coach senate D12)', async () => {
		const db = testDb();
		await createGoal(db, { title: 'Run a 10k' }, OLD);
		await createHabit(db, { name: 'Swim', schedule: 'weekly', target_per_week: 3 }, OLD);
		const t = await createTask(db, { title: 'Call the bank', due_date: '2026-11-20' }, OLD);
		for (const d of ['2026-11-21', '2026-11-22', '2026-11-23']) await updateTask(db, t.id, { due_date: d });
		const sunday = new Date('2026-12-06T01:15:00Z');
		const texts = (await nudges(db, TZ, sunday, true)).map((n) => n.text).join(' | ');
		for (const bad of ['just a wish', 'No more', 'avoiding', 'Do it today or let it go']) expect(texts).not.toContain(bad);
	});
	it('a nudge dismissed this week stays away until next week', async () => {
		const db = testDb();
		await createGoal(db, { title: 'Run a 10k' }, OLD);
		const n = (await nudges(db, TZ, MORNING)).find((x) => x.key.startsWith('goal:'))!;
		await dismissNudge(db, n.key, '2026-11-30');
		expect(await keys(db)).not.toContain(n.key);
		expect(await keys(db, new Date('2026-12-07T01:15:00Z'))).toContain(n.key);
	});
	it('asks about a task pushed back three times', async () => {
		const db = testDb();
		const t = await createTask(db, { title: 'Call bank', due_date: '2026-11-25' }, OLD);
		for (const d of ['2026-11-26', '2026-11-27', '2026-11-28']) await updateTask(db, t.id, { due_date: d });
		const n = (await nudges(db, TZ, MORNING, false)).find((x) => x.key === `postponed:${t.id}`)!;
		expect(n.text).toContain('Call bank');
		const honest = (await nudges(db, TZ, MORNING, true)).find((x) => x.key === `postponed:${t.id}`)!;
		expect(honest.text).not.toBe(n.text);
	});
	it('notices a goal nothing has moved this week, but not a new one', async () => {
		const db = testDb();
		const g = await createGoal(db, { title: 'Run a 10k' }, OLD);
		await createGoal(db, { title: 'New goal' }, new Date('2026-11-29T00:00:00Z'));
		expect(await keys(db)).toEqual(expect.arrayContaining([`goal:${g.id}`]));
		expect((await keys(db)).filter((k) => k.startsWith('goal:'))).toHaveLength(1);
	});
	it('in the evening, notices a set-day habit not ticked today', async () => {
		const db = testDb();
		const h = await createHabit(db, { name: 'Gym', schedule: 'days', days: [1, 3, 5] }, OLD);
		expect(await keys(db, MORNING)).not.toContain(`habit:${h.id}`);
		expect(await keys(db, EVENING)).toContain(`habit:${h.id}`);
	});
	it('warns of a deadline or exam in the next two days, and a birthday in three', async () => {
		const db = testDb();
		const e = await createEvent(db, { title: 'Chemistry exam', date: '2026-12-02', kind: 'exam' }, OLD);
		const p = await createPerson(db, { name: 'Priya', birthday: '2001-12-03' }, OLD);
		const k = await keys(db);
		expect(k).toContain(`soon:${e.id}`);
		expect(k).toContain(`birthday:${p.id}`);
	});
	it('reminds you to catch up with someone, and to look back on a decision', async () => {
		const db = testDb();
		const p = await createPerson(db, { name: 'Mum', contact_every_days: 7, last_contact: '2026-11-20' }, OLD);
		const d = await createNote(db, { title: 'Quit the club', type: 'decision', revisit_date: '2026-11-30' }, OLD);
		const k = await keys(db);
		expect(k).toContain(`contact:${p.id}`);
		expect(k).toContain(`decision:${d.id}`);
	});
	it('every nudge links somewhere', async () => {
		const db = testDb();
		await createTask(db, { title: 'x', due_date: '2026-11-25' }, OLD);
		await createEvent(db, { title: 'Exam', date: '2026-12-01', kind: 'exam' }, OLD);
		for (const n of await nudges(db, TZ, MORNING, false)) expect(n.href).toMatch(/^\//);
	});
});

describe('nudges, more', () => {
	it('a birthday stored both on the person and as an event nudges once', async () => {
		const db = testDb();
		const p = await createPerson(db, { name: 'Priya', birthday: '2001-12-01' }, OLD);
		await createEvent(db, { title: "Priya's birthday", date: '2001-12-01', kind: 'birthday', person_id: p.id }, OLD);
		expect((await keys(db)).filter((k) => k === `birthday:${p.id}`)).toHaveLength(1);
	});
	it('a goal moved by a reading, a finished task or a linked habit is not nudged', async () => {
		const db = testDb();
		const [byLog, byTask, byHabit, still] = await Promise.all(['Save', 'Ship', 'Abs', 'Stuck'].map((title) => createGoal(db, { title, target_value: 10 }, OLD)));
		await db.prepare("INSERT INTO goal_log (id, goal_id, date, value, created_at) VALUES ('l', ?, '2026-11-28', 3, 'x')").bind(byLog.id).run();
		const t = await createTask(db, { title: 'Ship it', goal_id: byTask.id }, OLD);
		await updateTask(db, t.id, { status: 'done' }, new Date('2026-11-29T02:00:00Z'));
		const h = await createHabit(db, { name: 'Core', schedule: 'daily', goal_id: byHabit.id }, OLD);
		await db.prepare("INSERT INTO habit_log (id, habit_id, date, created_at) VALUES ('hl', ?, '2026-11-29', 'x')").bind(h.id).run();
		const goalKeys = (await keys(db)).filter((k) => k.startsWith('goal:'));
		expect(goalKeys).toEqual([`goal:${still.id}`]);
	});
	it('a morning check-in ignores a priority that is not a real task id', async () => {
		const db = testDb();
		await saveMorning(db, '2026-11-30', { priorities: [{ task_id: { evil: 1 } as never }, { title: 'Read' }], obstacle: '', energy: null }, MORNING);
		expect((await getDay(db, '2026-11-30'))!.priorities.map((p) => p.title)).toEqual(['Read']);
	});
});
