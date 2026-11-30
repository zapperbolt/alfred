// Test helper: an in-memory database with every migration applied, behind the
// small part of the D1 API the app uses. Only imported by tests.
import { readdirSync, readFileSync } from 'node:fs';
// better-sqlite3 rather than node:sqlite: Node 22's bundled SQLite lacks FTS5, which D1 has.
import Database from 'better-sqlite3';

type DatabaseSync = Database.Database;

type Value = string | number | null;

class Statement {
	constructor(
		private db: DatabaseSync,
		private sql: string,
		private args: Value[] = []
	) {}
	bind(...args: unknown[]) {
		return new Statement(
			this.db,
			this.sql,
			args.map((a) => (a === undefined ? null : typeof a === 'boolean' ? Number(a) : (a as Value)))
		);
	}
	async first<T>(col?: string): Promise<T | null> {
		const row = this.db.prepare(this.sql).get(...this.args) as Record<string, unknown> | undefined;
		if (!row) return null;
		return (col ? row[col] : { ...row }) as T;
	}
	async all<T>(): Promise<{ results: T[] }> {
		return { results: this.db.prepare(this.sql).all(...this.args).map((r) => ({ ...(r as object) }) as T) };
	}
	async run() {
		const r = this.db.prepare(this.sql).run(...this.args);
		return { meta: { changes: Number(r.changes) } };
	}
	/** Used by batch: runs synchronously inside the transaction. */
	runSync() {
		const s = this.db.prepare(this.sql);
		return s.reader ? { results: s.all(...this.args) } : (s.run(...this.args), { results: [] });
	}
}

export function testDb(): D1Database {
	const db = new Database(':memory:');
	db.exec('PRAGMA foreign_keys = ON');
	for (const f of readdirSync('migrations').sort()) db.exec(readFileSync(`migrations/${f}`, 'utf8'));
	return {
		prepare: (sql: string) => new Statement(db, sql),
		// D1 runs a batch as one transaction: all or nothing.
		batch: async (statements: Statement[]) => {
			db.exec('BEGIN');
			try {
				const out = statements.map((s) => s.runSync());
				db.exec('COMMIT');
				return out;
			} catch (e) {
				db.exec('ROLLBACK');
				throw e;
			}
		}
	} as unknown as D1Database;
}

/** A key-value store with the part of the KV API the app uses. */
export function testKv(): KVNamespace {
	const m = new Map<string, string>();
	return {
		get: async (k: string) => m.get(k) ?? null,
		put: async (k: string, v: string) => void m.set(k, v),
		delete: async (k: string) => void m.delete(k),
		list: async ({ prefix = '', limit = 1000 }: { prefix?: string; limit?: number } = {}) => ({
			keys: [...m.keys()]
				.filter((k) => k.startsWith(prefix))
				.sort()
				.slice(0, limit)
				.map((name) => ({ name })),
			list_complete: true
		})
	} as unknown as KVNamespace;
}
