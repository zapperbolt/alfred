// The day schedule's blocks (coach senate D16–D19). A block linked to a habit
// or a task is ticked through that record, so nothing is ever ticked twice;
// moving a block never touches a task's due date.
import { CATEGORIES, shiftPlan } from '$lib/blocks';
import { isIsoDate } from '$lib/time';
import { newId, nowIso } from '../db';
import { toggleHabitLog } from './habits';
import { getTask, updateTask } from './tasks';
import { InvalidInput, assertLinked, cleanText } from './util';

export type Block = {
	id: string;
	date: string;
	start_min: number;
	end_min: number;
	title: string;
	category: string;
	habit_id: string | null;
	task_id: string | null;
	source: 'owner' | 'suggested';
	done: boolean;
};

export type BlockInput = Partial<Pick<Block, 'date' | 'start_min' | 'end_min' | 'title' | 'category' | 'habit_id' | 'task_id'>>;

const minute = (v: unknown, field: string, max: number) => {
	if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > max) throw new InvalidInput(`bad ${field}`);
	return v;
};

async function check(db: D1Database, input: BlockInput, before?: Block) {
	const out: Record<string, unknown> = {};
	if (input.date !== undefined) {
		if (!isIsoDate(input.date)) throw new InvalidInput('bad date');
		out.date = input.date;
	}
	if (input.start_min !== undefined) out.start_min = minute(input.start_min, 'start', 1439);
	if (input.end_min !== undefined) out.end_min = minute(input.end_min, 'end', 1440);
	const start = (out.start_min as number | undefined) ?? before?.start_min;
	const end = (out.end_min as number | undefined) ?? before?.end_min;
	if (start === undefined || end === undefined || end <= start) throw new InvalidInput('A block ends after it starts.');
	if (input.title !== undefined) out.title = cleanText(input.title, 120, 'title', true);
	if (input.category !== undefined) {
		if (!CATEGORIES.some((c) => c.id === input.category)) throw new InvalidInput('bad category');
		out.category = input.category;
	}
	if (input.habit_id !== undefined) {
		await assertLinked(db, 'habits', input.habit_id);
		out.habit_id = input.habit_id;
	}
	if (input.task_id !== undefined) {
		if (input.task_id !== null && (typeof input.task_id !== 'string' || !(await db.prepare('SELECT 1 FROM tasks WHERE id = ?').bind(input.task_id).first()))) throw new InvalidInput('no such task');
		out.task_id = input.task_id;
	}
	return out;
}

const SELECT = `SELECT b.id, b.date, b.start_min, b.end_min, b.title, b.category, b.habit_id, b.task_id, b.source,
	CASE
		WHEN b.habit_id IS NOT NULL THEN EXISTS (SELECT 1 FROM habit_log l WHERE l.habit_id = b.habit_id AND l.date = b.date)
		WHEN b.task_id IS NOT NULL THEN EXISTS (SELECT 1 FROM tasks t WHERE t.id = b.task_id AND t.status = 'done')
		ELSE b.done_at IS NOT NULL
	END AS done
	FROM blocks b`;
type Row = Omit<Block, 'done'> & { done: number };
const toBlock = (r: Row): Block => ({ ...r, done: !!r.done });

export async function listBlocks(db: D1Database, date: string): Promise<Block[]> {
	return (await db.prepare(`${SELECT} WHERE b.date = ? ORDER BY b.start_min, b.created_at`).bind(date).all<Row>()).results.map(toBlock);
}

export async function getBlock(db: D1Database, id: string): Promise<Block | null> {
	const r = await db.prepare(`${SELECT} WHERE b.id = ?`).bind(id).first<Row>();
	return r ? toBlock(r) : null;
}

export async function createBlock(db: D1Database, input: BlockInput, now: Date = new Date()): Promise<Block> {
	if (input.date === undefined || input.start_min === undefined || input.end_min === undefined || input.title === undefined) throw new InvalidInput('A block needs a day, a time and a name.');
	const b = await check(db, input);
	const id = newId();
	await db
		.prepare('INSERT INTO blocks (id, date, start_min, end_min, title, category, habit_id, task_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
		.bind(id, b.date, b.start_min, b.end_min, b.title, b.category ?? 'other', b.habit_id ?? null, b.task_id ?? null, nowIso(now))
		.run();
	return (await getBlock(db, id))!;
}

export async function updateBlock(db: D1Database, id: string, patch: BlockInput): Promise<Block | null> {
	const before = await getBlock(db, id);
	if (!before) return null;
	const p = await check(db, patch, before);
	const keys = Object.keys(p);
	if (keys.length)
		await db
			.prepare(`UPDATE blocks SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`)
			.bind(...keys.map((k) => p[k] ?? null), id)
			.run();
	return getBlock(db, id);
}

export async function deleteBlock(db: D1Database, id: string): Promise<void> {
	await db.prepare('DELETE FROM blocks WHERE id = ?').bind(id).run();
}

/** One tick source (D18): a linked block ticks its habit or task; an unlinked one ticks itself. */
export async function tickBlock(db: D1Database, id: string, now: Date = new Date()): Promise<Block | null> {
	const b = await getBlock(db, id);
	if (!b) return null;
	if (b.habit_id) await toggleHabitLog(db, b.habit_id, b.date);
	else if (b.task_id) {
		// The task's own write, so a repeating task makes its next copy (delta pass).
		const t = await getTask(db, b.task_id);
		if (t) await updateTask(db, t.id, { status: t.status === 'done' ? 'todo' : 'done' }, now);
	}
	else await db.prepare('UPDATE blocks SET done_at = CASE WHEN done_at IS NULL THEN ? ELSE NULL END WHERE id = ?').bind(nowIso(now), id).run();
	return getBlock(db, id);
}

export type BlockUndo = { id: string; start_min: number; end_min: number }[];

/** "Push the rest" (D19): one atomic write; returns the old times for Undo. */
export async function shiftBlocks(db: D1Database, date: string, fromId: string, minutes: number): Promise<BlockUndo> {
	if (![15, 30, 60].includes(minutes)) throw new InvalidInput('bad shift');
	const blocks = await listBlocks(db, date);
	const moves = shiftPlan(blocks, fromId, minutes);
	const undo = moves.map((m) => {
		const b = blocks.find((x) => x.id === m.id)!;
		return { id: b.id, start_min: b.start_min, end_min: b.end_min };
	});
	if (moves.length) await db.batch(moves.map((m) => db.prepare('UPDATE blocks SET start_min = ?, end_min = ? WHERE id = ?').bind(m.start_min, m.end_min, m.id)));
	return undo;
}

export async function restoreBlocks(db: D1Database, undo: BlockUndo): Promise<void> {
	const ok = undo.filter((u) => typeof u.id === 'string' && Number.isInteger(u.start_min) && Number.isInteger(u.end_min) && u.start_min >= 0 && u.end_min <= 1440 && u.end_min > u.start_min);
	if (ok.length) await db.batch(ok.map((u) => db.prepare('UPDATE blocks SET start_min = ?, end_min = ? WHERE id = ?').bind(u.start_min, u.end_min, u.id)));
}
