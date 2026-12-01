// Goals: why it matters, milestones, linked habits and tasks. A goal shows a
// progress number only when it is measurable (save $2000, weigh 72 kg); a goal
// like "see abs" shows its milestones and how consistent its habits have been.
import { isIsoDate } from '$lib/time';
import { newId, nowIso, ownerToday, parseJson } from '../db';
import { indexStmt, unindexStmt } from '../search';
import { listHabits } from './habits';
import type { Task } from './tasks';
import { assertLinked, cleanText, emptyToNull, InvalidInput, patchStmt } from './util';

export type Milestone = { text: string; done: boolean; done_at?: string };
export type Goal = {
	id: string;
	title: string;
	details: string;
	why: string;
	/** Who you're becoming, in your words (coach senate D13). */
	identity: string | null;
	horizon: 'short_term' | 'long_term' | null;
	status: 'active' | 'paused' | 'done' | 'dropped';
	target_date: string | null;
	milestones: Milestone[];
	unit: string | null;
	start_value: number | null;
	target_value: number | null;
	done_at: string | null;
	source_capture_id: string | null;
	created_at: string;
};
type Row = Omit<Goal, 'milestones'> & { milestones: string };
export type GoalReading = { id: string; date: string; value: number; note: string | null };

const toGoal = (r: Row): Goal => ({ ...r, milestones: parseJson<Milestone[]>(r.milestones, []) });

/** 0–1 from start to target (either direction); null when not measurable or no reading yet. */
export function measureProgress(start: number | null, target: number | null, current: number | null): number | null {
	if (target === null || current === null) return null;
	const from = start ?? 0;
	if (target === from) return current === target ? 1 : 0;
	return Math.min(1, Math.max(0, (current - from) / (target - from)));
}

const measured = (g: Goal) => g.target_value !== null;

async function readings(db: D1Database, goalId?: string): Promise<(GoalReading & { goal_id: string })[]> {
	const sql = `SELECT id, goal_id, date, value, note FROM goal_log ${goalId ? 'WHERE goal_id = ?' : ''} ORDER BY date, created_at`;
	const stmt = goalId ? db.prepare(sql).bind(goalId) : db.prepare(sql);
	return (await stmt.all<GoalReading & { goal_id: string }>()).results;
}

function summarise(g: Goal, log: GoalReading[]) {
	const current = log.length ? log[log.length - 1].value : null;
	return { ...g, measured: measured(g), current, progress: measured(g) ? measureProgress(g.start_value ?? log[0]?.value ?? null, g.target_value, current) : null };
}

export async function listGoals(db: D1Database) {
	const rows = (await db.prepare("SELECT * FROM goals ORDER BY CASE status WHEN 'active' THEN 0 WHEN 'paused' THEN 1 ELSE 2 END, created_at DESC").all<Row>()).results;
	const all = await readings(db);
	return rows.map(toGoal).map((g) => summarise(g, all.filter((l) => l.goal_id === g.id)));
}

/** One goal with its readings, tasks and linked habits. `today` defaults to the owner's today. */
export async function getGoal(db: D1Database, id: string, today?: string) {
	const r = await db.prepare('SELECT * FROM goals WHERE id = ?').bind(id).first<Row>();
	if (!r) return null;
	const goal = toGoal(r);
	const day = today ?? (await ownerToday(db));
	const [log, tasks, linked] = await Promise.all([
		readings(db, id),
		db.prepare('SELECT * FROM tasks WHERE goal_id = ? ORDER BY status, created_at').bind(id).all<Task>(),
		listHabits(db, day, true, { goalId: id })
	]);
	const habits = linked.map((h) => ({ id: h.id, name: h.name, schedule: h.schedule, target_per_week: h.target_per_week, active: h.active, consistency: h.consistency, doneToday: h.doneToday }));
	return { ...summarise(goal, log), log, tasks: tasks.results, habits };
}

export async function logGoalValue(db: D1Database, goalId: string, date: string, value: number, note?: string | null, now: Date = new Date()): Promise<void> {
	if (!isIsoDate(date)) throw new InvalidInput('bad date');
	if (typeof value !== 'number' || !Number.isFinite(value)) throw new InvalidInput('a reading must be a number');
	await assertLinked(db, 'goals', goalId);
	await db
		.prepare('INSERT INTO goal_log (id, goal_id, date, value, note, created_at) VALUES (?, ?, ?, ?, ?, ?)')
		.bind(newId(), goalId, date, value, cleanText(note ?? '', 300, 'note') || null, nowIso(now))
		.run();
}

export async function deleteGoalLog(db: D1Database, id: string): Promise<void> {
	await db.prepare('DELETE FROM goal_log WHERE id = ?').bind(id).run();
}

type GoalInput = Partial<Pick<Goal, 'title' | 'details' | 'why' | 'identity' | 'horizon' | 'status' | 'target_date' | 'milestones' | 'unit' | 'start_value' | 'target_value'>>;
const COLUMNS = ['title', 'details', 'why', 'identity', 'horizon', 'status', 'target_date', 'milestones', 'unit', 'start_value', 'target_value', 'done_at'] as const;

const num = (v: unknown, field: string) => {
	if (v === undefined || v === null) return v;
	if (typeof v !== 'number' || !Number.isFinite(v)) throw new InvalidInput(`${field} must be a number`);
	return v;
};

function check(input: GoalInput, requireTitle: boolean, before: Goal | null, now: Date): Record<string, unknown> {
	input = { ...input, target_date: emptyToNull(input.target_date as string) };
	const out: Record<string, unknown> = {
		...input,
		title: cleanText(input.title, 200, 'title', requireTitle),
		details: cleanText(input.details, 4000, 'details'),
		why: cleanText(input.why, 1000, 'why'),
		identity: input.identity === undefined ? undefined : input.identity === null ? null : cleanText(input.identity, 120, 'identity') || null,
		start_value: num(input.start_value, 'start'),
		target_value: num(input.target_value, 'target')
	};
	if (input.unit !== undefined && input.unit !== null) out.unit = cleanText(input.unit, 20, 'unit') || null;
	if (input.target_date != null && !isIsoDate(input.target_date)) throw new InvalidInput('target date must be a real date');
	if (input.status !== undefined && !['active', 'paused', 'done', 'dropped'].includes(input.status)) throw new InvalidInput('bad status');
	if (input.horizon != null && !['short_term', 'long_term'].includes(input.horizon)) throw new InvalidInput('bad horizon');
	if (input.status !== undefined) out.done_at = input.status === 'done' ? (before?.status === 'done' ? before.done_at : nowIso(now)) : null;
	if (input.milestones !== undefined) {
		if (!Array.isArray(input.milestones)) throw new InvalidInput('milestones must be a list');
		const was = new Map((before?.milestones ?? []).map((m) => [m.text, m]));
		out.milestones = input.milestones
			.filter((m) => m && typeof m.text === 'string' && m.text.trim())
			.slice(0, 30)
			.map((m) => {
				const text = m.text.trim().slice(0, 200);
				if (!m.done) return { text, done: false };
				return { text, done: true, done_at: was.get(text)?.done_at ?? nowIso(now) };
			});
	}
	return out;
}

export async function createGoal(db: D1Database, input: GoalInput, now: Date = new Date()): Promise<Goal> {
	const g = check(input, true, null, now);
	const id = newId();
	await db.batch([
		db
			.prepare(
				'INSERT INTO goals (id, title, details, why, horizon, status, target_date, milestones, unit, start_value, target_value, done_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
			)
			.bind(
				id,
				g.title,
				g.details ?? '',
				g.why ?? '',
				g.horizon ?? null,
				g.status ?? 'active',
				g.target_date ?? null,
				JSON.stringify(g.milestones ?? []),
				g.unit ?? null,
				g.start_value ?? null,
				g.target_value ?? null,
				g.done_at ?? null,
				nowIso(now)
			),
		...indexStmt(db, 'goal', id, g.title as string, `${g.details ?? ''} ${g.why ?? ''}`.trim(), (g.target_date as string) ?? null)
	]);
	return toGoal((await db.prepare('SELECT * FROM goals WHERE id = ?').bind(id).first<Row>())!);
}

export async function updateGoal(db: D1Database, id: string, patch: GoalInput, now: Date = new Date()): Promise<Goal | null> {
	const r = await db.prepare('SELECT * FROM goals WHERE id = ?').bind(id).first<Row>();
	if (!r) return null;
	const before = toGoal(r);
	const p = check(patch, false, before, now);
	const stmt = patchStmt(db, 'goals', id, p, COLUMNS);
	const text = `${(p.details as string) ?? before.details} ${(p.why as string) ?? before.why}`.trim();
	if (stmt) await db.batch([stmt, ...indexStmt(db, 'goal', id, (p.title as string) ?? before.title, text, (p.target_date as string | undefined) ?? before.target_date)]);
	return toGoal((await db.prepare('SELECT * FROM goals WHERE id = ?').bind(id).first<Row>())!);
}

export async function deleteGoal(db: D1Database, id: string): Promise<void> {
	await db.batch([db.prepare('DELETE FROM goals WHERE id = ?').bind(id), unindexStmt(db, 'goal', id)]);
}
