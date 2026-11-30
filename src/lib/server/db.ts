// Shared database helpers. Every server module takes the D1 binding as an
// argument so tests can pass an in-memory database.
import { todayIn } from '$lib/time';

export function newId(): string {
	return crypto.randomUUID();
}

export function nowIso(now: Date = new Date()): string {
	return now.toISOString();
}

export type Settings = {
	timezone: string;
	passcode_hash: string | null;
	passcode_salt: string | null;
	ai_model: string | null;
	session_epoch: number;
	last_backup_at: string | null;
	last_capture_at: string | null;
	honest: number;
	morning_hour: number;
	evening_hour: number;
	day_hours: number;
};

/** Record kinds Alfred stores. The AI proposes only a subset (see extract.ts). */
export const KINDS = ['task', 'goal', 'habit', 'habit_checkin', 'journal', 'idea', 'memory', 'note'] as const;
export type Kind = (typeof KINDS)[number];

const SETTINGS_COLUMNS = ['timezone', 'passcode_hash', 'passcode_salt', 'ai_model', 'session_epoch', 'last_backup_at', 'last_capture_at', 'honest', 'morning_hour', 'evening_hour', 'day_hours'] as const;

const SELECT_SETTINGS = `SELECT ${SETTINGS_COLUMNS.join(', ')} FROM settings WHERE id = 1`;

/** The single settings row, created on first use. One read on every request after that. */
export async function getSettings(db: D1Database): Promise<Settings> {
	const row = await db.prepare(SELECT_SETTINGS).first<Settings>();
	if (row) return row;
	await db.prepare('INSERT OR IGNORE INTO settings (id) VALUES (1)').run();
	return (await db.prepare(SELECT_SETTINGS).first<Settings>())!;
}

/** Today in the owner's timezone. */
export async function ownerToday(db: D1Database, now: Date = new Date()): Promise<string> {
	return todayIn((await getSettings(db)).timezone, now);
}

export async function updateSettings(db: D1Database, patch: Partial<Settings>): Promise<void> {
	await getSettings(db);
	const keys = Object.keys(patch).filter((k): k is (typeof SETTINGS_COLUMNS)[number] => (SETTINGS_COLUMNS as readonly string[]).includes(k));
	if (!keys.length) return;
	await db
		.prepare(`UPDATE settings SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = 1`)
		.bind(...keys.map((k) => patch[k] ?? null))
		.run();
}

/** Parses a JSON column, falling back when it is empty or broken. */
export function parseJson<T>(value: string | null | undefined, fallback: T): T {
	if (!value) return fallback;
	try {
		return JSON.parse(value) as T;
	} catch {
		return fallback;
	}
}
