import { error, json, redirect, type Handle } from '@sveltejs/kit';
import { isPublicPath } from '$lib/server/auth';
import { getSettings } from '$lib/server/db';
import { SESSION_COOKIE, SESSION_DAYS, startSession, verifySession } from '$lib/server/session';

export const handle: Handle = async ({ event, resolve }) => {
	const env = event.platform?.env;
	const path = event.url.pathname;
	const settings = env ? await getSettings(env.DB) : null;
	const isSetUp = !!settings?.passcode_hash;
	const session = env && settings ? await verifySession(env.SESSION_SECRET, event.cookies.get(SESSION_COOKIE), settings.session_epoch) : null;
	event.locals.authed = !!session && isSetUp;

	if (/^\/setup\/?$/.test(path) && isSetUp) throw error(404, 'Not found');
	if (!isPublicPath(path) && !event.locals.authed) {
		if (path.startsWith('/api/')) return json({ error: 'Signed out' }, { status: 401 });
		throw redirect(303, isSetUp ? '/login' : '/setup');
	}

	if (session && env && settings) {
		// Renew about weekly, so a phone that keeps using Alfred is never signed out.
		const age = SESSION_DAYS * 86_400 - (session.exp - Date.now() / 1000);
		if (age > 7 * 86_400) await startSession(event.cookies, env.SESSION_SECRET, settings.session_epoch);
	}

	const response = await resolve(event);
	// Journal text: never let a shared cache or the back/forward cache keep pages.
	if (!isPublicPath(path)) response.headers.set('cache-control', 'private, no-store');
	response.headers.set('referrer-policy', 'same-origin');
	response.headers.set('x-content-type-options', 'nosniff');
	// Alfred is never shown inside another site's frame (clickjacking).
	response.headers.set('x-frame-options', 'DENY');
	return response;
};
