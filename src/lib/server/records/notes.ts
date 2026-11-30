import { newId, nowIso } from '../db';
import { indexStmt, unindexStmt } from '../search';
import { cleanText, InvalidInput, patchStmt } from './util';

export type Note = {
	id: string;
	title: string;
	details: string;
	type: 'idea' | 'memory' | 'insight' | 'note';
	tags: string;
	pinned: number;
	source_capture_id: string | null;
	created_at: string;
};

const TYPES = ['idea', 'memory', 'insight', 'note'];

export async function listNotes(db: D1Database, opts: { type?: string; pinned?: boolean; tag?: string } = {}): Promise<Note[]> {
	const where: string[] = [];
	const args: unknown[] = [];
	if (opts.type && TYPES.includes(opts.type)) {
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

type NoteInput = Partial<Pick<Note, 'title' | 'details' | 'type' | 'pinned'>> & { tags?: string[] };

function check(input: NoteInput, requireTitle: boolean): Record<string, unknown> {
	if (input.type !== undefined && !TYPES.includes(input.type)) throw new InvalidInput('bad type');
	const out: Record<string, unknown> = { ...input, title: cleanText(input.title, 200, 'title', requireTitle), details: cleanText(input.details, 8000, 'details') };
	if (input.pinned !== undefined) out.pinned = input.pinned ? 1 : 0;
	if (input.tags !== undefined) out.tags = Array.isArray(input.tags) ? [...new Set(input.tags.map((t) => String(t).trim().toLowerCase()).filter(Boolean))].slice(0, 12) : [];
	return out;
}

export async function createNote(db: D1Database, input: NoteInput, now: Date = new Date()): Promise<Note> {
	const n = check(input, true);
	const id = newId();
	await db.batch([
		db
			.prepare('INSERT INTO notes (id, title, details, type, tags, pinned, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
			.bind(id, n.title, n.details ?? '', n.type ?? 'note', JSON.stringify(n.tags ?? []), n.pinned ?? 0, nowIso(now)),
		...indexStmt(db, 'note', id, n.title as string, (n.details as string) ?? '', null)
	]);
	return (await db.prepare('SELECT * FROM notes WHERE id = ?').bind(id).first<Note>())!;
}

export async function updateNote(db: D1Database, id: string, patch: NoteInput): Promise<Note | null> {
	const before = await db.prepare('SELECT * FROM notes WHERE id = ?').bind(id).first<Note>();
	if (!before) return null;
	const p = check(patch, false);
	const stmt = patchStmt(db, 'notes', id, p, ['title', 'details', 'type', 'tags', 'pinned']);
	if (stmt) await db.batch([stmt, ...indexStmt(db, 'note', id, (p.title as string) ?? before.title, (p.details as string) ?? before.details, null)]);
	return db.prepare('SELECT * FROM notes WHERE id = ?').bind(id).first<Note>();
}

export async function deleteNote(db: D1Database, id: string): Promise<void> {
	await db.batch([db.prepare('DELETE FROM notes WHERE id = ?').bind(id), unindexStmt(db, 'note', id)]);
}
