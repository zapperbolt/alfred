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

export function cleanText(v: unknown, max: number, field: string, required = false): string | undefined {
	if (v === undefined) return undefined;
	if (typeof v !== 'string') throw new InvalidInput(`${field} must be text`);
	const s = v.trim().slice(0, max);
	if (required && !s) throw new InvalidInput(`${field} is required`);
	return s;
}
