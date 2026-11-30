import { hmacHex, timingSafeEqual } from './crypto';

// A signed, stateless session cookie (as in Trail). The settings row's
// session_epoch is part of the signature, so bumping it signs out every device.
export const SESSION_COOKIE = 'alfred_session';
export const SESSION_DAYS = 90;
const LOCK_MAX_FAILS = 5;
const LOCK_WINDOW_S = 15 * 60;

export async function createSession(secret: string, epoch: number, nowMs = Date.now()): Promise<string> {
	const exp = Math.floor(nowMs / 1000) + SESSION_DAYS * 86_400;
	return `${exp}.${epoch}.${await hmacHex(secret, `session.${exp}.${epoch}`)}`;
}

/** The token's expiry, or null when it is missing, expired, from an old epoch or not ours. */
export async function verifySession(secret: string, token: string | undefined, epoch: number, nowMs = Date.now()): Promise<{ exp: number } | null> {
	if (!secret || !token) return null;
	const [expStr, epochStr, sig] = token.split('.');
	if (!/^\d+$/.test(expStr ?? '') || !/^\d+$/.test(epochStr ?? '') || !sig) return null;
	if (Number(epochStr) !== epoch) return null;
	if (Number(expStr) * 1000 < nowMs) return null;
	if (!timingSafeEqual(await hmacHex(secret, `session.${expStr}.${epochStr}`), sig)) return null;
	return { exp: Number(expStr) };
}

interface CookieJar {
	set(name: string, value: string, opts: { path: string; httpOnly: boolean; secure: boolean; sameSite: 'lax'; maxAge: number }): void;
}

export async function startSession(cookies: CookieJar, secret: string, epoch: number): Promise<void> {
	cookies.set(SESSION_COOKIE, await createSession(secret, epoch), {
		path: '/',
		httpOnly: true,
		secure: true,
		sameSite: 'lax',
		maxAge: SESSION_DAYS * 86_400
	});
}

export async function isLockedOut(kv: KVNamespace, ip: string): Promise<boolean> {
	return Number((await kv.get(`lock:${ip}`)) ?? '0') >= LOCK_MAX_FAILS;
}

export async function recordFailure(kv: KVNamespace, ip: string): Promise<void> {
	const n = Number((await kv.get(`lock:${ip}`)) ?? '0') + 1;
	await kv.put(`lock:${ip}`, String(n), { expirationTtl: LOCK_WINDOW_S });
}

export async function clearFailures(kv: KVNamespace, ip: string): Promise<void> {
	await kv.delete(`lock:${ip}`);
}
