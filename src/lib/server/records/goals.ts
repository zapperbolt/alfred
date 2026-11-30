import { isIsoDate } from '$lib/time';
import { newId, nowIso, parseJson } from '../db';
import { indexStmt, unindexStmt } from '../search';
import type { Task } from './tasks';
import { cleanText, InvalidInput, patchStmt } from './util';

export type Milestone = { text: string; done: boolean };
export type Goal = {
	id: string;
	title: string;
	details: string;
	horizon: 'short_term' | 'long_term' | null;
	status: 'active' | 'paused' | 'done' | 'dropped';
	target_date: string | null;
	milestones: Milestone[];
	source_capture_id: string | null;
	created_at: string;
};
type Row = Omit<Goal, 'milestones'> & { milestones: string };

const toGoal = (r: Row): Goal => ({ ...r, milestones: parseJson<Milestone[]>(r.milestones, []) });

/** 0–1: the share of milestones done if there are any; otherwise of linked tasks done. */
export function goalProgress(goal: Pick<Goal, 'milestones'>, tasks: Pick<Task, 'status'>[]): number {
	if (goal.milestones.length) return goal.milestones.filter((m) => m.done).length / goal.milestones.length;
	if (tasks.length) return tasks.filter((t) => t.status === 'done').length / tasks.length;
	return 0;
}

export async function listGoals(db: D1Database): Promise<(Goal & { progress: number })[]> {
	const rows = (await db.prepare("SELECT * FROM goals ORDER BY CASE status WHEN 'active' THEN 0 WHEN 'paused' THEN 1 ELSE 2 END, created_at DESC").all<Row>()).results;
	const tasks = (await db.prepare('SELECT goal_id, status FROM tasks WHERE goal_id IS NOT NULL').all<{ goal_id: string; status: Task['status'] }>()).results;
	return rows.map(toGoal).map((g) => ({ ...g, progress: goalProgress(g, tasks.filter((t) => t.goal_id === g.id)) }));
}

export async function getGoal(db: D1Database, id: string) {
	const r = await db.prepare('SELECT * FROM goals WHERE id = ?').bind(id).first<Row>();
	if (!r) return null;
	const goal = toGoal(r);
	const tasks = (await db.prepare('SELECT * FROM tasks WHERE goal_id = ? ORDER BY status, created_at').bind(id).all<Task>()).results;
	const habits = (await db.prepare('SELECT id, name, target_per_week, active FROM habits WHERE goal_id = ?').bind(id).all<{ id: string; name: string; target_per_week: number; active: number }>()).results;
	return { ...goal, tasks, habits, progress: goalProgress(goal, tasks) };
}

type GoalInput = Partial<Pick<Goal, 'title' | 'details' | 'horizon' | 'status' | 'target_date' | 'milestones'>>;

function check(input: GoalInput, requireTitle: boolean): GoalInput {
	const out: GoalInput = { ...input, title: cleanText(input.title, 200, 'title', requireTitle), details: cleanText(input.details, 4000, 'details') };
	if (input.target_date != null && !isIsoDate(input.target_date)) throw new InvalidInput('target date must be a real date');
	if (input.status !== undefined && !['active', 'paused', 'done', 'dropped'].includes(input.status)) throw new InvalidInput('bad status');
	if (input.horizon != null && !['short_term', 'long_term'].includes(input.horizon)) throw new InvalidInput('bad horizon');
	if (input.milestones !== undefined) {
		if (!Array.isArray(input.milestones)) throw new InvalidInput('milestones must be a list');
		out.milestones = input.milestones
			.filter((m) => m && typeof m.text === 'string' && m.text.trim())
			.slice(0, 30)
			.map((m) => ({ text: m.text.trim().slice(0, 200), done: !!m.done }));
	}
	return out;
}

export async function createGoal(db: D1Database, input: GoalInput, now: Date = new Date()): Promise<Goal> {
	const g = check(input, true);
	const id = newId();
	await db.batch([
		db
			.prepare("INSERT INTO goals (id, title, details, horizon, status, target_date, milestones, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
			.bind(id, g.title, g.details ?? '', g.horizon ?? null, g.status ?? 'active', g.target_date ?? null, JSON.stringify(g.milestones ?? []), nowIso(now)),
		...indexStmt(db, 'goal', id, g.title!, g.details ?? '', g.target_date ?? null)
	]);
	return toGoal((await db.prepare('SELECT * FROM goals WHERE id = ?').bind(id).first<Row>())!);
}

export async function updateGoal(db: D1Database, id: string, patch: GoalInput): Promise<Goal | null> {
	const before = await db.prepare('SELECT * FROM goals WHERE id = ?').bind(id).first<Row>();
	if (!before) return null;
	const p = check(patch, false);
	const stmt = patchStmt(db, 'goals', id, p as Record<string, unknown>, ['title', 'details', 'horizon', 'status', 'target_date', 'milestones']);
	if (stmt) await db.batch([stmt, ...indexStmt(db, 'goal', id, p.title ?? before.title, p.details ?? before.details, p.target_date ?? before.target_date)]);
	return toGoal((await db.prepare('SELECT * FROM goals WHERE id = ?').bind(id).first<Row>())!);
}

export async function deleteGoal(db: D1Database, id: string): Promise<void> {
	await db.batch([db.prepare('DELETE FROM goals WHERE id = ?').bind(id), unindexStmt(db, 'goal', id)]);
}
