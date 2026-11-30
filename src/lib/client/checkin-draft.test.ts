// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { clearDraft, loadDraft, saveDraft, shouldAutoOpen } from './checkin-draft';

beforeEach(() => localStorage.clear());

describe('check-in draft', () => {
	it('round-trips and clears', () => {
		saveDraft('2026-11-30', { step: 2, answers: { day: 'long' }, mood: 4 });
		expect(loadDraft('2026-11-30')).toEqual({ step: 2, answers: { day: 'long' }, mood: 4 });
		clearDraft('2026-11-30');
		expect(loadDraft('2026-11-30')).toBeNull();
	});
	it('a broken or missing draft is just no draft', () => {
		localStorage.setItem('checkin:2026-11-30', '{nope');
		expect(loadDraft('2026-11-30')).toBeNull();
		expect(loadDraft('2026-12-01')).toBeNull();
	});
});

describe('shouldAutoOpen', () => {
	it('opens once per evening, only when due', () => {
		expect(shouldAutoOpen('not_yet', '2026-11-30')).toBe(false);
		expect(shouldAutoOpen('done', '2026-11-30')).toBe(false);
		expect(shouldAutoOpen('due', '2026-11-30')).toBe(true);
		expect(shouldAutoOpen('due', '2026-11-30')).toBe(false);
		expect(shouldAutoOpen('due', '2026-12-01')).toBe(true);
	});
	it('never throws when storage is unavailable', () => {
		const original = Storage.prototype.getItem;
		Storage.prototype.getItem = () => {
			throw new Error('blocked');
		};
		try {
			expect(() => shouldAutoOpen('due', '2026-11-30')).not.toThrow();
			expect(loadDraft('2026-11-30')).toBeNull();
		} finally {
			Storage.prototype.getItem = original;
		}
	});
});
