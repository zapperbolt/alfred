// Filing what Alfred noticed, after the owner taps its chips (senate D8).
// Everything goes in one atomic batch, and filing twice writes once.
import { parseSchedule } from '$lib/habit-schedule';
import { todayIn } from '$lib/time';
import { getCapture, type Capture, type FiledRef } from './captures';
import { newId, nowIso } from './db';
import { loadContext, validateProposal, type ProposedItem } from './extract';
import { indexStmt } from './search';

export class HoldLimitError extends Error {
	constructor() {
		super("You're already holding 3 — let one go first.");
	}
}
export const MAX_OPEN_HOLDS = 3;

/** Habit cadence as said → times per week (1–7). */
export function parsePerWeek(freq: string | null): number {
	if (!freq) return 7;
	const f = freq.toLowerCase();
	if (/daily|every ?day|each day/.test(f)) return 7;
	if (/weekday/.test(f)) return 5;
	if (/twice/.test(f)) return 2;
	const WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7 };
	const w = f.match(/\b(one|two|three|four|five|six|seven)\s*(x|times?|days?)\b/);
	if (w) return WORDS[w[1]];
	const n = f.match(/(\d+)\s*(x|times?|days?)/);
	if (n) return Math.min(7, Math.max(1, Number(n[1])));
	if (/once|weekly|a week|per week/.test(f)) return 1;
	return 7;
}

export async function openHolds(db: D1Database): Promise<number> {
	const r = await db
		.prepare("SELECT COUNT(*) AS n FROM tasks WHERE hold = 1 AND status != 'done' AND (follow_up IS NULL OR follow_up IN ('asked', 'still_on'))")
		.first<{ n: number }>();
	return r?.n ?? 0;
}

export async function fileCapture(
	db: D1Database,
	id: string,
	items: ProposedItem[],
	tz: string,
	now: Date = new Date()
): Promise<{ capture: Capture; filed: FiledRef[] }> {
	const capture = await getCapture(db, id);
	if (!capture) throw new Error('No such capture');
	if (capture.status === 'filed') return { capture, filed: capture.filed_refs };

	// Whatever the client sends is checked again against what exists now.
	const ctx = await loadContext(db, tz, now);
	// One at a time, so a dropped item can never shift another item's tick.
	const chosen = (Array.isArray(items) ? items : []).flatMap((raw) => {
		if (!raw || typeof raw !== 'object' || raw.include === false) return [];
		const c = validateProposal({ summary: 'filing', items: [raw] }, ctx)?.items[0];
		return c ? [{ ...c, hold: !!raw.hold }] : [];
	});
	const wantHolds = chosen.filter((c) => c.kind === 'task' && c.hold).length;
	if (wantHolds && (await openHolds(db)) + wantHolds > MAX_OPEN_HOLDS) throw new HoldLimitError();

	// Claim the capture first, so two filings at once (two taps, two devices) write once.
	const claim = await db.prepare("UPDATE captures SET status = 'filing' WHERE id = ? AND status NOT IN ('filed', 'filing')").bind(id).run();
	if (claim.meta.changes !== 1) {
		const current = (await getCapture(db, id))!;
		return { capture: current, filed: current.filed_refs };
	}
	const release = () => db.prepare("UPDATE captures SET status = ? WHERE id = ? AND status = 'filing'").bind(capture.status, id).run();

	const at = nowIso(now);
	const today = todayIn(tz, now);
	const stmts: D1PreparedStatement[] = [];
	const filed: FiledRef[] = [];

	// People named in events and facts: found by name, or added once in this batch.
	const people = new Map<string, { id: string; isNew: boolean; name: string; notes: string; lines: string[] }>();
	for (const it of chosen) {
		if (!it.person || !['event', 'person_note'].includes(it.kind)) continue;
		const key = it.person.trim().toLowerCase();
		if (people.has(key)) continue;
		const found = await db.prepare('SELECT id, name, notes FROM people WHERE lower(name) = ?').bind(key).first<{ id: string; name: string; notes: string }>();
		const name = it.person.trim().charAt(0).toUpperCase() + it.person.trim().slice(1);
		people.set(key, found ? { ...found, isNew: false, lines: [] } : { id: newId(), isNew: true, name, notes: '', lines: [] });
	}
	const personFor = (name: string | null) => (name ? people.get(name.trim().toLowerCase()) ?? null : null);
	const dayLabel = new Date(`${today}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
	for (const it of chosen) {
		const rid = newId();
		const tags = JSON.stringify(it.tags);
		switch (it.kind) {
			case 'task':
				stmts.push(
					db
						.prepare('INSERT INTO tasks (id, title, details, priority, due_date, project, goal_id, tags, hold, source_capture_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
						.bind(rid, it.title, it.details, it.priority, it.due_date, it.project, it.related_goal_id, tags, it.hold ? 1 : 0, id, at),
					...indexStmt(db, 'task', rid, it.title, it.details, it.due_date)
				);
				filed.push({ kind: 'task', id: rid, title: it.title });
				break;
			case 'goal':
				stmts.push(
					db
						.prepare("INSERT INTO goals (id, title, details, horizon, status, target_date, unit, target_value, source_capture_id, created_at) VALUES (?, ?, ?, ?, 'active', ?, ?, ?, ?, ?)")
						.bind(rid, it.title, it.details, it.horizon, it.due_date, it.amount === null ? null : it.unit, it.amount, id, at),
					...indexStmt(db, 'goal', rid, it.title, it.details, it.due_date)
				);
				filed.push({ kind: 'goal', id: rid, title: it.title });
				break;
			case 'habit': {
				const sched = parseSchedule(it.frequency);
				const said = `${it.frequency ?? ''} ${it.title}`.toLowerCase();
				const when = /morning|wake|breakfast|\b([4-9]|1[01]) ?am\b/.test(said) ? 'morning' : /night|evening|bed|dinner|\bpm\b/.test(said) ? 'evening' : 'anytime';
				stmts.push(
					db
						.prepare(
							'INSERT INTO habits (id, name, details, frequency, target_per_week, schedule, days, time_of_day, goal_id, source_capture_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
						)
						.bind(rid, it.title, it.details, it.frequency, sched.per_week, sched.schedule, JSON.stringify(sched.days), when, it.related_goal_id, id, at),
					...indexStmt(db, 'habit', rid, it.title, it.details, null)
				);
				filed.push({ kind: 'habit', id: rid, title: it.title });
				break;
			}
			case 'event': {
				const p = personFor(it.person);
				stmts.push(
					db
						.prepare('INSERT INTO events (id, title, details, date, time, person_id, source_capture_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
						.bind(rid, it.title, it.details, it.due_date, it.time, p?.id ?? null, id, at),
					...indexStmt(db, 'event', rid, it.title, it.details, it.due_date)
				);
				filed.push({ kind: 'event', id: rid, title: it.title });
				break;
			}
			case 'person_note': {
				const p = personFor(it.person)!;
				p.lines.push(`${dayLabel}: ${it.title}${it.details ? ` (${it.details})` : ''}`);
				filed.push({ kind: 'person', id: p.id, title: it.title });
				break;
			}
			case 'habit_checkin': {
				const date = it.entry_date ?? today;
				stmts.push(
					db
						.prepare(
							'INSERT INTO habit_log (id, habit_id, date, note, value, source_capture_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (habit_id, date) DO UPDATE SET note = excluded.note, value = COALESCE(excluded.value, value)'
						)
						.bind(rid, it.related_habit_id, date, it.details || null, it.amount, id, at)
				);
				filed.push({ kind: 'habit_log', id: it.related_habit_id!, title: it.title });
				break;
			}
			default: {
				// idea, memory, note
				stmts.push(
					db
						.prepare('INSERT INTO notes (id, title, details, type, tags, source_capture_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
						.bind(rid, it.title, it.details, it.kind, tags, id, at),
					...indexStmt(db, 'note', rid, it.title, it.details, null)
				);
				filed.push({ kind: 'note', id: rid, title: it.title });
			}
		}
	}
	for (const p of people.values()) {
		const notes = [p.notes, ...p.lines].filter(Boolean).join('\n');
		if (p.isNew)
			stmts.unshift(
				db.prepare('INSERT INTO people (id, name, notes, source_capture_id, created_at) VALUES (?, ?, ?, ?, ?)').bind(p.id, p.name, notes, id, at),
				...indexStmt(db, 'person', p.id, p.name, notes, null)
			);
		else if (p.lines.length) stmts.push(db.prepare('UPDATE people SET notes = ? WHERE id = ?').bind(notes, p.id), ...indexStmt(db, 'person', p.id, p.name, notes, null));
	}
	stmts.push(
		db.prepare("UPDATE captures SET status = 'filed', filed_at = ?, filed_refs = ? WHERE id = ? AND status = 'filing'").bind(at, JSON.stringify(filed), id)
	);
	try {
		await db.batch(stmts);
	} catch (e) {
		await release();
		throw e;
	}
	const after = (await getCapture(db, id))!;
	return { capture: after, filed: after.filed_refs };
}
