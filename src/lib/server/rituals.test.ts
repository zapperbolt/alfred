import { describe, expect, it } from 'vitest';
import { EVENING_PROMPTS, MORNING_PROMPTS, promptFor, WEEK_QUESTIONS } from '$lib/prompts';
import { createTask, getTask } from './records/tasks';
import { answerFollowUp, answerOneThing, intentionFor, nextFollowUp, saveIntention, setMood, startFresh, undoStartFresh, weekInWords } from './rituals';
import { testDb } from './testdb';

const NOW = new Date('2026-11-30T01:15:00Z');
const TZ = 'Asia/Singapore';

describe('prompt library', () => {
	it('has at least 30 hand-written prompts for each time of day', () => {
		expect(MORNING_PROMPTS.length).toBeGreaterThanOrEqual(30);
		expect(EVENING_PROMPTS.length).toBeGreaterThanOrEqual(30);
		expect(WEEK_QUESTIONS.length).toBeGreaterThanOrEqual(7);
		for (const p of [...MORNING_PROMPTS, ...EVENING_PROMPTS]) expect(p).toMatch(/\?$/);
	});
	it('the same day always gets the same prompt', () => {
		const p = promptFor('evening', '2026-11-30');
		expect(promptFor('evening', '2026-11-30')).toBe(p);
		expect(EVENING_PROMPTS).toContain(p);
		expect(MORNING_PROMPTS).toContain(promptFor('morning', '2026-11-30'));
	});
});

describe('rituals', () => {
	it('a morning intention is a journal page in the owner words, and "one thing" is answered on it', async () => {
		const db = testDb();
		await saveIntention(db, 'finish the report before lunch', TZ, NOW);
		const i = (await intentionFor(db, '2026-11-30'))!;
		expect(i).toMatchObject({ type: 'intention', body: 'Finish the report before lunch.', date: '2026-11-30' });
		await answerOneThing(db, '2026-11-30', 'partly');
		expect(JSON.parse((await intentionFor(db, '2026-11-30'))!.tags)).toContain('one-thing:partly');
	});
	it('let go leaves the task open and stops holding it', async () => {
		const db = testDb();
		const t = await createTask(db, { title: 'Run 5k' }, NOW);
		await db.prepare('UPDATE tasks SET hold = 1 WHERE id = ?').bind(t.id).run();
		await answerFollowUp(db, t.id, 'let_go', NOW);
		const after = (await getTask(db, t.id))!;
		expect(after).toMatchObject({ status: 'todo', hold: 0, follow_up: 'let_go' });
		await answerFollowUp(db, t.id, 'done', NOW);
		expect((await getTask(db, t.id))!.status).toBe('done');
	});
	it('only held tasks are followed up, and each is asked once', async () => {
		const db = testDb();
		const held = await createTask(db, { title: 'Call Priya', due_date: '2026-11-29' }, NOW);
		await createTask(db, { title: 'Not held', due_date: '2026-11-29' }, NOW);
		await db.prepare('UPDATE tasks SET hold = 1 WHERE id = ?').bind(held.id).run();
		expect((await nextFollowUp(db, '2026-11-30', NOW))?.id).toBe(held.id);
		expect((await getTask(db, held.id))!.follow_up).toBe('asked');
		// Asked once: the same follow-up keeps showing today, never a second one stacked on it.
		expect((await nextFollowUp(db, '2026-11-30', NOW))?.id).toBe(held.id);
	});
	it('mood is 1 to 5', async () => {
		const db = testDb();
		await db.prepare("INSERT INTO journal (id, date, title, body, created_at) VALUES ('j', '2026-11-30', 't', 'b', ?)").bind(NOW.toISOString()).run();
		await setMood(db, 'j', 4);
		await expect(setMood(db, 'j', 7)).rejects.toThrow();
	});
	it('start fresh clears overdue dates, and undo puts them back', async () => {
		const db = testDb();
		const a = await createTask(db, { title: 'old', due_date: '2026-11-20' }, NOW);
		const b = await createTask(db, { title: 'future', due_date: '2026-12-20' }, NOW);
		const undo = await startFresh(db, '2026-11-30');
		expect((await getTask(db, a.id))!.due_date).toBeNull();
		expect((await getTask(db, b.id))!.due_date).toBe('2026-12-20');
		await undoStartFresh(db, undo);
		expect((await getTask(db, a.id))!.due_date).toBe('2026-11-20');
	});
});

describe('your week in your own words', () => {
	it('quotes whole sentences exactly as written, preferring wins and struggles', async () => {
		const db = testDb();
		const add = (id: string, date: string, body: string, type = 'reflection') =>
			db.prepare('INSERT INTO journal (id, date, title, body, type, created_at) VALUES (?, ?, ?, ?, ?, ?)').bind(id, date, 't', body, type, `${date}T10:00:00Z`).run();
		await add('a', '2026-11-24', 'Ok day. Nothing much happened at all today.');
		await add('b', '2026-11-26', 'I finally ran without stopping. Felt like a different person.', 'win');
		await add('c', '2026-11-28', 'Skipped the gym again and I hate how that feels.', 'struggle');
		await add('d', '2026-11-30', 'This week is not part of last week at all.');
		const w = await weekInWords(db, '2026-11-30'); // Monday: looks back at last week
		expect(w.quotes.map((q) => q.journal_id)).toEqual(expect.arrayContaining(['b', 'c']));
		expect(w.quotes.map((q) => q.journal_id)).not.toContain('d');
		for (const q of w.quotes) {
			const body = (await db.prepare('SELECT body FROM journal WHERE id = ?').bind(q.journal_id).first<{ body: string }>())!.body;
			expect(body).toContain(q.text);
		}
		expect(WEEK_QUESTIONS).toContain(w.question);
	});
	it('never quotes Alfred’s own check-in questions as the owner’s words', async () => {
		const db = testDb();
		await db
			.prepare("INSERT INTO journal (id, date, title, body, type, tags, created_at) VALUES ('c', '2026-11-28', 't', ?, 'reflection', '[\"checkin\"]', '2026-11-28T10:00:00Z')")
			.bind('What are you grateful for?\nSlow mornings with my mum.')
			.run();
		const w = await weekInWords(db, '2026-11-30');
		expect(w.quotes.map((q) => q.text)).toEqual(['Slow mornings with my mum.']);
	});
});
