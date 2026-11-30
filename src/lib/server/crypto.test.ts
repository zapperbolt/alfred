import { describe, expect, it } from 'vitest';
import { checkPasscode, hashPasscode, timingSafeEqual } from './crypto';

describe('passcode hashing', () => {
	it('the right passcode checks out, a wrong one does not', async () => {
		const { hash, salt } = await hashPasscode('correct horse');
		expect(await checkPasscode('correct horse', hash, salt)).toBe(true);
		expect(await checkPasscode('correct hors', hash, salt)).toBe(false);
	});
	it('the same passcode gets a different salt and hash each time', async () => {
		const a = await hashPasscode('123456');
		const b = await hashPasscode('123456');
		expect(a.salt).not.toBe(b.salt);
		expect(a.hash).not.toBe(b.hash);
	});
	it('missing stored values never match', async () => {
		expect(await checkPasscode('x', null, null)).toBe(false);
	});
	it('timingSafeEqual', () => {
		expect(timingSafeEqual('abc', 'abc')).toBe(true);
		expect(timingSafeEqual('abc', 'abd')).toBe(false);
		expect(timingSafeEqual('abc', 'abcd')).toBe(false);
	});
});
