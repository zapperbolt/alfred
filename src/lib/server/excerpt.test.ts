import { describe, expect, it } from 'vitest';
import { excerpt } from './timeline';

describe('excerpt', () => {
	it('keeps the first sentence when it is short', () => {
		expect(excerpt('Long day at work but I got the report done. Felt tired.')).toBe('Long day at work but I got the report done.');
	});
	it('cuts a long sentence at a word, with an ellipsis', () => {
		const e = excerpt('Revision for the chemistry exam again and again and still behind on organic chemistry which is frustrating me a lot today');
		expect(e.endsWith('…')).toBe(true);
		expect(e.length).toBeLessThanOrEqual(81);
		expect(e).not.toMatch(/\s…$/);
		expect('Revision for the chemistry exam again and again and still behind on organic chemistry'.startsWith(e.slice(0, -1))).toBe(true);
	});
	it('handles line breaks and empty text', () => {
		expect(excerpt('First line\nsecond line')).toBe('First line');
		expect(excerpt('')).toBe('');
	});
});
