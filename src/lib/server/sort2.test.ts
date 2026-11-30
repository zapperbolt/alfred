import { describe, expect, it } from 'vitest';
import { createCapture } from './captures';
import { AI_KINDS, SYSTEM_PROMPT, validateProposal, type ExtractContext } from './extract';
import { fileCapture } from './file';
import { testDb } from './testdb';

const NOW = new Date('2026-11-30T01:15:00Z');
const TZ = 'Asia/Singapore';
const ctx: ExtractContext = {
	now: 'Monday 2026-11-30 09:15',
	today: '2026-11-30',
	timezone: TZ,
	tasks: [],
	goals: [],
	habits: [{ id: 'h1', name: 'Sleep' }]
};
const item = (o: Record<string, unknown> = {}) => ({
	kind: 'task',
	title: 'x',
	details: '',
	intent: 'commitment',
	due_date: null,
	time: null,
	person: null,
	amount: null,
	unit: null,
	priority: null,
	project: null,
	horizon: null,
	frequency: null,
	entry_date: null,
	tags: [],
	related_goal_id: null,
	related_habit_id: null,
	duplicate_of_id: null,
	...o
});
const one = (o: Record<string, unknown>) => validateProposal({ summary: 's', entry_type: 'reflection', items: [item(o)], clarifying_question: null }, ctx)!.items[0];

describe('sorting: what is a commitment', () => {
	it('knows events and things about people', () => {
		expect(AI_KINDS).toContain('event');
		expect(AI_KINDS).toContain('person_note');
		expect(SYSTEM_PROMPT).toMatch(/passing thought/i);
		expect(SYSTEM_PROMPT).toMatch(/every day/i);
	});
	it('a passing thought is never a task', () => {
		expect(one({ kind: 'task', title: 'Maybe learn guitar', intent: 'passing_thought' }).kind).toBe('idea');
	});
	it('something done on a cadence is a habit, not a task', () => {
		expect(one({ kind: 'task', title: 'Wake up at 6am', frequency: 'every day' }).kind).toBe('habit');
	});
	it('an event needs a date, and a time must be HH:MM', () => {
		expect(one({ kind: 'event', title: 'Dinner', due_date: null }).kind).toBe('note');
		expect(one({ kind: 'event', title: 'Dinner', due_date: '2026-12-04', time: '7pm' })).toMatchObject({ kind: 'event', time: null });
		expect(one({ kind: 'event', title: 'Dinner', due_date: '2026-12-04', time: '19:00', person: 'Priya' })).toMatchObject({ time: '19:00', person: 'Priya' });
	});
	it('a fact about someone needs their name', () => {
		expect(one({ kind: 'person_note', title: 'Loves matcha', person: null }).kind).toBe('note');
		expect(one({ kind: 'person_note', title: 'Loves matcha', person: 'Sam' })).toMatchObject({ kind: 'person_note', person: 'Sam' });
	});
	it('keeps a number only when it is one', () => {
		expect(one({ kind: 'habit_checkin', related_habit_id: 'h1', amount: 7.5, unit: 'hours' })).toMatchObject({ amount: 7.5, unit: 'hours' });
		expect(one({ kind: 'goal', title: 'Save', amount: 'lots' }).amount).toBeNull();
	});
});

async function captured(raw: string) {
	const db = testDb();
	await db.prepare("INSERT INTO habits (id, name, target_per_week, created_at) VALUES ('h1', 'Sleep', 7, ?)").bind(NOW.toISOString()).run();
	const { capture } = await createCapture(db, { client_id: 'c1', raw_input: raw, source: 'text' }, TZ, NOW);
	await db.prepare("UPDATE captures SET status = 'review' WHERE id = ?").bind(capture.id).run();
	return { db, id: capture.id };
}

describe('filing the new kinds', () => {
	it('files an event linked to a new person, and a fact about them, once', async () => {
		const { db, id } = await captured('x');
		await fileCapture(
			db,
			id,
			[
				item({ kind: 'event', title: "Priya's presentation", due_date: '2026-12-03', time: '14:00', person: 'Priya', include: true }),
				item({ kind: 'person_note', title: 'Nervous about her presentation', person: 'priya', include: true })
			] as never,
			TZ,
			NOW
		);
		const people = (await db.prepare('SELECT * FROM people').all<{ id: string; name: string; notes: string }>()).results;
		expect(people).toHaveLength(1);
		expect(people[0].notes).toBe('30 Nov: Nervous about her presentation');
		const ev = await db.prepare('SELECT * FROM events').first<{ date: string; time: string; person_id: string; source_capture_id: string }>();
		expect(ev).toMatchObject({ date: '2026-12-03', time: '14:00', person_id: people[0].id, source_capture_id: id });
	});
	it('a new habit gets its schedule and time of day from what was said', async () => {
		const { db, id } = await captured('x');
		await fileCapture(db, id, [item({ kind: 'habit', title: 'Wake at 6', frequency: 'every morning', include: true })] as never, TZ, NOW);
		expect(await db.prepare('SELECT schedule, target_per_week, time_of_day FROM habits WHERE name = ?').bind('Wake at 6').first()).toEqual({
			schedule: 'daily',
			target_per_week: 7,
			time_of_day: 'morning'
		});
	});
	it('a check-in with a number logs the number; a measurable goal gets its target', async () => {
		const { db, id } = await captured('x');
		await fileCapture(
			db,
			id,
			[
				item({ kind: 'habit_checkin', title: 'Sleep', related_habit_id: 'h1', amount: 7.5, unit: 'hours', include: true }),
				item({ kind: 'goal', title: 'Save for a car', amount: 2000, unit: '$', include: true })
			] as never,
			TZ,
			NOW
		);
		expect(await db.prepare('SELECT value FROM habit_log').first()).toEqual({ value: 7.5 });
		expect(await db.prepare('SELECT target_value, unit, start_value FROM goals').first()).toEqual({ target_value: 2000, unit: '$', start_value: null });
	});
});

describe('short answers', () => {
	it('accepts an item that leaves out every field that does not apply', () => {
		const p = validateProposal({ summary: 's', entry_type: 'reflection', items: [{ kind: 'task', title: 'Submit lab report', intent: 'commitment', due_date: '2026-12-04' }] }, ctx)!;
		expect(p.items[0]).toMatchObject({ kind: 'task', title: 'Submit lab report', due_date: '2026-12-04', time: null, person: null, amount: null, tags: [], details: '', include: true });
	});
});
