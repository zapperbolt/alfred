// The morning check-in: today's three that matter most, what could get in the
// way, and how much energy there is. Typed priorities become tasks due today.
import { addDays, localHour, todayIn } from '$lib/time';
import { nowIso, parseJson } from './db';
import { createTask } from './records/tasks';
import { cleanText, InvalidInput } from './records/util';

export type Priority = { task_id: string; title: string };
export type MorningInput = { priorities: ({ task_id?: string; title?: string } | null)[]; obstacle?: string | null; energy?: number | null };

/** 'due' from 04:00 until noon while there is no check-in for today. */
export async function morningStatus(db: D1Database, tz: string, now: Date = new Date()): Promise<'due' | 'done' | 'not_now'> {
	const today = todayIn(tz, now);
	if (await db.prepare('SELECT 1 FROM days WHERE date = ?').bind(today).first()) return 'done';
	const h = localHour(tz, now);
	return h >= 4 && h < 12 ? 'due' : 'not_now';
}

export async function saveMorning(db: D1Database, date: string, input: MorningInput, now: Date = new Date()): Promise<void> {
	const energy = input.energy ?? null;
	if (energy !== null && !(Number.isInteger(energy) && energy >= 1 && energy <= 5)) throw new InvalidInput('energy is 1 to 5');
	const chosen: Priority[] = [];
	for (const p of (Array.isArray(input.priorities) ? input.priorities : []).slice(0, 3)) {
		if (!p) continue;
		if (p.task_id) {
			const t = await db.prepare('SELECT id, title FROM tasks WHERE id = ?').bind(p.task_id).first<{ id: string; title: string }>();
			if (t) chosen.push({ task_id: t.id, title: t.title });
			continue;
		}
		const title = cleanText(p.title ?? '', 200, 'priority');
		if (!title) continue;
		const existing = await db.prepare("SELECT id, title FROM tasks WHERE title = ? AND due_date = ? AND status != 'done'").bind(title, date).first<{ id: string; title: string }>();
		const t = existing ?? (await createTask(db, { title, due_date: date }, now));
		chosen.push({ task_id: t.id, title: t.title });
	}
	await db
		.prepare(
			'INSERT INTO days (date, priorities, obstacle, energy, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (date) DO UPDATE SET priorities = excluded.priorities, obstacle = excluded.obstacle, energy = excluded.energy'
		)
		.bind(date, JSON.stringify(chosen), cleanText(input.obstacle ?? '', 500, 'obstacle') ?? '', energy, nowIso(now))
		.run();
}

export async function getDay(db: D1Database, date: string) {
	const row = await db.prepare('SELECT * FROM days WHERE date = ?').bind(date).first<{ date: string; priorities: string; obstacle: string; energy: number | null }>();
	if (!row) return null;
	const list = parseJson<Priority[]>(row.priorities, []);
	const status = new Map<string, { title: string; status: string }>();
	for (const p of list) {
		const t = await db.prepare('SELECT title, status FROM tasks WHERE id = ?').bind(p.task_id).first<{ title: string; status: string }>();
		if (t) status.set(p.task_id, t);
	}
	return {
		date: row.date,
		obstacle: row.obstacle,
		energy: row.energy,
		priorities: list.filter((p) => status.has(p.task_id)).map((p) => ({ task_id: p.task_id, title: status.get(p.task_id)!.title, done: status.get(p.task_id)!.status === 'done' }))
	};
}

export const yesterdayOf = (date: string) => addDays(date, -1);
