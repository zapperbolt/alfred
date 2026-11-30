import { describe, expect, it } from 'vitest';
import { monthLabel, quickDates, shiftMonth } from './dates';

describe('quick dates', () => {
	it('from a Monday: tomorrow and the coming Saturday', () => {
		expect(quickDates('2026-11-30')).toEqual({ today: '2026-11-30', tomorrow: '2026-12-01', weekend: '2026-12-05' });
	});
	it('on a weekend, "weekend" is today', () => {
		expect(quickDates('2026-12-06').weekend).toBe('2026-12-06');
		expect(quickDates('2026-12-05').weekend).toBe('2026-12-05');
	});
});

describe('months', () => {
	it('shift across years and label nicely', () => {
		expect(shiftMonth('2026-12', 1)).toBe('2027-01');
		expect(shiftMonth('2026-01', -1)).toBe('2025-12');
		expect(monthLabel('2026-11')).toBe('November 2026');
	});
});
