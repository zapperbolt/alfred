import { describe, expect, it } from 'vitest';
import { createTask, listTasks } from './records/tasks';
import { testDb } from './testdb';
import { saveCheckin } from './checkin';
import { loadToday } from './today';

const TZ = 'Asia/Singapore';
const at = (sgt: string) => new Date(new Date(`${sgt}+08:00`).toISOString());

async function seed(db: D1Database, lastCapture = '2026-11-29T12:00:00Z') {
	await db.prepare('INSERT OR IGNORE INTO settings (id, last_capture_at) VALUES (1, ?)').bind(lastCapture).run();
}

describe('loadToday', () => {
	it('morning at 08:00 Singapore: greeting, morning prompt, yesterday reflection', async () => {
		const db = testDb();
		await seed(db);
		await db.prepare("INSERT INTO reflections (date, learnings, briefing, generated_at) VALUES ('2026-11-29', 'L', 'B', 'x')").run();
		const t = await loadToday(db, TZ, at('2026-11-30T08:00:00'));
		expect(t.greeting).toBe('Good morning');
		expect(t.mode).toBe('morning');
		expect(t.reflection).toEqual({ learnings: 'L', briefing: 'B' });
		expect(t.date).toBe('2026-11-30');
	});
	it('evening mode from 18:00 Singapore, until 04:00', async () => {
		const db = testDb();
		await seed(db);
		expect((await loadToday(db, TZ, at('2026-11-30T18:00:00'))).mode).toBe('evening');
		expect((await loadToday(db, TZ, at('2026-12-01T01:30:00'))).mode).toBe('evening');
		expect((await loadToday(db, TZ, at('2026-11-30T13:00:00'))).mode).toBe('day');
	});
	it("today's tasks are the Today list; Important is only pinned notes", async () => {
		const db = testDb();
		await seed(db);
		const now = at('2026-11-30T09:00:00');
		await createTask(db, { title: 'due', due_date: '2026-11-30' }, now);
		await createTask(db, { title: 'later', due_date: '2026-12-09' }, now);
		await db.prepare("INSERT INTO notes (id, title, pinned, created_at) VALUES ('n1', 'pinned', 1, 'x'), ('n2', 'loose', 0, 'x')").run();
		const t = await loadToday(db, TZ, now);
		expect([...t.overdue, ...t.openToday].map((x) => x.id).sort()).toEqual((await listTasks(db, 'today', '2026-11-30')).map((x) => x.id).sort());
		expect(t.important.map((n) => n.title)).toEqual(['pinned']);
	});
	it('"Alfred noticed" counts what waits for a tap in the last 48 hours', async () => {
		const db = testDb();
		await seed(db);
		const ins = (id: string, status: string, created: string) =>
			db.prepare("INSERT INTO captures (id, client_id, raw_input, source, status, created_at) VALUES (?, ?, 'x', 'text', ?, ?)").bind(id, id, status, created).run();
		await ins('a', 'review', '2026-11-30T00:00:00Z');
		await ins('b', 'question', '2026-11-29T10:00:00Z');
		await ins('c', 'filed', '2026-11-30T00:00:00Z');
		await ins('d', 'review', '2026-11-25T00:00:00Z');
		expect((await loadToday(db, TZ, at('2026-11-30T09:00:00'))).noticedCount).toBe(2);
	});
	it('welcome back hides overdue', async () => {
		const db = testDb();
		await seed(db, '2026-11-25T12:00:00Z');
		const now = at('2026-11-30T09:00:00');
		await createTask(db, { title: 'old', due_date: '2026-11-20' }, now);
		await createTask(db, { title: 'today', due_date: '2026-11-30' }, now);
		const t = await loadToday(db, TZ, now);
		expect(t.welcomeBack).toBe(true);
		expect(t.openToday.map((x) => x.title)).toEqual(['today']);
		expect(t.overdueCount).toBe(1);
	});
	it('just after midnight the evening prompt stays, but habits and ticks are for the new day', async () => {
		const db = testDb();
		await seed(db);
		await db.prepare("INSERT INTO habits (id, name, target_per_week, created_at) VALUES ('h', 'Read', 3, 'x')").run();
		await db.prepare("INSERT INTO habit_log (id, habit_id, date, created_at) VALUES ('l', 'h', '2026-11-30', 'x')").run();
		const t = await loadToday(db, TZ, at('2026-12-01T00:10:00'));
		expect(t.mode).toBe('evening');
		expect(t.date).toBe('2026-11-30');
		expect(t.today).toBe('2026-12-01');
		expect(t.habitsToday[0].doneToday).toBe(false); // yesterday's tick is not today's
	});
	it("today's focus is last night's 'do differently', all day, and an intention set for today wins", async () => {
		const db = testDb();
		await seed(db);
		await db.prepare("INSERT INTO habits (id, name, target_per_week, created_at) VALUES ('g', 'Gym', 3, 'x'), ('r', 'Read', 1, 'x')").run();
		await db.prepare("INSERT INTO habit_log (id, habit_id, date, created_at) VALUES ('l1', 'g', '2026-11-30', 'x'), ('l2', 'r', '2026-11-30', 'x')").run();
		await saveCheckin(db, { date: '2026-11-30', answers: { day: 'ok', differently: 'sleep before midnight' } }, TZ, at('2026-11-30T22:00:00'));
		const t = await loadToday(db, TZ, at('2026-12-01T08:00:00'));
		expect(t.focus?.text).toBe('sleep before midnight');
		expect((await loadToday(db, TZ, at('2026-12-01T21:00:00'))).focus?.text).toBe('sleep before midnight');
		await saveCheckin(db, { date: '2026-11-30', answers: {}, tomorrow: 'Gym at 6' }, TZ, at('2026-11-30T22:30:00'));
		expect((await loadToday(db, TZ, at('2026-12-01T13:00:00'))).focus?.text).toBe('Gym at 6.');
	});
	it('tells Today whether the evening check-in is due', async () => {
		const db = testDb();
		await seed(db);
		expect((await loadToday(db, TZ, at('2026-11-30T19:00:00'))).checkin).toBe('due');
		expect((await loadToday(db, TZ, at('2026-11-30T09:00:00'))).checkin).toBe('not_yet');
	});
	it('a brand-new Alfred is not "welcome back"', async () => {
		const db = testDb();
		expect((await loadToday(db, TZ, at('2026-11-30T09:00:00'))).welcomeBack).toBe(false);
	});
	it('week in words is hidden when the week has nothing to show', async () => {
		const db = testDb();
		await seed(db);
		expect((await loadToday(db, TZ, at('2026-11-30T10:00:00'))).weekInWords).toBeNull();
	});
	it('week in words from Sunday evening through Tuesday (coach senate D15)', async () => {
		const db = testDb();
		await seed(db);
		await db.prepare("INSERT INTO journal (id, date, title, body, created_at) VALUES ('w1', '2026-11-25', 't', 'A long walk home cleared my head today.', '2026-11-25T10:00:00Z'), ('w2', '2026-11-29', 't', 'Sunday felt slow and kind to me today.', '2026-11-29T10:00:00Z')").run();
		expect((await loadToday(db, TZ, at('2026-11-29T19:00:00'))).weekInWords).not.toBeNull(); // Sunday evening
		expect((await loadToday(db, TZ, at('2026-11-29T10:00:00'))).weekInWords).toBeNull(); // Sunday morning
		expect((await loadToday(db, TZ, at('2026-11-30T10:00:00'))).weekInWords).not.toBeNull(); // Monday
		expect((await loadToday(db, TZ, at('2026-12-01T10:00:00'))).weekInWords).not.toBeNull(); // Tuesday
		expect((await loadToday(db, TZ, at('2026-12-02T10:00:00'))).weekInWords).toBeNull(); // Wednesday
	});
	it('at most one follow-up, only for held tasks', async () => {
		const db = testDb();
		await seed(db);
		const now = at('2026-11-30T09:00:00');
		const a = await createTask(db, { title: 'a', due_date: '2026-11-29' }, now);
		const b = await createTask(db, { title: 'b', due_date: '2026-11-29' }, now);
		await createTask(db, { title: 'not held', due_date: '2026-11-29' }, now);
		await db.prepare('UPDATE tasks SET hold = 1 WHERE id IN (?, ?)').bind(a.id, b.id).run();
		const t = await loadToday(db, TZ, now);
		expect(t.followUps).toHaveLength(1);
		expect([a.id, b.id]).toContain(t.followUps[0].id);
	});
});
