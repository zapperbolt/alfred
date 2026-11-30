import { fail, redirect } from '@sveltejs/kit';
import { checkPasscode } from '$lib/server/crypto';
import { getSettings } from '$lib/server/db';
import { clearFailures, isLockedOut, recordFailure, startSession } from '$lib/server/session';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, platform }) => {
	if (locals.authed) throw redirect(303, '/');
	const n = await platform?.env.DB.prepare('SELECT COUNT(*) AS n FROM passkeys').first<{ n: number }>();
	return { hasPasskey: (n?.n ?? 0) > 0 };
};

export const actions: Actions = {
	default: async ({ request, cookies, platform, getClientAddress }) => {
		const env = platform?.env;
		if (!env?.SESSION_SECRET) return fail(503, { error: 'Alfred is not configured yet.' });
		const ip = getClientAddress();
		if (await isLockedOut(env.KV, ip)) return fail(429, { error: 'Too many attempts. Try again in 15 minutes.' });
		const settings = await getSettings(env.DB);
		const passcode = String((await request.formData()).get('passcode') ?? '');
		if (!(await checkPasscode(passcode, settings.passcode_hash, settings.passcode_salt))) {
			await recordFailure(env.KV, ip);
			return fail(401, { error: 'Wrong passcode.' });
		}
		await clearFailures(env.KV, ip);
		await startSession(cookies, env.SESSION_SECRET, settings.session_epoch);
		throw redirect(303, '/');
	}
};
