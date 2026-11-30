// Events: things on a date, with an optional time. Yearly ones (anniversaries)
// repeat, and people's birthdays show up here without being stored twice.
import { isIsoDate } from '$lib/time';
import { newId, nowIso } from '../db';
import { indexStmt, unindexStmt } from '../search';
import { assertLinked, cleanText, emptyToNull, InvalidInput, patchStmt } from './util';

export const EVENT_KINDS = ['event', 'deadline', 'birthday', 'anniversary', 'trip', 'exam'] as const;
export type EventKind = (typeof EVENT_KINDS)[number];
export type Event = {
	id: string;
	title: string;
	details: string;
	date: string;
	time: string | null;
	kind: EventKind;
	yearly: number;
	person_id: string | null;
	source_capture_id: string | null;
	created_at: string;
};
export type Occurrence = Omit<Event, 'date'> & { date: string; person_name: string | null; age: number | null; virtual?: boolean };

const leap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

/** The dates an event falls on between `from` and `to` (inclusive). */
export function occurrences(e: { date: string; yearly: number }, from: string, to: string): string[] {
	if (!e.yearly) return e.date >= from && e.date <= to ? [e.date] : [];
	const md = e.date.slice(5);
	const out: string[] = [];
	for (let y = Number(from.slice(0, 4)); y <= Number(to.slice(0, 4)); y++) {
		const d = `${y}-${md === '02-29' && !leap(y) ? '02-28' : md}`;
		if (d >= from && d <= to && d >= e.date) out.push(d);
	}
	return out;
}

export async function eventsBetween(db: D1Database, from: string, to: string): Promise<Occurrence[]> {
	const rows = (
		await db
			.prepare('SELECT e.*, p.name AS person_name FROM events e LEFT JOIN people p ON p.id = e.person_id WHERE e.yearly = 1 OR e.date BETWEEN ? AND ?')
			.bind(from, to)
			.all<Event & { person_name: string | null }>()
	).results;
	const out: Occurrence[] = [];
	for (const r of rows) for (const date of occurrences(r, from, to)) out.push({ ...r, date, age: null });
	const people = (await db.prepare('SELECT id, name, birthday, created_at FROM people WHERE birthday IS NOT NULL').all<{ id: string; name: string; birthday: string; created_at: string }>()).results;
	for (const p of people) {
		const known = !p.birthday.startsWith('--');
		const first = known ? p.birthday : `0000${p.birthday.slice(1)}`;
		for (const date of occurrences({ date: first, yearly: 1 }, from, to))
			out.push({
				id: `birthday-${p.id}`,
				title: `${p.name}'s birthday`,
				details: '',
				date,
				time: null,
				kind: 'birthday',
				yearly: 1,
				person_id: p.id,
				person_name: p.name,
				source_capture_id: null,
				created_at: p.created_at,
				age: known ? Number(date.slice(0, 4)) - Number(p.birthday.slice(0, 4)) : null,
				virtual: true
			});
	}
	return out.sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? '').localeCompare(b.time ?? '') || a.title.localeCompare(b.title));
}

type EventInput = Partial<Pick<Event, 'title' | 'details' | 'date' | 'time' | 'kind' | 'yearly' | 'person_id'>>;
const COLUMNS = ['title', 'details', 'date', 'time', 'kind', 'yearly', 'person_id'] as const;

async function check(db: D1Database, input: EventInput, isNew: boolean): Promise<Record<string, unknown>> {
	input = { ...input, time: emptyToNull(input.time as string), person_id: emptyToNull(input.person_id as string) };
	await assertLinked(db, 'people', input.person_id);
	const out: Record<string, unknown> = { ...input, title: cleanText(input.title, 200, 'title', isNew), details: cleanText(input.details, 4000, 'details') };
	if ((isNew || input.date !== undefined) && !isIsoDate(input.date)) throw new InvalidInput('pick a real date');
	if (input.time != null && !/^([01]\d|2[0-3]):[0-5]\d$/.test(input.time)) throw new InvalidInput('time must be HH:MM');
	if (input.kind !== undefined && !EVENT_KINDS.includes(input.kind)) throw new InvalidInput('bad kind');
	if (input.yearly !== undefined) out.yearly = input.yearly ? 1 : 0;
	return out;
}

export async function createEvent(db: D1Database, input: EventInput, now: Date = new Date(), sourceCaptureId: string | null = null): Promise<Event> {
	const e = await check(db, input, true);
	const id = newId();
	const yearly = e.yearly ?? (e.kind === 'anniversary' || e.kind === 'birthday' ? 1 : 0);
	await db.batch([
		db
			.prepare('INSERT INTO events (id, title, details, date, time, kind, yearly, person_id, source_capture_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
			.bind(id, e.title, e.details ?? '', e.date, e.time ?? null, e.kind ?? 'event', yearly, e.person_id ?? null, sourceCaptureId, nowIso(now)),
		...indexStmt(db, 'event', id, e.title as string, (e.details as string) ?? '', e.date as string)
	]);
	return (await db.prepare('SELECT * FROM events WHERE id = ?').bind(id).first<Event>())!;
}

export async function updateEvent(db: D1Database, id: string, patch: EventInput): Promise<Event | null> {
	const before = await db.prepare('SELECT * FROM events WHERE id = ?').bind(id).first<Event>();
	if (!before) return null;
	const p = await check(db, patch, false);
	const stmt = patchStmt(db, 'events', id, p, COLUMNS);
	if (stmt) await db.batch([stmt, ...indexStmt(db, 'event', id, (p.title as string) ?? before.title, (p.details as string) ?? before.details, (p.date as string) ?? before.date)]);
	return db.prepare('SELECT * FROM events WHERE id = ?').bind(id).first<Event>();
}

export async function deleteEvent(db: D1Database, id: string): Promise<void> {
	await db.batch([db.prepare('DELETE FROM events WHERE id = ?').bind(id), unindexStmt(db, 'event', id)]);
}
