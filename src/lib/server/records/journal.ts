import { addDays } from '$lib/time';
import type { JournalRow } from '../captures';
import { indexStmt, unindexStmt } from '../search';
import { cleanText, InvalidInput, patchStmt } from './util';

export type { JournalRow };

const TYPES = ['reflection', 'event', 'gratitude', 'win', 'struggle', 'intention', 'other'];

export async function listJournal(db: D1Database, opts: { month?: string; tag?: string; type?: string; includeQuick?: boolean; limit?: number }): Promise<JournalRow[]> {
	const where: string[] = [];
	const args: unknown[] = [];
	if (!opts.includeQuick) where.push('quick = 0');
	if (opts.month && /^\d{4}-\d{2}$/.test(opts.month)) {
		where.push("substr(date, 1, 7) = ?");
		args.push(opts.month);
	}
	if (opts.type && TYPES.includes(opts.type)) {
		where.push('type = ?');
		args.push(opts.type);
	}
	if (opts.tag) {
		where.push('EXISTS (SELECT 1 FROM json_each(journal.tags) WHERE value = ?)');
		args.push(opts.tag.toLowerCase());
	}
	const sql = `SELECT * FROM journal ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY date DESC, created_at DESC LIMIT ?`;
	return (await db.prepare(sql).bind(...args, opts.limit ?? 200).all<JournalRow>()).results;
}

export async function getJournal(db: D1Database, id: string): Promise<JournalRow | null> {
	return db.prepare('SELECT * FROM journal WHERE id = ?').bind(id).first<JournalRow>();
}

/** The owner rewrote their page: it is theirs now, and Alfred never tidies it again (D4). */
export async function updateJournalBody(db: D1Database, id: string, body: string): Promise<JournalRow | null> {
	const j = await getJournal(db, id);
	if (!j) return null;
	const text = cleanText(body, 20_000, 'body', true)!;
	await db.batch([
		db.prepare("UPDATE journal SET body = ?, clean_method = 'owner' WHERE id = ?").bind(text, id),
		...indexStmt(db, 'journal', id, j.title, text, j.date)
	]);
	return getJournal(db, id);
}

export async function updateJournalFields(db: D1Database, id: string, patch: { type?: string; tags?: string[]; mood?: number | null; quick?: number; title?: string }): Promise<JournalRow | null> {
	if (patch.type !== undefined && !TYPES.includes(patch.type)) throw new InvalidInput('bad type');
	if (patch.mood != null && !(Number.isInteger(patch.mood) && patch.mood >= 1 && patch.mood <= 5)) throw new InvalidInput('mood is 1 to 5');
	const p: Record<string, unknown> = { ...patch };
	if (patch.title !== undefined) p.title = cleanText(patch.title, 200, 'title', true);
	if (patch.quick !== undefined) p.quick = patch.quick ? 1 : 0;
	if (patch.tags !== undefined) p.tags = Array.isArray(patch.tags) ? [...new Set(patch.tags.map((t) => String(t).trim().toLowerCase()).filter(Boolean))].slice(0, 12) : [];
	const stmt = patchStmt(db, 'journal', id, p, ['type', 'tags', 'mood', 'quick', 'title']);
	if (stmt) await stmt.run();
	return getJournal(db, id);
}

export async function deleteJournal(db: D1Database, id: string): Promise<void> {
	await db.batch([db.prepare('DELETE FROM journal WHERE id = ?').bind(id), unindexStmt(db, 'journal', id)]);
}

const AGO = [
	{ label: '1 week ago', back: (d: string) => addDays(d, -7) },
	{ label: '1 month ago', back: (d: string) => `${shiftMonth(d, -1)}` },
	{ label: '1 year ago', back: (d: string) => `${Number(d.slice(0, 4)) - 1}${d.slice(4)}` }
] as const;

function shiftMonth(d: string, n: number): string {
	const [y, m, day] = d.split('-').map(Number);
	const t = new Date(Date.UTC(y, m - 1 + n, 1, 12));
	const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0, 12)).getUTCDate();
	t.setUTCDate(Math.min(day, last));
	return t.toISOString().slice(0, 10);
}

export async function onThisDay(db: D1Database, today: string): Promise<{ label: (typeof AGO)[number]['label']; entries: JournalRow[] }[]> {
	const dates = AGO.map((a) => a.back(today));
	// One query for all three days.
	const rows = (await db.prepare('SELECT * FROM journal WHERE date IN (?, ?, ?) AND quick = 0 ORDER BY created_at').bind(...dates).all<JournalRow>()).results;
	return AGO.map((a, i) => ({ label: a.label, entries: rows.filter((r) => r.date === dates[i]) })).filter((x) => x.entries.length);
}

const COMMON = new Set(
	'about after again also always another because been before being between both could didn t does doing done down each even every from going gonna have having into just know like little made make maybe more most much need never only other really said same should since some still such than that their them then there these they thing things think this those though through today tomorrow very want wanted was were what when where which while will with without would yeah your yesterday feel felt really'.split(' ')
);

/** Earlier pages about the same things: "you wrote about this before". */
export async function relatedPages(db: D1Database, id: string, limit = 3): Promise<{ id: string; date: string; body: string }[]> {
	const page = await db.prepare('SELECT date, body FROM journal WHERE id = ?').bind(id).first<{ date: string; body: string }>();
	if (!page) return [];
	const words = [...new Set(page.body.toLowerCase().match(/[\p{L}]{5,}/gu) ?? [])].filter((w) => !COMMON.has(w)).sort((a, b) => b.length - a.length).slice(0, 8);
	if (words.length < 2) return [];
	const q = words.map((w) => `"${w}"`).join(' OR ');
	try {
		const hits = (
			await db
				.prepare("SELECT s.ref_id AS id, j.date, j.body FROM search s JOIN journal j ON j.id = s.ref_id WHERE search MATCH ? AND s.kind = 'journal' AND j.id != ? AND j.date < ? AND j.quick = 0 ORDER BY bm25(search) LIMIT ?")
				.bind(q, id, page.date, limit * 3)
				.all<{ id: string; date: string; body: string }>()
		).results;
		// At least two shared words, so one common topic word alone doesn't count.
		return hits
			.filter((h) => words.filter((w) => h.body.toLowerCase().includes(w)).length >= 2)
			.slice(0, limit)
			.map((h) => ({ ...h, body: h.body.slice(0, 280) }));
	} catch {
		return [];
	}
}
