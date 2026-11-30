import { error, json } from '@sveltejs/kit';
import { getSettings } from '$lib/server/db';
import { newChallenge, readClientData, useChallenge, verifyAssertion, type StoredPasskey } from '$lib/server/passkey';
import { clearFailures, isLockedOut, recordFailure, startSession } from '$lib/server/session';
import type { RequestHandler } from './$types';

/** What the browser needs to ask the device for a sign-in. */
export const GET: RequestHandler = async ({ platform, url }) => {
	const env = platform!.env;
	const keys = await env.DB.prepare('SELECT id FROM passkeys').all<{ id: string }>();
	if (keys.results.length === 0) throw error(404, 'No passkey has been added.');
	return json({ challenge: await newChallenge(env.KV), rpId: url.hostname, ids: keys.results.map((k) => k.id) });
};

/** Checks the device's answer and, when it holds, starts a session. */
export const POST: RequestHandler = async ({ request, platform, url, cookies, getClientAddress }) => {
	const env = platform!.env;
	if (!env.SESSION_SECRET) throw error(503, 'Alfred is not configured yet.');
	const ip = getClientAddress();
	if (await isLockedOut(env.KV, ip)) throw error(429, 'Too many attempts. Try again in 15 minutes.');
	const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
	const text = (k: string) => (typeof body?.[k] === 'string' ? (body[k] as string) : '');
	const key = await env.DB.prepare('SELECT id, public_key, counter FROM passkeys WHERE id = ?').bind(text('id')).first<StoredPasskey>();
	const client = readClientData(text('clientDataJSON'), 'webauthn.get', url.origin);
	const counter =
		key && client && (await useChallenge(env.KV, client.challenge))
			? await verifyAssertion(key, { clientDataJSON: text('clientDataJSON'), authenticatorData: text('authenticatorData'), signature: text('signature') }, url.hostname)
			: null;
	if (!key || counter === null) {
		await recordFailure(env.KV, ip);
		throw error(401, 'That did not work. Use your passcode.');
	}
	await env.DB.prepare('UPDATE passkeys SET counter = ? WHERE id = ?').bind(counter, key.id).run();
	await clearFailures(env.KV, ip);
	await startSession(cookies, env.SESSION_SECRET, (await getSettings(env.DB)).session_epoch);
	return json({ ok: true });
};
