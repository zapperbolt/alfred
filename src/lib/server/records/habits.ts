// Habits are counted by the week, never as a run of days (senate D13): a missed
// day never resets a visible number.
import { addDays, isIsoDate, weekStart } from '$lib/time';
import { newId, nowIso } from '../db';
import { indexStmt, unindexStmt } from '../search';
import { cleanText, InvalidInput, patchStmt } from './util';

export type Habit = {
	id: string;
	name: string;
	details: string;
	frequency: string | null;
	target_per_week: number;
	minimum: string | null;
	active: number;
	goal_id: string | null;
	source_capture_id: string | null;
	created_at: string;
};

export type HabitDay = { date: string; done: boolean; minimum: boolean };
export type HabitWeek = { done: number; target: number; days: HabitDay[] };

/** Consecutive finished weeks before this one that met the target, plus this week once it is met. */
export function weeksOnTarget(logDates: string[], today: string, targetPerWeek: number): number {
	const perWeek = new Map<string, number>();
	for (const d of new Set(logDates)) perWeek.set(weekStart(d), (perWeek.get(weekStart(d)) ?? 0) + 1);
	const thisWeek = weekStart(today);
	let n = (perWeek.get(thisWeek) ?? 0) >= targetPerWeek ? 1 : 0;
	for (let w = addDays(thisWeek, -7); (perWeek.get(w) ?? 0) >= targetPerWeek; w = addDays(w, -7)) n++;
	return n;
}

async function logsBetween(db: D1Database, habitId: string, from: string, to: string) {
	return (await db.prepare('SELECT date, minimum FROM habit_log WHERE habit_id = ? AND date BETWEEN ? AND ?').bind(habitId, from, to).all<{ date: string; minimum: number }>()).results;
}

export async function habitWeek(db: D1Database, habitId: string, date: string): Promise<HabitWeek> {
	const start = weekStart(date);
	const habit = await db.prepare('SELECT target_per_week FROM habits WHERE id = ?').bind(habitId).first<{ target_per_week: number }>();
	const logs = new Map((await logsBetween(db, habitId, start, addDays(start, 6))).map((l) => [l.date, !!l.minimum]));
	const days = Array.from({ length: 7 }, (_, i) => {
		const d = addDays(start, i);
		return { date: d, done: logs.has(d), minimum: logs.get(d) ?? false };
	});
	return { done: days.filter((d) => d.done).length, target: habit?.target_per_week ?? 7, days };
}

export async function habitLogDates(db: D1Database, habitId: string, since?: string): Promise<{ date: string; minimum: number }[]> {
	return (await db.prepare('SELECT date, minimum FROM habit_log WHERE habit_id = ? AND date >= ? ORDER BY date').bind(habitId, since ?? '0000-01-01').all<{ date: string; minimum: number }>()).results;
}

export async function listHabits(db: D1Database, today: string, includeInactive = false) {
	const habits = (await db.prepare(`SELECT * FROM habits ${includeInactive ? '' : 'WHERE active = 1'} ORDER BY active DESC, created_at`).all<Habit>()).results;
	return Promise.all(
		habits.map(async (h) => {
			const dates = (await habitLogDates(db, h.id, addDays(today, -7 * 60))).map((l) => l.date);
			const week = await habitWeek(db, h.id, today);
			return { ...h, week, doneToday: dates.includes(today), weeksOnTarget: weeksOnTarget(dates, today, h.target_per_week) };
		})
	);
}

/** Ticks or unticks a day. `minimum` marks the 2-minute version. True when now done. */
export async function toggleHabitLog(db: D1Database, habitId: string, date: string, minimum = false): Promise<boolean> {
	if (!isIsoDate(date)) throw new InvalidInput('bad date');
	const existing = await db.prepare('SELECT id FROM habit_log WHERE habit_id = ? AND date = ?').bind(habitId, date).first<{ id: string }>();
	if (existing) {
		await db.prepare('DELETE FROM habit_log WHERE id = ?').bind(existing.id).run();
		return false;
	}
	await db.prepare('INSERT INTO habit_log (id, habit_id, date, minimum, created_at) VALUES (?, ?, ?, ?, ?)').bind(newId(), habitId, date, minimum ? 1 : 0, nowIso()).run();
	return true;
}

type HabitInput = Partial<Pick<Habit, 'name' | 'details' | 'frequency' | 'target_per_week' | 'minimum' | 'active' | 'goal_id'>>;

function check(input: HabitInput, requireName: boolean): HabitInput {
	const out: HabitInput = { ...input, name: cleanText(input.name, 120, 'name', requireName), details: cleanText(input.details, 2000, 'details') };
	if (input.minimum !== undefined && input.minimum !== null) out.minimum = cleanText(input.minimum, 120, 'minimum') || null;
	if (input.target_per_week !== undefined && !(Number.isInteger(input.target_per_week) && input.target_per_week >= 1 && input.target_per_week <= 7))
		throw new InvalidInput('target must be 1 to 7 a week');
	return out;
}

export async function createHabit(db: D1Database, input: HabitInput, now: Date = new Date()): Promise<Habit> {
	const h = check(input, true);
	const id = newId();
	await db.batch([
		db
			.prepare('INSERT INTO habits (id, name, details, frequency, target_per_week, minimum, active, goal_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
			.bind(id, h.name, h.details ?? '', h.frequency ?? null, h.target_per_week ?? 7, h.minimum ?? null, h.active ?? 1, h.goal_id ?? null, nowIso(now)),
		...indexStmt(db, 'habit', id, h.name!, h.details ?? '', null)
	]);
	return (await db.prepare('SELECT * FROM habits WHERE id = ?').bind(id).first<Habit>())!;
}

export async function updateHabit(db: D1Database, id: string, patch: HabitInput): Promise<Habit | null> {
	const before = await db.prepare('SELECT * FROM habits WHERE id = ?').bind(id).first<Habit>();
	if (!before) return null;
	const p = check(patch, false);
	const stmt = patchStmt(db, 'habits', id, p as Record<string, unknown>, ['name', 'details', 'frequency', 'target_per_week', 'minimum', 'active', 'goal_id']);
	if (stmt) await db.batch([stmt, ...indexStmt(db, 'habit', id, p.name ?? before.name, p.details ?? before.details, null)]);
	return db.prepare('SELECT * FROM habits WHERE id = ?').bind(id).first<Habit>();
}

export async function deleteHabit(db: D1Database, id: string): Promise<void> {
	await db.batch([db.prepare('DELETE FROM habits WHERE id = ?').bind(id), unindexStmt(db, 'habit', id)]);
}
