import { describe, expect, it } from 'vitest';
import type { AiRunner } from './ai';
import { createCapture, getCapture, processCapture } from './captures';
import { fileCapture, HoldLimitError, parsePerWeek } from './file';
import { search } from './search';
import { testDb, testKv } from './testdb';

const NOW = new Date('2026-11-30T01:15:00Z');
const TZ = 'Asia/Singapore';

const base = {
	details: '',
	intent: 'commitment',
	due_date: null,
	priority: null,
	project: null,
	horizon: null,
	frequency: null,
	entry_date: null,
	tags: [],
	related_goal_id: null,
	related_habit_id: null,
	duplicate_of_id: null,
	include: true
} as const;
const item = (o: Record<string, unknown>) => ({ ...base, ...o }) as never;

const noAi: AiRunner = { run: async () => ({ response: { summary: 'x', entry_type: 'reflection', items: [], clarifying_question: null } }) };

async function setup(raw = 'call mum, gym done, podcast idea') {
	const db = testDb();
	const at = NOW.toISOString();
	await db.batch([
		db.prepare("INSERT INTO habits (id, name, target_per_week, created_at) VALUES ('h1', 'Gym', 4, ?)").bind(at),
		db.prepare("INSERT INTO goals (id, title, created_at) VALUES ('g1', 'Get fit', ?)").bind(at)
	]);
	const { capture } = await createCapture(db, { client_id: 'c1', raw_input: raw, source: 'text' }, TZ, NOW);
	await db.prepare("UPDATE captures SET status = 'review' WHERE id = ?").bind(capture.id).run();
	return { db, id: capture.id };
}

const count = async (db: D1Database, table: string) => (await db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<{ n: number }>())!.n;

describe('fileCapture', () => {
	it('files a task, a check-in and an idea, each linked to the capture', async () => {
		const { db, id } = await setup();
		const r = await fileCapture(
			db,
			id,
			[
				item({ kind: 'task', title: 'Call mum', due_date: '2026-12-01', related_goal_id: 'g1' }),
				item({ kind: 'habit_checkin', title: 'Gym', related_habit_id: 'h1' }),
				item({ kind: 'idea', title: 'Podcast about walks' })
			],
			TZ,
			NOW
		);
		expect(r.capture.status).toBe('filed');
		expect(r.capture.filed_at).toBeTruthy();
		expect(r.filed.map((f) => f.kind)).toEqual(['task', 'habit_log', 'note']);
		expect(r.capture.filed_refs).toHaveLength(3);
		const t = await db.prepare('SELECT * FROM tasks').first<Record<string, unknown>>();
		expect(t).toMatchObject({ title: 'Call mum', due_date: '2026-12-01', goal_id: 'g1', source_capture_id: id, hold: 0 });
		expect(await db.prepare("SELECT habit_id, date FROM habit_log").first()).toEqual({ habit_id: 'h1', date: '2026-11-30' });
		expect(await db.prepare('SELECT type, title FROM notes').first()).toEqual({ type: 'idea', title: 'Podcast about walks' });
		expect((await search(db, 'podcast')).map((h) => h.kind)).toContain('note');
		expect((await search(db, 'mum')).map((h) => h.kind)).toContain('task');
	});
	it('filing twice writes once', async () => {
		const { db, id } = await setup();
		const items = [item({ kind: 'task', title: 'Call mum' })];
		const a = await fileCapture(db, id, items, TZ, NOW);
		const b = await fileCapture(db, id, items, TZ, NOW);
		expect(b.filed).toEqual(a.filed);
		expect(await count(db, 'tasks')).toBe(1);
	});
	it('nothing ticked: the journal page already holds the words, so nothing else is written', async () => {
		const { db, id } = await setup();
		const r = await fileCapture(db, id, [item({ kind: 'task', title: 'Call mum', include: false })], TZ, NOW);
		expect(r.capture.status).toBe('filed');
		expect(await count(db, 'tasks')).toBe(0);
		expect(await count(db, 'notes')).toBe(0);
		expect(await count(db, 'journal')).toBe(1);
	});
	it('a second check-in for the same day updates the note instead of duplicating', async () => {
		const { db, id } = await setup();
		await db.prepare("INSERT INTO habit_log (id, habit_id, date, note, created_at) VALUES ('l1', 'h1', '2026-11-30', 'old', ?)").bind(NOW.toISOString()).run();
		await fileCapture(db, id, [item({ kind: 'habit_checkin', title: 'Gym', details: 'legs', related_habit_id: 'h1' })], TZ, NOW);
		expect(await count(db, 'habit_log')).toBe(1);
		expect((await db.prepare('SELECT note FROM habit_log').first<{ note: string }>())!.note).toBe('legs');
	});
	it('a new habit gets its weekly target from what was said', async () => {
		const { db, id } = await setup();
		await fileCapture(db, id, [item({ kind: 'habit', title: 'Read', frequency: '3 times a week' })], TZ, NOW);
		expect((await db.prepare("SELECT target_per_week FROM habits WHERE name = 'Read'").first<{ target_per_week: number }>())!.target_per_week).toBe(3);
	});
	it('ids the client sends are checked again', async () => {
		const { db, id } = await setup();
		await fileCapture(db, id, [item({ kind: 'task', title: 'x', related_goal_id: 'nope' }), item({ kind: 'reminder', title: 'y' })], TZ, NOW);
		expect((await db.prepare('SELECT goal_id FROM tasks').first<{ goal_id: string | null }>())!.goal_id).toBeNull();
		expect(await count(db, 'tasks')).toBe(1);
	});
	it('a dropped bad item never shifts another item\'s tick', async () => {
		const { db, id } = await setup();
		await fileCapture(db, id, [item({ kind: 'reminder', title: 'bad' }), item({ kind: 'task', title: 'Unticked', include: false })], TZ, NOW);
		expect(await count(db, 'tasks')).toBe(0);
	});
	it('if the write fails, nothing is written and the capture stays in review', async () => {
		const { db, id } = await setup();
		const failing = { ...db, prepare: db.prepare.bind(db), batch: async () => Promise.reject(new Error('D1 down')) } as unknown as D1Database;
		await expect(fileCapture(failing, id, [item({ kind: 'task', title: 'Call mum' })], TZ, NOW)).rejects.toThrow();
		expect((await getCapture(db, id))!.status).toBe('review');
		expect(await count(db, 'tasks')).toBe(0);
	});
	it('"Hold me to this" is kept, and at most 3 can be open (D15)', async () => {
		const { db, id } = await setup();
		const at = NOW.toISOString();
		for (const n of ['a', 'b', 'c']) await db.prepare("INSERT INTO tasks (id, title, hold, created_at) VALUES (?, ?, 1, ?)").bind(n, n, at).run();
		await expect(fileCapture(db, id, [item({ kind: 'task', title: 'Run', hold: true })], TZ, NOW)).rejects.toBeInstanceOf(HoldLimitError);
		await db.prepare("UPDATE tasks SET follow_up = 'let_go' WHERE id = 'a'").run();
		await fileCapture(db, id, [item({ kind: 'task', title: 'Run', hold: true })], TZ, NOW);
		expect((await db.prepare("SELECT hold FROM tasks WHERE title = 'Run'").first<{ hold: number }>())!.hold).toBe(1);
	});
	it('works end to end after processing', async () => {
		const db = testDb();
		const env = { DB: db, KV: testKv(), AI: noAi };
		const { capture } = await createCapture(db, { client_id: 'c9', raw_input: 'quiet day', source: 'text' }, TZ, NOW);
		expect((await processCapture(env, capture.id, NOW)).status).toBe('filed');
	});
});

describe('parsePerWeek', () => {
	it('reads the cadence as said', () => {
		expect(parsePerWeek('4x per week')).toBe(4);
		expect(parsePerWeek('3 times a week')).toBe(3);
		expect(parsePerWeek('every day')).toBe(7);
		expect(parsePerWeek('daily')).toBe(7);
		expect(parsePerWeek('weekdays')).toBe(5);
		expect(parsePerWeek('weekly')).toBe(1);
		expect(parsePerWeek('twice a week')).toBe(2);
		expect(parsePerWeek(null)).toBe(7);
		expect(parsePerWeek('12 times a week')).toBe(7);
		expect(parsePerWeek('three times a week')).toBe(3);
		expect(parsePerWeek('like three times a week')).toBe(3);
		expect(parsePerWeek('five days a week')).toBe(5);
		expect(parsePerWeek('4 days per week')).toBe(4);
	});
});
