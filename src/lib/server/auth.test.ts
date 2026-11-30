import { describe, expect, it } from 'vitest';
import { isPublicPath } from './auth';

describe('which paths need no session', () => {
	it('sign-in, setup and the PWA shell are public', () => {
		for (const p of ['/login', '/login/', '/login/passkey', '/setup', '/manifest.webmanifest', '/service-worker.js', '/icon-192.png', '/icon.svg', '/apple-touch-icon.png', '/favicon.ico'])
			expect(isPublicPath(p), p).toBe(true);
	});
	it('everything else needs a session', () => {
		for (const p of ['/', '/api/captures', '/journal', '/login/../api/export', '/settings/passkey', '/loginx', '/setupx'])
			expect(isPublicPath(p), p).toBe(false);
	});
});
