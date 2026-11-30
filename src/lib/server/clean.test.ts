import { describe, expect, it } from 'vitest';
import { applyEdits, mechanicalClean, passesGuard, titleFrom } from './clean';
import { GOLDEN } from './clean.fixtures';

describe('mechanicalClean (senate D2)', () => {
	it('drops fillers and stutters, fixes i, capitalises, ends the sentence', () => {
		expect(mechanicalClean('um so i i went to the gym, you know')).toBe('So I went to the gym.');
	});
	it('"like" is a real word here, not a filler', () => {
		expect(mechanicalClean('it was like amazing')).toBe('It was like amazing.');
	});
	it('keeps "had had" and "that that", which are grammatical', () => {
		expect(mechanicalClean('i had had enough. i know that that was wrong')).toBe('I had had enough. I know that that was wrong.');
	});
	it('keeps paragraphs, tidies spaces before punctuation', () => {
		expect(mechanicalClean('first thought .\n\nsecond   one !')).toBe('First thought.\n\nSecond one!');
	});
	it("i'm and i've become I'm and I've", () => {
		expect(mechanicalClean("i'm tired and i've had enough")).toBe("I'm tired and I've had enough.");
	});
	it('keeps single line breaks (check-in questions stay above their answers)', () => {
		expect(mechanicalClean('How did today go?\nlong but ok\n\nWhat went well?\nran 5k')).toBe('How did today go?\nLong but ok.\n\nWhat went well?\nRan 5k.');
	});
	it('leaves an entry that already ends in punctuation alone', () => {
		expect(mechanicalClean('Done?')).toBe('Done?');
	});
	it('"I mean it" is not a filler', () => {
		expect(mechanicalClean('i mean it this time')).toBe('I mean it this time.');
	});
});

describe('titleFrom', () => {
	it('is the first eight words, without trailing punctuation', () => {
		expect(titleFrom('Today was long, and I barely held it together at work.')).toBe('Today was long, and I barely held it');
		expect(titleFrom('Short one.')).toBe('Short one');
	});
});

describe('applyEdits (senate D3)', () => {
	const text = 'I recieve too much mail. I didnt sleep, 3 hours max. Priya was quite nice and she fucking laughed.';
	it('applies a real spelling fix', () => {
		const r = applyEdits(text, [{ from: 'recieve', to: 'receive', class: 'spelling' }]);
		expect(r.text).toContain('I receive too much mail.');
		expect(r.applied).toHaveLength(1);
	});
	it('rejects edits that change meaning, one by one, and keeps the good ones', () => {
		const r = applyEdits(text, [
			{ from: 'quite', to: 'quiet', class: 'spelling' },
			{ from: 'didnt', to: 'did', class: 'grammar' },
			{ from: '3', to: '13', class: 'spelling' },
			{ from: 'she', to: 'he', class: 'grammar' },
			{ from: 'Priya', to: 'Pria', class: 'spelling' },
			{ from: 'fucking laughed', to: 'laughed', class: 'filler' },
			{ from: 'I recieve too much mail today', to: 'I receive mail', class: 'grammar' },
			{ from: 'I', to: 'We', class: 'grammar' },
			{ from: 'nice', to: 'nice and happily', class: 'grammar' },
			{ from: 'recieve', to: 'receive', class: 'spelling' }
		]);
		expect(r.applied).toEqual([{ from: 'recieve', to: 'receive', class: 'spelling' }]);
		expect(r.rejected).toHaveLength(9);
		expect(r.text).toBe(text.replace('recieve', 'receive'));
	});
	it("fixes a missing apostrophe without touching the negation", () => {
		const r = applyEdits(text, [{ from: 'didnt', to: "didn't", class: 'spelling' }]);
		expect(r.text).toContain("I didn't sleep");
	});
	it('garbage edits never throw', () => {
		expect(applyEdits(text, 'garbage').applied).toEqual([]);
		expect(applyEdits(text, [null, 3, { from: 1 }]).applied).toEqual([]);
	});
	it('a from that is not in the text is rejected', () => {
		expect(applyEdits(text, [{ from: 'zebra', to: 'zebras', class: 'grammar' }]).applied).toEqual([]);
	});
	it('a grammar fix to a verb ending is allowed', () => {
		const r = applyEdits('She go to work early.', [{ from: 'She go', to: 'She goes', class: 'grammar' }]);
		expect(r.text).toBe('She goes to work early.');
	});
	it('only real word swaps count against the 95% budget; spelling, endings and punctuation are free', () => {
		const raw = 'we sat in a park and it felt wierd. a old man waved at a dog and the kid';
		expect(applyEdits(raw, [{ from: 'wierd', to: 'weird', class: 'spelling' }]).changedRatio).toBe(0);
		expect(applyEdits(raw, [{ from: 'park', to: 'park,', class: 'punctuation' }]).changedRatio).toBe(0);
		const three = applyEdits(raw, [
			{ from: 'in a park', to: 'in the park', class: 'grammar' },
			{ from: 'a old', to: 'an old', class: 'grammar' },
			{ from: 'at a dog', to: 'at the dog', class: 'grammar' }
		]);
		expect(three.applied).toHaveLength(3);
		expect(passesGuard(raw, three.text, three.applied)).toBe(false); // 3 swaps > budget of 2 for 19 words
		expect(passesGuard(raw, three.text, three.applied.slice(0, 2))).toBe(true);
	});
});

describe('passesGuard', () => {
	it('negations and numbers must survive', () => {
		expect(passesGuard('I did not go, 3 times.', 'I did go, 3 times.', [])).toBe(false);
		expect(passesGuard('I did not go, 3 times.', 'I did not go, 13 times.', [])).toBe(false);
		expect(passesGuard('I did not go, 3 times.', 'I did not go, 3 times.', [])).toBe(true);
	});
});

describe('golden cleanup set (senate D6)', () => {
	it('has at least 20 entries, including one that needs no edits', () => {
		expect(GOLDEN.length).toBeGreaterThanOrEqual(20);
		expect(GOLDEN.some((g) => g.allowed.length === 0)).toBe(true);
	});
	for (const g of GOLDEN) {
		it(`fixture "${g.id}" fits the rules`, () => {
			const r = applyEdits(mechanicalClean(g.raw), g.allowed);
			expect(r.rejected).toEqual([]);
			expect(r.text).toBe(g.expected);
			expect(passesGuard(g.raw, r.text, r.applied)).toBe(true);
		});
	}
});
