import { describe, expect, it } from 'vitest';
import { saveCheckin } from './checkin';
import { saveMorning } from './morning';
import { dayTimeline, loadMorning } from './overview';
import { createBlock } from './records/blocks';
import { createEvent } from './records/events';
import { createHabit } from './records/habits';
import { createTask } from './records/tasks';
import { testDb } from './testdb';

const TZ = 'Asia/Singapore';
const at = (sgt: string) => new Date(new Date(`${sgt}+08:00`).toISOString());
const NOW = at('2026-12-01T07:30:00');

async function seed(db: D1Database, lastCapture = '2026-11-30T12:00:00Z') {
	await db.prepare('INSERT OR IGNORE INTO settings (id, last_capture_at) VALUES (1, ?)').bind(lastCapture).run();
}

describe('dayTimeline', () => {
	it('puts all-day events first, then events and blocks together by time', () => {
		const t = dayTimeline(
			[
				{ id: 'e1', title: 'Dentist', time: '10:00' },
				{ id: 'e2', title: "Mum's birthday", time: null }
			],
			[
				{ id: 'b1', title: 'Gym', start_min: 7 * 60, end_min: 8 * 60, category: 'health', done: true },
				{ id: 'b2', title: 'Deep work', start_min: 10 * 60 + 30, end_min: 12 * 60, category: 'work', done: false }
			]
		);
		expect(t.map((x) => x.title)).toEqual(["Mum's birthday", 'Gym', 'Dentist', 'Deep work']);
		expect(t[0]).toMatchObject({ kind: 'event', start_min: null });
		expect(t[2]).toMatchObject({ kind: 'event', start_min: 600 });
		expect(t[1]).toMatchObject({ kind: 'block', start_min: 420, end_min: 480, done: true });
	});
});

describe('loadMorning', () => {
	it("brings last night's words, today's plan, habits and the week's commitments onto one page", async () => {
		const db = testDb();
		await seed(db);
		await saveCheckin(db, { date: '2026-11-30', answers: { differently: 'Phone stays in the kitchen after ten' } }, TZ, at('2026-11-30T22:00:00'));
		await createEvent(db, { title: 'Dentist', date: '2026-12-01', time: '10:00' }, NOW);
		await createBlock(db, { date: '2026-12-01', start_min: 420, end_min: 480, title: 'Gym', category: 'health' }, NOW);
		await createHabit(db, { name: 'Read 10 pages' }, NOW);
		await createTask(db, { title: 'Email Sam', due_date: '2026-12-01' }, NOW);
		await createTask(db, { title: 'Old thing', due_date: '2026-11-25' }, NOW);
		const held = await createTask(db, { title: 'Gym three times' }, NOW);
		await db.prepare("UPDATE tasks SET hold = 1, week_of = '2026-11-30', if_then = 'If it rains, then the pool' WHERE id = ?").bind(held.id).run();

		const m = await loadMorning(db, TZ, NOW);
		expect(m.today).toBe('2026-12-01');
		expect(m.lastNight).toBe('Phone stays in the kitchen after ten');
		expect(m.timeline.map((x) => x.title)).toEqual(['Gym', 'Dentist']);
		expect(m.habits.map((h) => h.name)).toEqual(['Read 10 pages']);
		expect(m.tasks.map((t) => t.title)).toEqual(['Email Sam']);
		expect(m.fromBefore).toBe(1);
		expect(m.held).toEqual([{ id: held.id, title: 'Gym three times', if_then: 'If it rains, then the pool' }]);
		expect(m.three.status).toBe('due');
		expect(m.candidates.map((c) => c.title).sort()).toEqual(['Email Sam', 'Old thing']);
	});

	it('shows your three once picked', async () => {
		const db = testDb();
		await seed(db);
		await saveMorning(db, '2026-12-01', { priorities: [{ title: 'Finish the essay' }], obstacle: 'Afternoon slump', energy: 3 }, NOW);
		const m = await loadMorning(db, TZ, NOW);
		expect(m.three.status).toBe('done');
		expect(m.three.day?.priorities.map((p) => p.title)).toEqual(['Finish the essay']);
		expect(m.three.day?.obstacle).toBe('Afternoon slump');
	});

	it('after a few days away, no count of what was left behind', async () => {
		const db = testDb();
		await seed(db, '2026-11-24T12:00:00Z');
		await createTask(db, { title: 'Old thing', due_date: '2026-11-25' }, NOW);
		const m = await loadMorning(db, TZ, NOW);
		expect(m.fromBefore).toBe(0);
		expect(m.welcomeBack).toBe(true);
	});

	it('an empty morning is just empty: nothing invented', async () => {
		const db = testDb();
		await seed(db);
		const m = await loadMorning(db, TZ, NOW);
		expect(m).toMatchObject({ lastNight: null, question: null, timeline: [], habits: [], tasks: [], held: [], fromBefore: 0 });
	});
});
