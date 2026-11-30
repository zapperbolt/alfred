import { fail, redirect } from '@sveltejs/kit';
import { hashPasscode, timingSafeEqual } from '$lib/server/crypto';
import { getSettings, updateSettings } from '$lib/server/db';
import { clearFailures, isLockedOut, recordFailure, startSession } from '$lib/server/session';
import type { Actions } from './$types';

export const actions: Actions = {
	default: async ({ request, platform, cookies, getClientAddress }) => {
		const env = platform?.env;
		if (!env?.SESSION_SECRET || !env.SETUP_CODE) return fail(503, { error: 'Alfred is not configured yet.' });
		const ip = getClientAddress();
		if (await isLockedOut(env.KV, ip)) return fail(429, { error: 'Too many attempts. Try again in 15 minutes.' });
		const f = await request.formData();
		const passcode = String(f.get('passcode') ?? '');
		if (!timingSafeEqual(String(f.get('code') ?? ''), env.SETUP_CODE)) {
			await recordFailure(env.KV, ip);
			return fail(401, { error: 'That setup code is not right.' });
		}
		if (passcode.length < 6) return fail(400, { error: 'Choose a passcode of at least 6 characters.' });
		if (passcode !== String(f.get('confirm') ?? '')) return fail(400, { error: 'The two passcodes do not match.' });
		const settings = await getSettings(env.DB);
		if (settings.passcode_hash) throw redirect(303, '/login');
		const { hash, salt } = await hashPasscode(passcode);
		await updateSettings(env.DB, { passcode_hash: hash, passcode_salt: salt });
		await clearFailures(env.KV, ip);
		await startSession(cookies, env.SESSION_SECRET, settings.session_epoch);
		throw redirect(303, '/settings?passkey=1');
	}
};
