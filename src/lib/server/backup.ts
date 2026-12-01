// Export and weekly backup: everything as one JSON file. Passkeys and the
// passcode hash never leave the database.
import { nowIso } from './db';

const TABLES = ['captures', 'journal', 'tasks', 'goals', 'goal_log', 'habits', 'habit_log', 'notes', 'people', 'events', 'days', 'reviews', 'reflections', 'coach_replies', 'blocks'] as const;
const KEEP = 8;

export async function exportAll(db: D1Database): Promise<Record<string, unknown[]>> {
	// One round trip for every table.
	const results = await db.batch([...TABLES.map((t) => db.prepare(`SELECT * FROM ${t}`)), db.prepare('SELECT timezone, ai_model, created_at FROM settings')]);
	const out: Record<string, unknown[]> = {};
	TABLES.forEach((t, i) => (out[t] = results[i].results ?? []));
	out.settings = results[TABLES.length].results ?? [];
	return out;
}

/** `date` names the backup: the owner's local date (UTC when not given). */
export async function writeBackup(env: { DB: D1Database; KV: KVNamespace }, now: Date = new Date(), date: string = now.toISOString().slice(0, 10)): Promise<string> {
	const key = `backup:${date}`;
	await env.KV.put(key, JSON.stringify({ exported_at: nowIso(now), ...(await exportAll(env.DB)) }));
	const keys = (await env.KV.list({ prefix: 'backup:' })).keys.map((k) => k.name).sort();
	await Promise.all(keys.slice(0, Math.max(0, keys.length - KEEP)).map((old) => env.KV.delete(old)));
	await env.DB.batch([env.DB.prepare('INSERT OR IGNORE INTO settings (id) VALUES (1)'), env.DB.prepare('UPDATE settings SET last_backup_at = ? WHERE id = 1').bind(nowIso(now))]);
	return key;
}
