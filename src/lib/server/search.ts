// Full-text search over everything (SQLite FTS5). Writes return statements so
// callers put them in the same atomic batch as the record they describe.

export type SearchKind = 'capture' | 'task' | 'goal' | 'habit' | 'journal' | 'note' | 'person' | 'event';

export type SearchHit = { rowid: number; kind: SearchKind; ref_id: string; title: string; snippet: string; date: string | null };

/** Replaces any existing index entry for this record. */
export function indexStmt(
	db: D1Database,
	kind: SearchKind,
	refId: string,
	title: string,
	body: string,
	date: string | null
): D1PreparedStatement[] {
	return [
		unindexStmt(db, kind, refId),
		db.prepare('INSERT INTO search (kind, ref_id, title, body, date) VALUES (?, ?, ?, ?, ?)').bind(kind, refId, title, body, date)
	];
}

export function unindexStmt(db: D1Database, kind: SearchKind, refId: string): D1PreparedStatement {
	return db.prepare('DELETE FROM search WHERE kind = ? AND ref_id = ?').bind(kind, refId);
}

/** Turns free text into a safe FTS5 query: every word a quoted prefix term. */
export function ftsQuery(input: string): string {
	return input
		.split(/\s+/)
		.map((t) => t.replace(/["*^():]/g, '').trim())
		.filter((t) => t.length > 0)
		.map((t) => `"${t}"*`)
		.join(' ');
}

export async function search(db: D1Database, query: string, limit = 20): Promise<SearchHit[]> {
	const q = ftsQuery(query);
	if (!q) return [];
	try {
		const rows = await db
			.prepare(
				`SELECT rowid, kind, ref_id, title, snippet(search, 3, '', '', '…', 12) AS snippet, date
				 FROM search WHERE search MATCH ? ORDER BY rank LIMIT ?`
			)
			.bind(q, limit)
			.all<SearchHit>();
		return rows.results;
	} catch {
		return [];
	}
}
