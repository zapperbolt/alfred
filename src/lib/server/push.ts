// Web Push to the home-screen app, with nothing outside Cloudflare except the
// phone's own push service. Payloads are encrypted (RFC 8291, aes128gcm) and
// requests are signed with a VAPID key (RFC 8292) kept in the settings row.
import { b64url } from '$lib/b64url';

const enc = new TextEncoder();
const SUBJECT = 'https://alfred.trail.gripe';

export type VapidKeys = { publicKey: string; privateJwk: JsonWebKey };
export type PushMessage = { title: string; body: string; url: string; tag?: string };

function concat(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
	const out = new Uint8Array(new ArrayBuffer(parts.reduce((n, p) => n + p.length, 0)));
	let i = 0;
	for (const p of parts) {
		out.set(p, i);
		i += p.length;
	}
	return out;
}

async function hmac(key: Uint8Array, data: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
	const k = await crypto.subtle.importKey('raw', concat(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
	return new Uint8Array(await crypto.subtle.sign('HMAC', k, concat(data)));
}

/** The application server's key pair for one message (fresh by default). */
async function freshKeys(): Promise<{ privateKey: CryptoKey; publicRaw: Uint8Array }> {
	const pair = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair;
	return { privateKey: pair.privateKey, publicRaw: new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)) };
}

/** RFC 8291 encryption of one record. `as` and `salt` are only passed by tests. */
export async function encryptPayload(
	payload: Uint8Array,
	uaPublicB64: string,
	authB64: string,
	as?: { privateKey: CryptoKey; publicRaw: Uint8Array },
	salt: Uint8Array = crypto.getRandomValues(new Uint8Array(16))
): Promise<Uint8Array<ArrayBuffer>> {
	const server = as ?? (await freshKeys());
	const uaPublic = b64url.decode(uaPublicB64);
	const auth = b64url.decode(authB64);
	const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
	const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, server.privateKey, 256));
	const prkKey = await hmac(auth, shared);
	const ikm = await hmac(prkKey, concat(enc.encode('WebPush: info\0'), uaPublic, server.publicRaw, new Uint8Array([1])));
	const prk = await hmac(salt, ikm);
	const cek = (await hmac(prk, concat(enc.encode('Content-Encoding: aes128gcm\0'), new Uint8Array([1])))).slice(0, 16);
	const nonce = (await hmac(prk, concat(enc.encode('Content-Encoding: nonce\0'), new Uint8Array([1])))).slice(0, 12);
	const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
	const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, concat(payload, new Uint8Array([2]))));
	const header = concat(salt, new Uint8Array([0, 0, 0x10, 0]), new Uint8Array([server.publicRaw.length]), server.publicRaw);
	return concat(header, cipher);
}

/** The VAPID key pair, made once and kept. */
export async function vapidKeys(db: D1Database): Promise<VapidKeys> {
	await db.prepare('INSERT OR IGNORE INTO settings (id) VALUES (1)').run();
	const row = await db.prepare('SELECT vapid_public, vapid_private FROM settings WHERE id = 1').first<{ vapid_public: string | null; vapid_private: string | null }>();
	if (row?.vapid_public && row.vapid_private) return { publicKey: row.vapid_public, privateJwk: JSON.parse(row.vapid_private) };
	const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
	const publicKey = b64url.encode(await crypto.subtle.exportKey('raw', pair.publicKey));
	const privateJwk = (await crypto.subtle.exportKey('jwk', pair.privateKey)) as JsonWebKey;
	// Only the first writer wins, so two cold starts can't end up with different keys.
	await db
		.prepare('UPDATE settings SET vapid_public = ?, vapid_private = ? WHERE id = 1 AND (vapid_public IS NULL OR vapid_private IS NULL)')
		.bind(publicKey, JSON.stringify(privateJwk))
		.run();
	const kept = await db.prepare('SELECT vapid_public, vapid_private FROM settings WHERE id = 1').first<{ vapid_public: string | null; vapid_private: string | null }>();
	if (!kept?.vapid_public || !kept.vapid_private) throw new Error('could not keep the VAPID keys');
	return { publicKey: kept.vapid_public, privateJwk: JSON.parse(kept.vapid_private) };
}

export async function vapidJwt(keys: VapidKeys, audience: string, exp: number): Promise<string> {
	const part = (o: object) => b64url.encode(enc.encode(JSON.stringify(o)));
	const unsigned = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: audience, exp, sub: SUBJECT })}`;
	const key = await crypto.subtle.importKey('jwk', keys.privateJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
	const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(unsigned));
	return `${unsigned}.${b64url.encode(sig)}`;
}

/** Sends to every subscribed device; drops devices the push service says are gone. Returns how many took it. */
export async function sendPush(db: D1Database, msg: PushMessage, fetcher: typeof fetch = fetch): Promise<number> {
	const subs = (await db.prepare('SELECT endpoint, p256dh, auth FROM push_subscriptions').all<{ endpoint: string; p256dh: string; auth: string }>()).results;
	if (!subs.length) return 0;
	const keys = await vapidKeys(db);
	const body = enc.encode(JSON.stringify(msg));
	let ok = 0;
	for (const s of subs) {
		try {
			const jwt = await vapidJwt(keys, new URL(s.endpoint).origin, Math.floor(Date.now() / 1000) + 12 * 3600);
			const res = await fetcher(s.endpoint, {
				method: 'POST',
				headers: {
					authorization: `vapid t=${jwt}, k=${keys.publicKey}`,
					'content-encoding': 'aes128gcm',
					'content-type': 'application/octet-stream',
					ttl: '43200',
					urgency: 'normal'
				},
				// A push service never redirects; following one would let it point the Worker anywhere.
				redirect: 'manual',
				body: await encryptPayload(body, s.p256dh, s.auth)
			});
			if (res.status === 404 || res.status === 410) await db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').bind(s.endpoint).run();
			else if (res.ok) ok++;
		} catch {
			// One device failing never stops the others.
		}
	}
	return ok;
}

// The Worker POSTs to whatever endpoint is stored, so only the browsers' own
// push services are accepted: no internal addresses, no other sites.
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^web\.push\.apple\.com$/, /^[\w-]+\.push\.apple\.com$/, /^updates\.push\.services\.mozilla\.com$/, /^[\w-]+\.notify\.windows\.com$/];
const MAX_DEVICES = 10;

export function isPushEndpoint(endpoint: string): boolean {
	if (endpoint.length > 2000) return false;
	let u: URL;
	try {
		u = new URL(endpoint);
	} catch {
		return false;
	}
	return u.protocol === 'https:' && !u.username && !u.password && !u.port && PUSH_HOSTS.some((re) => re.test(u.hostname));
}

/** Bytes in a base64url value, or -1 when it is not one. */
function decodedLength(s: string): number {
	if (!/^[A-Za-z0-9_-]+={0,2}$/.test(s)) return -1;
	try {
		return b64url.decode(s.replace(/=+$/, '')).length;
	} catch {
		return -1;
	}
}

export async function subscribe(db: D1Database, sub: { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } }, now: Date = new Date()): Promise<boolean> {
	const { endpoint, keys } = sub ?? {};
	if (typeof endpoint !== 'string' || typeof keys?.p256dh !== 'string' || typeof keys?.auth !== 'string') return false;
	if (!isPushEndpoint(endpoint)) return false;
	// An uncompressed P-256 point (65 bytes) and a 16-byte auth secret (RFC 8291).
	if (decodedLength(keys.p256dh) !== 65 || decodedLength(keys.auth) !== 16) return false;
	const [known, count] = await Promise.all([
		db.prepare('SELECT 1 FROM push_subscriptions WHERE endpoint = ?').bind(endpoint).first(),
		db.prepare('SELECT COUNT(*) AS n FROM push_subscriptions').first<{ n: number }>()
	]);
	if (!known && (count?.n ?? 0) >= MAX_DEVICES) return false;
	await db
		.prepare('INSERT INTO push_subscriptions (endpoint, p256dh, auth, created_at) VALUES (?, ?, ?, ?) ON CONFLICT (endpoint) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth')
		.bind(endpoint, keys.p256dh, keys.auth, now.toISOString())
		.run();
	return true;
}

/** True the first time `key` is claimed: each reminder goes out once. */
export async function once(db: D1Database, key: string, now: Date = new Date()): Promise<boolean> {
	const r = await db.prepare('INSERT OR IGNORE INTO sent (key, sent_at) VALUES (?, ?)').bind(key, now.toISOString()).run();
	return r.meta.changes === 1;
}
