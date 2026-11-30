// Habits: every day, on set days, or N times a week. Shown as a share of the
// last four weeks and a 7-day strip, never as a run of days (senate D13): a
// missed day never resets a visible number.
import { backOnIt, consistency, dueOn, parseSchedule, type Schedule } from '$lib/habit-schedule';
import { addDays, isIsoDate, weekStart } from '$lib/time';
import { newId, nowIso, parseJson } from '../db';
import { indexStmt, unindexStmt } from '../search';
import { assertLinked, cleanText, InvalidInput, patchStmt } from './util';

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
	schedule: Schedule;
	days: number[];
	time_of_day: 'morning' | 'anytime' | 'evening';
	unit: string | null;
	target_value: number | null;
	sort: number;
};
type Row = Omit<Habit, 'days'> & { days: string };
const toHabit = (r: Row): Habit => ({ ...r, days: parseJson<number[]>(r.days, []) });

export async function getHabit(db: D1Database, id: string): Promise<Habit | null> {
	const r = await db.prepare('SELECT * FROM habits WHERE id = ?').bind(id).first<Row>();
	return r ? toHabit(r) : null;
}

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

export async function habitWeek(db: D1Database, habitId: string, date: string): Promise<HabitWeek> {
	const start = weekStart(date);
	const habit = await db.prepare('SELECT target_per_week FROM habits WHERE id = ?').bind(habitId).first<{ target_per_week: number }>();
	const rows = (await db.prepare('SELECT date, minimum FROM habit_log WHERE habit_id = ? AND date BETWEEN ? AND ?').bind(habitId, start, addDays(start, 6)).all<{ date: string; minimum: number }>()).results;
	const logs = new Map(rows.map((l) => [l.date, !!l.minimum]));
	const days = Array.from({ length: 7 }, (_, i) => {
		const d = addDays(start, i);
		return { date: d, done: logs.has(d), minimum: logs.get(d) ?? false };
	});
	return { done: days.filter((d) => d.done).length, target: habit?.target_per_week ?? 7, days };
}

export async function habitLogDates(db: D1Database, habitId: string, since?: string): Promise<{ date: string; minimum: number; value: number | null }[]> {
	return (
		await db
			.prepare('SELECT date, minimum, value FROM habit_log WHERE habit_id = ? AND date >= ? ORDER BY date')
			.bind(habitId, since ?? '0000-01-01')
			.all<{ date: string; minimum: number; value: number | null }>()
	).results;
}

type LogRow = { habit_id: string; date: string; minimum: number; value: number | null };

/** Habits with this week, the last 7 days and consistency. `only` narrows to one habit, or to a goal's habits. */
export async function listHabits(db: D1Database, today: string, includeInactive = false, only: { id?: string; goalId?: string } = {}) {
	const where: string[] = includeInactive ? [] : ['h.active = 1'];
	const args: string[] = [];
	if (only.id) {
		where.push('h.id = ?');
		args.push(only.id);
	}
	if (only.goalId) {
		where.push('h.goal_id = ?');
		args.push(only.goalId);
	}
	const [rows, logs] = await Promise.all([
		db.prepare(`SELECT h.* FROM habits h ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY h.active DESC, h.sort, h.created_at`).bind(...args).all<Row>(),
		// 60 weeks back is enough for weeks-on-target; only for the habits being listed.
		db
			.prepare(`SELECT l.habit_id, l.date, l.minimum, l.value FROM habit_log l JOIN habits h ON h.id = l.habit_id WHERE ${[...where, 'l.date >= ?'].join(' AND ')}`)
			.bind(...args, addDays(today, -7 * 60))
			.all<LogRow>()
	]);
	const logsBy = new Map<string, LogRow[]>();
	for (const l of logs.results) {
		const list = logsBy.get(l.habit_id);
		if (list) list.push(l);
		else logsBy.set(l.habit_id, [l]);
	}
	const start = weekStart(today);
	const weekDays = Array.from({ length: 7 }, (_, i) => addDays(start, i));
	return rows.results.map(toHabit).map((h) => {
		const byDate = new Map((logsBy.get(h.id) ?? []).map((l) => [l.date, l]));
		const dates = new Set(byDate.keys());
		const days = weekDays.map((d) => ({ date: d, done: dates.has(d), minimum: !!byDate.get(d)?.minimum }));
		return {
			...h,
			week: { done: days.filter((d) => d.done).length, target: h.target_per_week, days },
			last7: Array.from({ length: 7 }, (_, i) => {
				const d = addDays(today, i - 6);
				return { date: d, done: dates.has(d), minimum: !!byDate.get(d)?.minimum, value: byDate.get(d)?.value ?? null };
			}),
			doneToday: dates.has(today),
			valueToday: byDate.get(today)?.value ?? null,
			dueToday: dueOn(h, today, weekDays.filter((d) => d < today && dates.has(d)).length),
			consistency: consistency(h, dates, today),
			backOnIt: backOnIt(h, dates, today),
			weeksOnTarget: weeksOnTarget([...dates], today, h.target_per_week)
		};
	});
}

export type ListedHabit = Awaited<ReturnType<typeof listHabits>>[number];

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

/** Sets the number for a day (hours slept, glasses…); null clears the day. */
export async function logHabitValue(db: D1Database, habitId: string, date: string, value: number | null): Promise<void> {
	if (!isIsoDate(date)) throw new InvalidInput('bad date');
	if (value === null) {
		await db.prepare('DELETE FROM habit_log WHERE habit_id = ? AND date = ?').bind(habitId, date).run();
		return;
	}
	if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1e6) throw new InvalidInput('value must be a number');
	await db
		.prepare('INSERT INTO habit_log (id, habit_id, date, value, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (habit_id, date) DO UPDATE SET value = excluded.value')
		.bind(newId(), habitId, date, value, nowIso())
		.run();
}

export type HabitInput = Partial<
	Pick<Habit, 'name' | 'details' | 'frequency' | 'target_per_week' | 'minimum' | 'active' | 'goal_id' | 'schedule' | 'days' | 'time_of_day' | 'unit' | 'target_value' | 'sort'>
>;

const COLUMNS = ['name', 'details', 'frequency', 'target_per_week', 'minimum', 'active', 'goal_id', 'schedule', 'days', 'time_of_day', 'unit', 'target_value', 'sort'] as const;

async function check(db: D1Database, input: HabitInput, requireName: boolean, before?: Habit): Promise<HabitInput> {
	await assertLinked(db, 'goals', input.goal_id);
	if (input.active !== undefined) input = { ...input, active: input.active ? 1 : 0 };
	if (input.sort !== undefined && !Number.isInteger(input.sort)) throw new InvalidInput('sort must be a whole number');
	const out: HabitInput = { ...input, name: cleanText(input.name, 120, 'name', requireName), details: cleanText(input.details, 2000, 'details') };
	if (input.minimum !== undefined && input.minimum !== null) out.minimum = cleanText(input.minimum, 120, 'minimum') || null;
	if (input.unit !== undefined && input.unit !== null) out.unit = cleanText(input.unit, 30, 'unit') || null;
	const tv = input.target_value;
	if (tv !== undefined && tv !== null && !(typeof tv === 'number' && Number.isFinite(tv) && tv >= 0)) throw new InvalidInput('target must be a number');
	if (input.time_of_day !== undefined && !['morning', 'anytime', 'evening'].includes(input.time_of_day)) throw new InvalidInput('bad time of day');
	if (input.schedule !== undefined && !['daily', 'days', 'weekly'].includes(input.schedule)) throw new InvalidInput('bad schedule');
	if (input.days !== undefined) {
		if (!(Array.isArray(input.days) && input.days.every((d) => Number.isInteger(d) && d >= 0 && d <= 6))) throw new InvalidInput('days must be 0 to 6');
		out.days = [...new Set(input.days)].sort();
	}
	// A new habit with no schedule: read it from what was said.
	if (!before && input.schedule === undefined) {
		const said = input.frequency ?? (input.target_per_week && input.target_per_week < 7 ? `${input.target_per_week} times a week` : null);
		const p = parseSchedule(said);
		out.schedule = p.schedule;
		if (!out.days?.length) out.days = p.days;
		if (input.target_per_week === undefined) out.target_per_week = p.per_week;
	}
	// Every day means 7 and set days mean how many days: only N-a-week habits choose the number.
	const schedule = out.schedule ?? before?.schedule ?? 'weekly';
	if (out.schedule !== undefined || out.days !== undefined || out.target_per_week !== undefined) {
		if (schedule === 'daily') out.target_per_week = 7;
		if (schedule === 'days') {
			const days = out.days ?? before?.days ?? [];
			if (!days.length) throw new InvalidInput('pick at least one day');
			out.target_per_week = days.length;
		}
	}
	const target = out.target_per_week;
	if (target !== undefined && !(Number.isInteger(target) && target >= 1 && target <= 7)) throw new InvalidInput('target must be 1 to 7 a week');
	return out;
}

export async function createHabit(db: D1Database, input: HabitInput, now: Date = new Date()): Promise<Habit> {
	const h = await check(db, input, true);
	const id = newId();
	await db.batch([
		db
			.prepare(
				'INSERT INTO habits (id, name, details, frequency, target_per_week, minimum, active, goal_id, schedule, days, time_of_day, unit, target_value, sort, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
			)
			.bind(
				id,
				h.name,
				h.details ?? '',
				h.frequency ?? null,
				h.target_per_week ?? 7,
				h.minimum ?? null,
				h.active ?? 1,
				h.goal_id ?? null,
				h.schedule ?? 'daily',
				JSON.stringify(h.days ?? []),
				h.time_of_day ?? 'anytime',
				h.unit ?? null,
				h.target_value ?? null,
				h.sort ?? 0,
				nowIso(now)
			),
		...indexStmt(db, 'habit', id, h.name!, h.details ?? '', null)
	]);
	return (await getHabit(db, id))!;
}

export async function updateHabit(db: D1Database, id: string, patch: HabitInput): Promise<Habit | null> {
	const before = await getHabit(db, id);
	if (!before) return null;
	const p = await check(db, patch, false, before);
	const stmt = patchStmt(db, 'habits', id, p as Record<string, unknown>, COLUMNS);
	if (stmt) await db.batch([stmt, ...indexStmt(db, 'habit', id, p.name ?? before.name, p.details ?? before.details, null)]);
	return getHabit(db, id);
}

export async function deleteHabit(db: D1Database, id: string): Promise<void> {
	await db.batch([db.prepare('DELETE FROM habits WHERE id = ?').bind(id), unindexStmt(db, 'habit', id)]);
}
