// Shared bits for record modules.

export class InvalidInput extends Error {}

/** UPDATE for only the allowed columns present in `patch`; null when nothing to change. */
export function patchStmt(db: D1Database, table: string, id: string, patch: Record<string, unknown>, allowed: readonly string[]): D1PreparedStatement | null {
	const keys = Object.keys(patch).filter((k) => allowed.includes(k) && patch[k] !== undefined);
	if (!keys.length) return null;
	const value = (v: unknown) => (Array.isArray(v) || (v && typeof v === 'object') ? JSON.stringify(v) : typeof v === 'boolean' ? Number(v) : v);
	return db
		.prepare(`UPDATE ${table} SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`)
		.bind(...keys.map((k) => value(patch[k]) ?? null), id);
}

/** A form's empty string means "none". */
export const emptyToNull = <T>(v: T | ''): T | null | undefined => (v === '' ? null : v);

/** Lower-cased, de-duplicated tags: at most 12 of up to 30 characters. */
export function cleanTags(v: unknown): string[] {
	if (!Array.isArray(v)) throw new InvalidInput('tags must be a list');
	return [...new Set(v.filter((t): t is string => typeof t === 'string').map((t) => t.trim().toLowerCase().slice(0, 30)).filter(Boolean))].slice(0, 12);
}

const LINKABLE = { goals: 'goal', people: 'person', habits: 'habit' } as const;

/** A link to another record must point at one that exists (a clear 400, never a foreign-key 500). */
export async function assertLinked(db: D1Database, table: keyof typeof LINKABLE, id: unknown): Promise<void> {
	if (id === undefined || id === null) return;
	if (typeof id !== 'string' || !(await db.prepare(`SELECT 1 FROM ${table} WHERE id = ?`).bind(id).first())) throw new InvalidInput(`no such ${LINKABLE[table]}`);
}

export function cleanText(v: unknown, max: number, field: string, required = false): string | undefined {
	if (v === undefined) return undefined;
	if (typeof v !== 'string') throw new InvalidInput(`${field} must be text`);
	const s = v.trim().slice(0, max);
	if (required && !s) throw new InvalidInput(`${field} is required`);
	return s;
}
