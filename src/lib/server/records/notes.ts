// Notes: ideas, memories, insights, plain notes, and since the second build
// decisions (with a date to look back), a bucket list, learning and links.
import { isIsoDate } from '$lib/time';
import { newId, nowIso } from '../db';
import { indexStmt, unindexStmt } from '../search';
import { cleanText, InvalidInput, patchStmt } from './util';

export const NOTE_TYPES = ['idea', 'memory', 'insight', 'note', 'decision', 'bucket', 'learning', 'link'] as const;
export type NoteType = (typeof NOTE_TYPES)[number];
export type Note = {
	id: string;
	title: string;
	details: string;
	type: NoteType;
	tags: string;
	pinned: number;
	url: string | null;
	status: 'want' | 'doing' | 'done' | null;
	revisit_date: string | null;
	outcome: string | null;
	source_capture_id: string | null;
	created_at: string;
};

export async function listNotes(db: D1Database, opts: { type?: string; pinned?: boolean; tag?: string } = {}): Promise<Note[]> {
	const where: string[] = [];
	const args: unknown[] = [];
	if (opts.type && (NOTE_TYPES as readonly string[]).includes(opts.type)) {
		where.push('type = ?');
		args.push(opts.type);
	}
	if (opts.pinned) where.push('pinned = 1');
	if (opts.tag) {
		where.push('EXISTS (SELECT 1 FROM json_each(notes.tags) WHERE value = ?)');
		args.push(opts.tag.toLowerCase());
	}
	const sql = `SELECT * FROM notes ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY pinned DESC, created_at DESC LIMIT 300`;
	return (await db.prepare(sql).bind(...args).all<Note>()).results;
}

type NoteInput = Partial<Pick<Note, 'title' | 'details' | 'type' | 'pinned' | 'url' | 'status' | 'revisit_date' | 'outcome'>> & { tags?: string[] };
const COLUMNS = ['title', 'details', 'type', 'tags', 'pinned', 'url', 'status', 'revisit_date', 'outcome'] as const;

function check(input: NoteInput, requireTitle: boolean): Record<string, unknown> {
	if (input.type !== undefined && !NOTE_TYPES.includes(input.type)) throw new InvalidInput('bad type');
	const out: Record<string, unknown> = { ...input, title: cleanText(input.title, 200, 'title', requireTitle), details: cleanText(input.details, 8000, 'details') };
	if (input.pinned !== undefined) out.pinned = input.pinned ? 1 : 0;
	if (input.tags !== undefined) out.tags = Array.isArray(input.tags) ? [...new Set(input.tags.map((t) => String(t).trim().toLowerCase()).filter(Boolean))].slice(0, 12) : [];
	if (input.url != null && input.url !== '') {
		let u: URL;
		try {
			u = new URL(String(input.url));
		} catch {
			throw new InvalidInput('that is not a web address');
		}
		if (!['http:', 'https:'].includes(u.protocol)) throw new InvalidInput('that is not a web address');
		out.url = u.toString().slice(0, 2000);
	} else if (input.url === '') out.url = null;
	if (input.status != null && !['want', 'doing', 'done'].includes(input.status)) throw new InvalidInput('bad status');
	if (input.revisit_date != null && input.revisit_date !== '' && !isIsoDate(input.revisit_date)) throw new InvalidInput('pick a real date');
	if (input.revisit_date === '') out.revisit_date = null;
	if (input.outcome != null) out.outcome = cleanText(input.outcome, 4000, 'outcome') || null;
	return out;
}

export async function createNote(db: D1Database, input: NoteInput, now: Date = new Date()): Promise<Note> {
	const n = check(input, true);
	const id = newId();
	const type = (n.type as NoteType) ?? 'note';
	const status = n.status ?? (type === 'bucket' || type === 'learning' ? 'want' : null);
	await db.batch([
		db
			.prepare('INSERT INTO notes (id, title, details, type, tags, pinned, url, status, revisit_date, outcome, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
			.bind(id, n.title, n.details ?? '', type, JSON.stringify(n.tags ?? []), n.pinned ?? 0, n.url ?? null, status, n.revisit_date ?? null, n.outcome ?? null, nowIso(now)),
		...indexStmt(db, 'note', id, n.title as string, `${n.details ?? ''} ${n.url ?? ''}`.trim(), null)
	]);
	return (await db.prepare('SELECT * FROM notes WHERE id = ?').bind(id).first<Note>())!;
}

export async function updateNote(db: D1Database, id: string, patch: NoteInput): Promise<Note | null> {
	const before = await db.prepare('SELECT * FROM notes WHERE id = ?').bind(id).first<Note>();
	if (!before) return null;
	const p = check(patch, false);
	const stmt = patchStmt(db, 'notes', id, p, COLUMNS);
	const body = `${(p.details as string) ?? before.details} ${(p.outcome as string) ?? before.outcome ?? ''}`.trim();
	if (stmt) await db.batch([stmt, ...indexStmt(db, 'note', id, (p.title as string) ?? before.title, body, null)]);
	return db.prepare('SELECT * FROM notes WHERE id = ?').bind(id).first<Note>();
}

export async function deleteNote(db: D1Database, id: string): Promise<void> {
	await db.batch([db.prepare('DELETE FROM notes WHERE id = ?').bind(id), unindexStmt(db, 'note', id)]);
}
