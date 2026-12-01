import { describe, expect, it } from 'vitest';
import { nowNext, shiftPlan } from '$lib/blocks';
import { testDb } from '../testdb';
import { createBlock, deleteBlock, listBlocks, restoreBlocks, shiftBlocks, tickBlock, updateBlock } from './blocks';
import { createHabit } from './habits';
import { createTask, getTask } from './tasks';

const DAY = '2026-12-02';
const NOW = new Date('2026-12-01T00:00:00Z');
const b = (id: string, start: number, end: number, done = false) => ({ id, start_min: start, end_min: end, done });

describe('the smart mover, as pure code (coach senate D19)', () => {
	it('pushes the chosen block and everything after it that is not done', () => {
		const plan = shiftPlan([b('a', 360, 420), b('b', 540, 600, true), b('c', 600, 660), b('d', 300, 330)], 'a', 30);
		expect(plan).toEqual([
			{ id: 'a', start_min: 390, end_min: 450 },
			{ id: 'c', start_min: 630, end_min: 690 }
		]);
	});
	it('never pushes past midnight: a block keeps its length and stops at the end of the day', () => {
		expect(shiftPlan([b('a', 1350, 1410), b('z', 1320, 1380)], 'z', 60)).toEqual([
			{ id: 'z', start_min: 1380, end_min: 1440 },
			{ id: 'a', start_min: 1380, end_min: 1440 }
		]);
	});
	it('now and next', () => {
		const blocks = [b('a', 360, 420), b('b', 540, 600), b('c', 600, 660)];
		expect(nowNext(blocks, 370)).toMatchObject({ now: { id: 'a' }, next: { id: 'b' } });
		expect(nowNext(blocks, 450)).toMatchObject({ now: null, next: { id: 'b' } });
		expect(nowNext(blocks, 700)).toEqual({ now: null, next: null });
	});
});

describe('blocks', () => {
	it('are added, changed, listed in order and deleted', async () => {
		const db = testDb();
		const gym = await createBlock(db, { date: DAY, start_min: 360, end_min: 420, title: 'Gym', category: 'health' }, NOW);
		await createBlock(db, { date: DAY, start_min: 300, end_min: 330, title: 'Wake up', category: 'rest' }, NOW);
		expect((await listBlocks(db, DAY)).map((x) => x.title)).toEqual(['Wake up', 'Gym']);
		await updateBlock(db, gym.id, { start_min: 390, end_min: 450 });
		expect((await listBlocks(db, DAY))[1]).toMatchObject({ start_min: 390, end_min: 450 });
		await deleteBlock(db, gym.id);
		expect(await listBlocks(db, DAY)).toHaveLength(1);
	});
	it('refuses a block that ends before it starts, or runs past midnight', async () => {
		const db = testDb();
		await expect(createBlock(db, { date: DAY, start_min: 400, end_min: 380, title: 'x' }, NOW)).rejects.toThrow();
		await expect(createBlock(db, { date: DAY, start_min: 1400, end_min: 1500, title: 'x' }, NOW)).rejects.toThrow();
		await expect(createBlock(db, { date: 'tomorrow', start_min: 1, end_min: 2, title: 'x' }, NOW)).rejects.toThrow();
	});
	it('an unlinked block ticks itself', async () => {
		const db = testDb();
		const x = await createBlock(db, { date: DAY, start_min: 600, end_min: 660, title: 'Read' }, NOW);
		await tickBlock(db, x.id);
		expect((await listBlocks(db, DAY))[0].done).toBe(true);
		await tickBlock(db, x.id);
		expect((await listBlocks(db, DAY))[0].done).toBe(false);
	});
	it('one tick source: a block linked to a habit ticks the habit, and shows it as done (D18)', async () => {
		const db = testDb();
		const h = await createHabit(db, { name: 'Gym', schedule: 'daily' }, NOW);
		const x = await createBlock(db, { date: DAY, start_min: 360, end_min: 420, title: 'Gym', habit_id: h.id }, NOW);
		await tickBlock(db, x.id);
		const log = await db.prepare('SELECT date FROM habit_log WHERE habit_id = ?').bind(h.id).first<{ date: string }>();
		expect(log!.date).toBe(DAY);
		expect((await listBlocks(db, DAY))[0].done).toBe(true);
	});
	it('a block linked to a task finishes the task, and never moves its due date', async () => {
		const db = testDb();
		const t = await createTask(db, { title: 'Essay', due_date: DAY }, NOW);
		const x = await createBlock(db, { date: DAY, start_min: 600, end_min: 720, title: 'Essay', task_id: t.id }, NOW);
		await shiftBlocks(db, DAY, x.id, 60);
		expect((await getTask(db, t.id))!.due_date).toBe(DAY);
		expect((await getTask(db, t.id))!.postponed).toBe(0);
		await tickBlock(db, x.id);
		expect((await getTask(db, t.id))!.status).toBe('done');
	});
	it('I: a block on a repeating task makes the next copy, like any tick (D18)', async () => {
		const db = testDb();
		const t = await createTask(db, { title: 'Run', due_date: DAY, repeat: 'daily' }, NOW);
		const x = await createBlock(db, { date: DAY, start_min: 420, end_min: 480, title: 'Run', task_id: t.id }, NOW);
		await tickBlock(db, x.id, NOW);
		const r = await db.prepare("SELECT COUNT(*) AS n FROM tasks WHERE title = 'Run' AND status != 'done'").first<{ n: number }>();
		expect(r!.n).toBe(1);
	});
	it('J, K: no "behind" and no denominator for the day (R10, D21)', async () => {
		const { readFileSync } = await import('node:fs');
		expect(readFileSync(new URL('../../../routes/calendar/DayHours.svelte', import.meta.url), 'utf8')).not.toMatch(/behind/i);
		expect(readFileSync(new URL('../../../routes/+page.svelte', import.meta.url), 'utf8')).not.toMatch(/blocksDone\} of/);
	});
	it('the mover writes once and can be undone', async () => {
		const db = testDb();
		const a = await createBlock(db, { date: DAY, start_min: 360, end_min: 420, title: 'Gym' }, NOW);
		await createBlock(db, { date: DAY, start_min: 480, end_min: 540, title: 'Study' }, NOW);
		const undo = await shiftBlocks(db, DAY, a.id, 30);
		expect((await listBlocks(db, DAY)).map((x) => x.start_min)).toEqual([390, 510]);
		await restoreBlocks(db, undo);
		expect((await listBlocks(db, DAY)).map((x) => x.start_min)).toEqual([360, 480]);
	});
	it('blocks never reach the push reminders, nudges or timeline (D16)', async () => {
		const { readFileSync } = await import('node:fs');
		for (const f of ['reminders.ts', 'nudges.ts', 'timeline.ts']) expect(readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')).not.toMatch(/\bblocks\b/);
	});
});
