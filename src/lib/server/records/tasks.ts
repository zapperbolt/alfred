// Tasks: one-off or repeating, with an optional checklist and time estimate.
// Pushing a due date later is counted, so Alfred can ask "still want this?".
import { addDays, isIsoDate, todayIn } from '$lib/time';
import { getSettings, newId, nowIso, parseJson } from '../db';
import { indexStmt, unindexStmt } from '../search';
import { assertLinked, cleanTags, cleanText, emptyToNull, InvalidInput, patchStmt } from './util';

export type Repeat = 'daily' | 'weekdays' | 'weekly' | 'monthly';
export type Subtask = { text: string; done: boolean };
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
	repeat: Repeat | null;
	subtasks: Subtask[];
	estimate_min: number | null;
	postponed: number;
	/** Weekly commitments (coach senate D14): the plan, in the owner's words, and the week it belongs to. */
	if_then?: string | null;
	week_of?: string | null;
};
type Row = Omit<Task, 'subtasks'> & { subtasks: string };
const toTask = (r: Row): Task => ({ ...r, subtasks: parseJson<Subtask[]>(r.subtasks, []) });

export type TaskFilter = 'today' | 'upcoming' | 'anytime' | 'done';

const ORDER = "ORDER BY CASE priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 WHEN 'low' THEN 2 ELSE 3 END, due_date IS NULL, due_date, created_at";
const REPEATS = ['daily', 'weekdays', 'weekly', 'monthly'];

export async function listTasks(db: D1Database, filter: TaskFilter, today: string): Promise<Task[]> {
	const sql = {
		today: `SELECT * FROM tasks WHERE status != 'done' AND (due_date <= ? OR status = 'doing') ${ORDER}`,
		upcoming: `SELECT * FROM tasks WHERE status != 'done' AND status != 'doing' AND due_date > ? ${ORDER}`,
		anytime: `SELECT * FROM tasks WHERE status = 'todo' AND due_date IS NULL AND ? IS NOT NULL ${ORDER}`,
		done: `SELECT * FROM tasks WHERE status = 'done' AND ? IS NOT NULL ORDER BY completed_at DESC LIMIT 100`
	}[filter];
	return (await db.prepare(sql).bind(today).all<Row>()).results.map(toTask);
}

/** Open tasks whose day has passed, oldest first. */
export async function listOverdue(db: D1Database, today: string): Promise<Task[]> {
	return (await db.prepare("SELECT * FROM tasks WHERE status != 'done' AND due_date < ? ORDER BY due_date, created_at").bind(today).all<Row>()).results.map(toTask);
}

export async function getTask(db: D1Database, id: string): Promise<Task | null> {
	const r = await db.prepare('SELECT * FROM tasks WHERE id = ?').bind(id).first<Row>();
	return r ? toTask(r) : null;
}

function step(date: string, repeat: Repeat): string {
	if (repeat === 'daily') return addDays(date, 1);
	if (repeat === 'weekly') return addDays(date, 7);
	if (repeat === 'weekdays') {
		let d = addDays(date, 1);
		while ([0, 6].includes(new Date(`${d}T12:00:00Z`).getUTCDay())) d = addDays(d, 1);
		return d;
	}
	const [y, m, day] = date.split('-').map(Number);
	const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
	return new Date(Date.UTC(y, m, Math.min(day, last), 12)).toISOString().slice(0, 10);
}

/** The next due date after finishing a repeating task: never today or earlier. */
export function nextDue(due: string | null, repeat: Repeat, today: string): string {
	let d = step(due ?? today, repeat);
	while (d <= today) d = step(d, repeat);
	return d;
}

type TaskInput = Partial<Pick<Task, 'title' | 'details' | 'priority' | 'due_date' | 'status' | 'project' | 'goal_id' | 'hold' | 'sort' | 'repeat' | 'subtasks' | 'estimate_min'>> & {
	tags?: string[];
};

async function check(db: D1Database, input: TaskInput, requireTitle: boolean): Promise<TaskInput> {
	input = { ...input, due_date: emptyToNull(input.due_date as string) };
	const out: TaskInput = { ...input };
	out.title = cleanText(input.title, 200, 'title', requireTitle);
	out.details = cleanText(input.details, 4000, 'details');
	if (input.project !== undefined && input.project !== null) out.project = cleanText(input.project, 80, 'project') || null;
	if (input.tags !== undefined) out.tags = cleanTags(input.tags);
	if (input.hold !== undefined) out.hold = input.hold ? 1 : 0;
	if (input.sort !== undefined && !Number.isInteger(input.sort)) throw new InvalidInput('sort must be a whole number');
	await assertLinked(db, 'goals', input.goal_id);
	if (input.due_date !== undefined && input.due_date !== null && !isIsoDate(input.due_date)) throw new InvalidInput('due date must be a real date');
	if (input.priority !== undefined && input.priority !== null && !['high', 'medium', 'low'].includes(input.priority)) throw new InvalidInput('bad priority');
	if (input.status !== undefined && !['todo', 'doing', 'done'].includes(input.status)) throw new InvalidInput('bad status');
	if (input.repeat !== undefined && input.repeat !== null && !REPEATS.includes(input.repeat)) throw new InvalidInput('bad repeat');
	const est = input.estimate_min;
	if (est !== undefined && est !== null && !(Number.isInteger(est) && est > 0 && est <= 24 * 60)) throw new InvalidInput('estimate must be minutes');
	if (input.subtasks !== undefined) {
		if (!Array.isArray(input.subtasks)) throw new InvalidInput('subtasks must be a list');
		out.subtasks = input.subtasks
			.filter((s) => s && typeof s.text === 'string' && s.text.trim())
			.slice(0, 30)
			.map((s) => ({ text: s.text.trim().slice(0, 200), done: !!s.done }));
	}
	return out;
}

/** A task added by hand, without the AI. */
export async function createTask(db: D1Database, input: TaskInput, now: Date = new Date()): Promise<Task> {
	const t = await check(db, input, true);
	const id = newId();
	const status = t.status ?? 'todo';
	await db.batch([
		db
			.prepare(
				'INSERT INTO tasks (id, title, details, priority, due_date, status, project, goal_id, tags, repeat, subtasks, estimate_min, created_at, completed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
			)
			.bind(
				id,
				t.title,
				t.details ?? '',
				t.priority ?? null,
				t.due_date ?? null,
				status,
				t.project ?? null,
				t.goal_id ?? null,
				JSON.stringify(t.tags ?? []),
				t.repeat ?? null,
				JSON.stringify(t.subtasks ?? []),
				t.estimate_min ?? null,
				nowIso(now),
				status === 'done' ? nowIso(now) : null
			),
		...indexStmt(db, 'task', id, t.title!, t.details ?? '', t.due_date ?? null)
	]);
	return (await getTask(db, id))!;
}

/** The value after this patch: the patched one when present, else the stored one. */
const after = <K extends keyof Task>(p: Record<string, unknown>, before: Task, k: K): Task[K] => (p[k] !== undefined ? (p[k] as Task[K]) : before[k]);

const EDITABLE = ['title', 'details', 'priority', 'due_date', 'status', 'project', 'goal_id', 'tags', 'sort', 'completed_at', 'hold', 'repeat', 'subtasks', 'estimate_min', 'postponed'] as const;

export async function updateTask(db: D1Database, id: string, patch: TaskInput, now: Date = new Date(), today?: string): Promise<Task | null> {
	const before = await getTask(db, id);
	if (!before) return null;
	const p: Record<string, unknown> = { ...(await check(db, patch, false)) };
	if (patch.status === 'done' && before.status !== 'done') p.completed_at = nowIso(now);
	if (patch.status && patch.status !== 'done') p.completed_at = null;
	if (p.due_date !== undefined && before.due_date && (p.due_date === null || (p.due_date as string) > before.due_date)) p.postponed = before.postponed + 1;
	const stmt = patchStmt(db, 'tasks', id, p, EDITABLE);
	if (stmt) {
		const title = (p.title as string | undefined) ?? before.title;
		const details = (p.details as string | undefined) ?? before.details;
		const stmts = [stmt, ...indexStmt(db, 'task', id, title, details, after(p, before, 'due_date'))];
		// An explicit null in this patch stops the repeat: no next copy.
		const repeat = p.repeat !== undefined ? (p.repeat as Repeat | null) : before.repeat;
		if (patch.status === 'done' && before.status !== 'done' && repeat) {
			const due = nextDue(p.due_date !== undefined ? (p.due_date as string | null) : before.due_date, repeat, today ?? todayIn((await getSettings(db)).timezone, now));
			const exists = await db.prepare("SELECT 1 FROM tasks WHERE title = ? AND repeat = ? AND due_date = ? AND status != 'done'").bind(title, repeat, due).first();
			if (!exists) {
				const nid = newId();
				const subtasks = ((p.subtasks as Subtask[] | undefined) ?? before.subtasks).map((s) => ({ text: s.text, done: false }));
				stmts.push(
					db
						.prepare(
							'INSERT INTO tasks (id, title, details, priority, due_date, project, goal_id, tags, repeat, subtasks, estimate_min, source_capture_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
						)
						.bind(
								nid,
								title,
								details,
								after(p, before, 'priority'),
								due,
								after(p, before, 'project'),
								after(p, before, 'goal_id'),
								p.tags !== undefined ? JSON.stringify(p.tags) : before.tags,
								repeat,
								JSON.stringify(subtasks),
								after(p, before, 'estimate_min'),
								before.source_capture_id,
								nowIso(now)
							),
					...indexStmt(db, 'task', nid, title, details, due)
				);
			}
		}
		await db.batch(stmts);
	}
	return getTask(db, id);
}

export async function deleteTask(db: D1Database, id: string): Promise<void> {
	await db.batch([db.prepare('DELETE FROM tasks WHERE id = ?').bind(id), unindexStmt(db, 'task', id)]);
}
