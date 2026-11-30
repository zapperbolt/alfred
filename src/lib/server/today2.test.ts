import { describe, expect, it } from 'vitest';
import { saveMorning } from './morning';
import { createEvent } from './records/events';
import { createHabit } from './records/habits';
import { createTask } from './records/tasks';
import { loadToday } from './today';
import { testDb } from './testdb';

const TZ = 'Asia/Singapore';
const MORNING = new Date('2026-11-30T01:15:00Z'); // Monday 09:15
const OLD = new Date('2026-11-01T00:00:00Z');

describe('Today, second build', () => {
	it('keeps overdue apart, adds up planned time, and lists events today and coming up', async () => {
		const db = testDb();
		await db.prepare("INSERT INTO journal (id, date, title, body, created_at) VALUES ('j', '2026-11-29', 't', 'b', '2026-11-29T10:00:00Z')").run();
		await createTask(db, { title: 'Old', due_date: '2026-11-25' }, OLD);
		await createTask(db, { title: 'Essay', due_date: '2026-11-30', estimate_min: 90 }, OLD);
		await createTask(db, { title: 'Call', due_date: '2026-11-30', estimate_min: 15 }, OLD);
		await createEvent(db, { title: 'Dentist', date: '2026-11-30', time: '10:00' }, OLD);
		await createEvent(db, { title: 'Exam', date: '2026-12-02', kind: 'exam' }, OLD);
		await createEvent(db, { title: 'Far', date: '2026-12-10' }, OLD);
		const t = await loadToday(db, TZ, MORNING);
		expect(t.overdue.map((x) => x.title)).toEqual(['Old']);
		expect(t.openToday.map((x) => x.title).sort()).toEqual(['Call', 'Essay']);
		expect(t.plannedMin).toBe(105);
		expect(t.dayHours).toBe(6);
		expect(t.eventsToday.map((e) => e.title)).toEqual(['Dentist']);
		expect(t.comingUp.map((e) => e.title)).toEqual(['Exam']);
	});
	it("shows today's habits morning first, and leaves out ones not asked of today", async () => {
		const db = testDb();
		await createHabit(db, { name: 'Read', schedule: 'daily', time_of_day: 'evening' }, OLD);
		await createHabit(db, { name: 'Wake at 6', schedule: 'daily', time_of_day: 'morning' }, OLD);
		await createHabit(db, { name: 'Gym', schedule: 'days', days: [2] }, OLD);
		expect((await loadToday(db, TZ, MORNING)).habitsToday.map((h) => h.name)).toEqual(['Wake at 6', 'Read']);
	});
	it('asks for the morning three until they are set, then shows them', async () => {
		const db = testDb();
		expect((await loadToday(db, TZ, MORNING)).morning.status).toBe('due');
		await saveMorning(db, '2026-11-30', { priorities: [{ title: 'Essay' }], obstacle: 'phone' }, MORNING);
		const t = await loadToday(db, TZ, MORNING);
		expect(t.morning.status).toBe('done');
		expect(t.morning.day?.priorities.map((p) => p.title)).toEqual(['Essay']);
	});
});
