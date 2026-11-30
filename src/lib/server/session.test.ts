import { describe, expect, it } from 'vitest';
import { createSession, SESSION_DAYS, verifySession } from './session';

const SECRET = 'test-secret';
const NOW = Date.parse('2026-11-30T00:00:00Z');

describe('session cookie', () => {
	it('verifies with the same secret and epoch', async () => {
		const t = await createSession(SECRET, 1, NOW);
		expect(await verifySession(SECRET, t, 1, NOW)).not.toBeNull();
	});
	it('a bumped epoch signs every device out', async () => {
		const t = await createSession(SECRET, 1, NOW);
		expect(await verifySession(SECRET, t, 2, NOW)).toBeNull();
	});
	it('expires after SESSION_DAYS', async () => {
		const t = await createSession(SECRET, 1, NOW);
		expect(SESSION_DAYS).toBe(90);
		expect(await verifySession(SECRET, t, 1, NOW + 91 * 86_400_000)).toBeNull();
	});
	it('rejects tampering, other secrets and missing tokens', async () => {
		const t = await createSession(SECRET, 1, NOW);
		expect(await verifySession(SECRET, t.slice(0, -1) + (t.endsWith('0') ? '1' : '0'), 1, NOW)).toBeNull();
		expect(await verifySession('other', t, 1, NOW)).toBeNull();
		expect(await verifySession(SECRET, undefined, 1, NOW)).toBeNull();
		expect(await verifySession(SECRET, 'garbage', 1, NOW)).toBeNull();
	});
});
