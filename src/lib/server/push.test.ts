import { describe, expect, it } from 'vitest';
import { b64url as B } from '$lib/b64url';
const b64url = B.encode;
const unb64url = B.decode;
import { encryptPayload, sendPush, subscribe, vapidJwt, vapidKeys } from './push';
import { testDb } from './testdb';

// RFC 8291, Appendix A.
const A = {
	plaintext: 'When I grow up, I want to be a watermelon',
	asPrivate: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
	asPublic: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
	uaPublic: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
	salt: 'DGv6ra1nlYgDCS1FRnbzlw',
	auth: 'BTBZMqHH6r4Tts7J_aSIgg',
	body: 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN'
};

describe('web push encryption', () => {
	it('matches the RFC 8291 example byte for byte', async () => {
		const pub = unb64url(A.asPublic);
		const jwk = { kty: 'EC', crv: 'P-256', d: A.asPrivate, x: b64url(pub.slice(1, 33)), y: b64url(pub.slice(33, 65)) };
		const asKey = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
		const body = await encryptPayload(new TextEncoder().encode(A.plaintext), A.uaPublic, A.auth, { privateKey: asKey, publicRaw: pub }, unb64url(A.salt));
		expect(b64url(body)).toBe(A.body);
	});
	it('uses a fresh key and salt each time', async () => {
		const a = await encryptPayload(new TextEncoder().encode('x'), A.uaPublic, A.auth);
		const b = await encryptPayload(new TextEncoder().encode('x'), A.uaPublic, A.auth);
		expect(b64url(a)).not.toBe(b64url(b));
	});
});

describe('VAPID', () => {
	it('makes one key pair and keeps it', async () => {
		const db = testDb();
		const a = await vapidKeys(db);
		const b = await vapidKeys(db);
		expect(a.publicKey).toBe(b.publicKey);
		expect(unb64url(a.publicKey)).toHaveLength(65);
	});
	it('signs a JWT the public key verifies', async () => {
		const db = testDb();
		const keys = await vapidKeys(db);
		const jwt = await vapidJwt(keys, 'https://web.push.apple.com', 1_800_000_000);
		const [h, p, s] = jwt.split('.');
		expect(JSON.parse(new TextDecoder().decode(unb64url(p)))).toMatchObject({ aud: 'https://web.push.apple.com', exp: 1_800_000_000, sub: 'https://alfred.trail.gripe' });
		const pub = await crypto.subtle.importKey('raw', unb64url(keys.publicKey), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
		expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, unb64url(s), new TextEncoder().encode(`${h}.${p}`))).toBe(true);
	});
});

describe('sendPush', () => {
	it('sends to every device and forgets ones that are gone', async () => {
		const db = testDb();
		const at = new Date().toISOString();
		await db.prepare('INSERT INTO push_subscriptions (endpoint, p256dh, auth, created_at) VALUES (?, ?, ?, ?)').bind('https://push.example/ok', A.uaPublic, A.auth, at).run();
		await db.prepare('INSERT INTO push_subscriptions (endpoint, p256dh, auth, created_at) VALUES (?, ?, ?, ?)').bind('https://push.example/gone', A.uaPublic, A.auth, at).run();
		const seen: { url: string; headers: Headers }[] = [];
		const fetcher = async (url: string, init: RequestInit) => {
			seen.push({ url, headers: new Headers(init.headers) });
			return new Response(null, { status: url.endsWith('gone') ? 410 : 201 });
		};
		const n = await sendPush(db, { title: 'Alfred', body: 'Hi', url: '/' }, fetcher as typeof fetch);
		expect(n).toBe(1);
		expect(seen[0].headers.get('content-encoding')).toBe('aes128gcm');
		expect(seen[0].headers.get('authorization')).toMatch(/^vapid t=.+, k=.+$/);
		expect((await db.prepare('SELECT endpoint FROM push_subscriptions').all()).results).toEqual([{ endpoint: 'https://push.example/ok' }]);
	});
});

describe('subscribe', () => {
	const keys = { p256dh: A.uaPublic, auth: A.auth };
	it('accepts the real push services over https', async () => {
		const db = testDb();
		for (const endpoint of [
			'https://fcm.googleapis.com/fcm/send/abc',
			'https://web.push.apple.com/QGx',
			'https://updates.push.services.mozilla.com/wpush/v2/x',
			'https://wns2-par02p.notify.windows.com/w/?token=x'
		])
			expect(await subscribe(db, { endpoint, keys })).toBe(true);
	});
	it('refuses anything the Worker should not POST to', async () => {
		const db = testDb();
		for (const endpoint of [
			'http://fcm.googleapis.com/fcm/send/abc',
			'https://169.254.169.254/latest',
			'https://localhost/x',
			'https://evil.example/push',
			'https://fcm.googleapis.com.evil.example/x',
			'https://user:pw@fcm.googleapis.com/x',
			'https://fcm.googleapis.com:8443/x'
		])
			expect(await subscribe(db, { endpoint, keys })).toBe(false);
		expect(await subscribe(db, { endpoint: 'https://fcm.googleapis.com/x', keys: { p256dh: 'short', auth: A.auth } })).toBe(false);
		expect(await subscribe(db, { endpoint: 'https://fcm.googleapis.com/x', keys: { p256dh: A.uaPublic, auth: 'x' } })).toBe(false);
		expect((await db.prepare('SELECT COUNT(*) AS n FROM push_subscriptions').first<{ n: number }>())!.n).toBe(0);
	});
	it('never follows a redirect from a push service', async () => {
		const db = testDb();
		await subscribe(db, { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys });
		let redirect: RequestRedirect | undefined;
		await sendPush(db, { title: 'a', body: 'b', url: '/' }, (async (_u: string, init: RequestInit) => ((redirect = init.redirect), new Response(null, { status: 201 }))) as typeof fetch);
		expect(redirect).toBe('manual');
	});
});
