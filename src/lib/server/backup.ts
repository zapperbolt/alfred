// Export and weekly backup: everything as one JSON file. Passkeys and the
// passcode hash never leave the database.
import { nowIso } from './db';

const TABLES = ['captures', 'journal', 'tasks', 'goals', 'goal_log', 'habits', 'habit_log', 'notes', 'people', 'events', 'days', 'reviews', 'reflections'] as const;
const KEEP = 8;

export async function exportAll(db: D1Database): Promise<Record<string, unknown[]>> {
	const out: Record<string, unknown[]> = {};
	for (const t of TABLES) out[t] = (await db.prepare(`SELECT * FROM ${t}`).all()).results;
	out.settings = (await db.prepare('SELECT timezone, ai_model, created_at FROM settings').all()).results;
	return out;
}

export async function writeBackup(env: { DB: D1Database; KV: KVNamespace }, now: Date = new Date()): Promise<string> {
	const key = `backup:${now.toISOString().slice(0, 10)}`;
	await env.KV.put(key, JSON.stringify({ exported_at: nowIso(now), ...(await exportAll(env.DB)) }));
	const keys = (await env.KV.list({ prefix: 'backup:' })).keys.map((k) => k.name).sort();
	for (const old of keys.slice(0, Math.max(0, keys.length - KEEP))) await env.KV.delete(old);
	await env.DB.prepare('INSERT OR IGNORE INTO settings (id) VALUES (1)').run();
	await env.DB.prepare('UPDATE settings SET last_backup_at = ? WHERE id = 1').bind(nowIso(now)).run();
	return key;
}
