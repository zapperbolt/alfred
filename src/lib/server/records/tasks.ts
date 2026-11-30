import { isIsoDate } from '$lib/time';
import { newId, nowIso } from '../db';
import { indexStmt, unindexStmt } from '../search';
import { cleanText, InvalidInput, patchStmt } from './util';

export type Task = {
	id: string;
	title: string;
	details: string;
	priority: 'high' | 'medium' | 'low' | null;
	due_date: string | null;
	status: 'todo' | 'doing' | 'done';
	project: string | null;
	goal_id: string | null;
	tags: string;
	hold: number;
	follow_up: 'asked' | 'done' | 'still_on' | 'let_go' | null;
	follow_up_at: string | null;
	source_capture_id: string | null;
	created_at: string;
	completed_at: string | null;
	sort: number;
};

export type TaskFilter = 'today' | 'upcoming' | 'anytime' | 'done';

const ORDER = "ORDER BY CASE priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 WHEN 'low' THEN 2 ELSE 3 END, due_date IS NULL, due_date, created_at";

export async function listTasks(db: D1Database, filter: TaskFilter, today: string): Promise<Task[]> {
	const sql = {
		today: `SELECT * FROM tasks WHERE status != 'done' AND (due_date <= ? OR status = 'doing') ${ORDER}`,
		upcoming: `SELECT * FROM tasks WHERE status != 'done' AND status != 'doing' AND due_date > ? ${ORDER}`,
		anytime: `SELECT * FROM tasks WHERE status = 'todo' AND due_date IS NULL AND ? IS NOT NULL ${ORDER}`,
		done: `SELECT * FROM tasks WHERE status = 'done' AND ? IS NOT NULL ORDER BY completed_at DESC LIMIT 100`
	}[filter];
	return (await db.prepare(sql).bind(today).all<Task>()).results;
}

export async function getTask(db: D1Database, id: string): Promise<Task | null> {
	return db.prepare('SELECT * FROM tasks WHERE id = ?').bind(id).first<Task>();
}

type TaskInput = Partial<Pick<Task, 'title' | 'details' | 'priority' | 'due_date' | 'status' | 'project' | 'goal_id' | 'hold' | 'sort'>> & { tags?: string[] };

function check(input: TaskInput, requireTitle: boolean): TaskInput {
	const out: TaskInput = { ...input };
	out.title = cleanText(input.title, 200, 'title', requireTitle);
	out.details = cleanText(input.details, 4000, 'details');
	if (input.due_date !== undefined && input.due_date !== null && !isIsoDate(input.due_date)) throw new InvalidInput('due date must be a real date');
	if (input.priority !== undefined && input.priority !== null && !['high', 'medium', 'low'].includes(input.priority)) throw new InvalidInput('bad priority');
	if (input.status !== undefined && !['todo', 'doing', 'done'].includes(input.status)) throw new InvalidInput('bad status');
	return out;
}

/** A task added by hand, without the AI. */
export async function createTask(db: D1Database, input: TaskInput, now: Date = new Date()): Promise<Task> {
	const t = check(input, true);
	const id = newId();
	const status = t.status ?? 'todo';
	await db.batch([
		db
			.prepare('INSERT INTO tasks (id, title, details, priority, due_date, status, project, goal_id, tags, created_at, completed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
			.bind(id, t.title, t.details ?? '', t.priority ?? null, t.due_date ?? null, status, t.project ?? null, t.goal_id ?? null, JSON.stringify(t.tags ?? []), nowIso(now), status === 'done' ? nowIso(now) : null),
		...indexStmt(db, 'task', id, t.title!, t.details ?? '', t.due_date ?? null)
	]);
	return (await getTask(db, id))!;
}

const EDITABLE = ['title', 'details', 'priority', 'due_date', 'status', 'project', 'goal_id', 'tags', 'sort', 'completed_at', 'hold'] as const;

export async function updateTask(db: D1Database, id: string, patch: TaskInput, now: Date = new Date()): Promise<Task | null> {
	const before = await getTask(db, id);
	if (!before) return null;
	const p: Record<string, unknown> = { ...check(patch, false) };
	if (patch.status === 'done' && before.status !== 'done') p.completed_at = nowIso(now);
	if (patch.status && patch.status !== 'done') p.completed_at = null;
	const stmt = patchStmt(db, 'tasks', id, p, EDITABLE);
	if (stmt) {
		const title = (p.title as string | undefined) ?? before.title;
		const details = (p.details as string | undefined) ?? before.details;
		await db.batch([stmt, ...indexStmt(db, 'task', id, title, details, (p.due_date as string | null | undefined) ?? before.due_date)]);
	}
	return getTask(db, id);
}

export async function deleteTask(db: D1Database, id: string): Promise<void> {
	await db.batch([db.prepare('DELETE FROM tasks WHERE id = ?').bind(id), unindexStmt(db, 'task', id)]);
}
