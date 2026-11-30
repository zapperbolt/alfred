// People worth remembering things about: birthdays, gift ideas, what they told
// you, and when you last caught up.
import { daysBetween, isIsoDate } from '$lib/time';
import { newId, nowIso } from '../db';
import { indexStmt, unindexStmt } from '../search';
import { cleanText, emptyToNull, InvalidInput, patchStmt } from './util';

export type Person = {
	id: string;
	name: string;
	relation: string;
	/** YYYY-MM-DD, or --MM-DD when the year is not known. */
	birthday: string | null;
	notes: string;
	gifts: string;
	last_contact: string | null;
	contact_every_days: number | null;
	source_capture_id: string | null;
	created_at: string;
};

export function isBirthday(s: unknown): s is string {
	if (typeof s !== 'string') return false;
	const text: string = s;
	if (isIsoDate(text)) return true;
	return /^--\d{2}-\d{2}$/.test(s) && isIsoDate(`2000${s.slice(1)}`);
}

/** Days until the next birthday (0 = today), or null. */
export function birthdayIn(birthday: string | null, today: string): number | null {
	if (!birthday) return null;
	const md = birthday.slice(-5);
	const year = Number(today.slice(0, 4));
	const on = (y: number) => {
		const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
		return `${y}-${md === '02-29' && !leap ? '02-28' : md}`;
	};
	const d = on(year) >= today ? on(year) : on(year + 1);
	return daysBetween(today, d);
}

export async function listPeople(db: D1Database, today: string) {
	const rows = (await db.prepare('SELECT * FROM people ORDER BY name COLLATE NOCASE').all<Person>()).results;
	return rows.map((p) => {
		const since = p.last_contact ? daysBetween(p.last_contact, today) : null;
		return { ...p, daysSinceContact: since, overdue: !!p.contact_every_days && (since === null || since > p.contact_every_days), birthdayIn: birthdayIn(p.birthday, today) };
	});
}

export async function getPerson(db: D1Database, id: string, today: string) {
	const p = await db.prepare('SELECT * FROM people WHERE id = ?').bind(id).first<Person>();
	if (!p) return null;
	const events = (await db.prepare('SELECT * FROM events WHERE person_id = ? ORDER BY date DESC LIMIT 50').bind(id).all<{ id: string; title: string; date: string; time: string | null }>()).results;
	const since = p.last_contact ? daysBetween(p.last_contact, today) : null;
	return { ...p, events, daysSinceContact: since, birthdayIn: birthdayIn(p.birthday, today) };
}

type PersonInput = Partial<Pick<Person, 'name' | 'relation' | 'birthday' | 'notes' | 'gifts' | 'last_contact' | 'contact_every_days'>>;
const COLUMNS = ['name', 'relation', 'birthday', 'notes', 'gifts', 'last_contact', 'contact_every_days'] as const;

function check(input: PersonInput, requireName: boolean): Record<string, unknown> {
	input = {
		...input,
		birthday: emptyToNull(input.birthday as string),
		last_contact: emptyToNull(input.last_contact as string),
		contact_every_days: emptyToNull(input.contact_every_days as number)
	};
	const out: Record<string, unknown> = {
		...input,
		name: cleanText(input.name, 80, 'name', requireName),
		relation: cleanText(input.relation, 60, 'relation'),
		notes: cleanText(input.notes, 8000, 'notes'),
		gifts: cleanText(input.gifts, 2000, 'gifts')
	};
	if (input.birthday != null && !isBirthday(input.birthday)) throw new InvalidInput('birthday must be a date');
	if (input.last_contact != null && !isIsoDate(input.last_contact)) throw new InvalidInput('bad date');
	const every = input.contact_every_days;
	if (every != null && !(Number.isInteger(every) && every >= 1 && every <= 365)) throw new InvalidInput('every 1 to 365 days');
	return out;
}

export async function createPerson(db: D1Database, input: PersonInput, now: Date = new Date(), sourceCaptureId: string | null = null): Promise<Person> {
	const p = check(input, true);
	const id = newId();
	await db.batch([
		db
			.prepare('INSERT INTO people (id, name, relation, birthday, notes, gifts, last_contact, contact_every_days, source_capture_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
			.bind(id, p.name, p.relation ?? '', p.birthday ?? null, p.notes ?? '', p.gifts ?? '', p.last_contact ?? null, p.contact_every_days ?? null, sourceCaptureId, nowIso(now)),
		...indexStmt(db, 'person', id, p.name as string, `${p.relation ?? ''} ${p.notes ?? ''}`.trim(), null)
	]);
	return (await db.prepare('SELECT * FROM people WHERE id = ?').bind(id).first<Person>())!;
}

export async function updatePerson(db: D1Database, id: string, patch: PersonInput): Promise<Person | null> {
	const before = await db.prepare('SELECT * FROM people WHERE id = ?').bind(id).first<Person>();
	if (!before) return null;
	const p = check(patch, false);
	const stmt = patchStmt(db, 'people', id, p, COLUMNS);
	const text = `${(p.relation as string) ?? before.relation} ${(p.notes as string) ?? before.notes}`.trim();
	if (stmt) await db.batch([stmt, ...indexStmt(db, 'person', id, (p.name as string) ?? before.name, text, null)]);
	return db.prepare('SELECT * FROM people WHERE id = ?').bind(id).first<Person>();
}

export async function deletePerson(db: D1Database, id: string): Promise<void> {
	await db.batch([db.prepare('DELETE FROM people WHERE id = ?').bind(id), unindexStmt(db, 'person', id)]);
}

export async function findOrCreatePerson(db: D1Database, name: string, now: Date = new Date(), sourceCaptureId: string | null = null): Promise<Person> {
	const clean = name.trim().slice(0, 80);
	const found = await db.prepare('SELECT * FROM people WHERE lower(name) = lower(?)').bind(clean).first<Person>();
	if (found) return found;
	return createPerson(db, { name: clean.charAt(0).toUpperCase() + clean.slice(1) }, now, sourceCaptureId);
}

const short = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** Adds a dated line to what you remember about someone. */
export async function addPersonNote(db: D1Database, id: string, text: string, date: string): Promise<void> {
	const p = await db.prepare('SELECT notes FROM people WHERE id = ?').bind(id).first<{ notes: string }>();
	if (!p) return;
	const line = `${short(date)}: ${text.trim().slice(0, 500)}`;
	await updatePerson(db, id, { notes: p.notes ? `${p.notes}\n${line}` : line });
}
