import { describe, expect, it } from 'vitest';
import { backOnIt, consistency, dueOn, parseSchedule } from './habit-schedule';

describe('parseSchedule', () => {
	it('reads every day as daily', () => {
		expect(parseSchedule('every day')).toEqual({ schedule: 'daily', days: [], per_week: 7 });
		expect(parseSchedule('every morning')).toEqual({ schedule: 'daily', days: [], per_week: 7 });
		expect(parseSchedule(null)).toEqual({ schedule: 'daily', days: [], per_week: 7 });
	});
	it('reads named weekdays as set days', () => {
		expect(parseSchedule('Mon, Wed and Fri')).toEqual({ schedule: 'days', days: [1, 3, 5], per_week: 3 });
		expect(parseSchedule('on mondays and thursdays')).toEqual({ schedule: 'days', days: [1, 4], per_week: 2 });
		expect(parseSchedule('weekdays')).toEqual({ schedule: 'days', days: [1, 2, 3, 4, 5], per_week: 5 });
		expect(parseSchedule('weekends')).toEqual({ schedule: 'days', days: [0, 6], per_week: 2 });
	});
	it('reads a count as weekly', () => {
		expect(parseSchedule('three times a week')).toEqual({ schedule: 'weekly', days: [], per_week: 3 });
		expect(parseSchedule('4x a week')).toEqual({ schedule: 'weekly', days: [], per_week: 4 });
		expect(parseSchedule('once a week')).toEqual({ schedule: 'weekly', days: [], per_week: 1 });
		expect(parseSchedule('twice weekly')).toEqual({ schedule: 'weekly', days: [], per_week: 2 });
	});
});

describe('dueOn', () => {
	// 2026-11-30 is a Monday.
	it('daily is due every day', () => expect(dueOn({ schedule: 'daily', days: [], target_per_week: 7 }, '2026-12-01', 0)).toBe(true));
	it('set days are due only on those days', () => {
		const h = { schedule: 'days' as const, days: [1, 3], target_per_week: 2 };
		expect(dueOn(h, '2026-11-30', 0)).toBe(true);
		expect(dueOn(h, '2026-12-01', 0)).toBe(false);
	});
	it('weekly is due until the week is met', () => {
		const h = { schedule: 'weekly' as const, days: [], target_per_week: 3 };
		expect(dueOn(h, '2026-12-02', 2)).toBe(true);
		expect(dueOn(h, '2026-12-02', 3)).toBe(false);
	});
});

describe('consistency', () => {
	const daily = { schedule: 'daily' as const, days: [], target_per_week: 7, created_at: '2026-10-01T00:00:00Z' };
	it('is the share of scheduled days done in the last 28, not counting today until it is done', () => {
		const logs = new Set(['2026-11-29', '2026-11-28', '2026-11-27', '2026-11-20']);
		// window 2026-11-02 .. 2026-11-29 = 28 days, 4 done
		expect(consistency(daily, logs, '2026-11-30')).toBe(14);
		logs.add('2026-11-30');
		// today done: window 2026-11-03 .. 2026-11-30 = 28 days, 5 done
		expect(consistency(daily, logs, '2026-11-30')).toBe(18);
	});
	it('only counts days since the habit began', () => {
		const h = { ...daily, created_at: '2026-11-26T10:00:00Z' };
		expect(consistency(h, new Set(['2026-11-26', '2026-11-27', '2026-11-29']), '2026-11-30')).toBe(75);
	});
	it('is null with fewer than three scheduled days to judge', () => {
		expect(consistency({ ...daily, created_at: '2026-11-29T10:00:00Z' }, new Set(), '2026-11-30')).toBeNull();
	});
	it('counts set days only on those days', () => {
		const h = { schedule: 'days' as const, days: [1], target_per_week: 1, created_at: '2026-11-01T00:00:00Z' };
		// Mondays before today in the window: 11-02, 11-09, 11-16, 11-23 → 2 done
		expect(consistency(h, new Set(['2026-11-09', '2026-11-23', '2026-11-24']), '2026-11-30')).toBe(50);
	});
	it('counts weekly habits by finished weeks, never more than the target', () => {
		const h = { schedule: 'weekly' as const, days: [], target_per_week: 2, created_at: '2026-10-01T00:00:00Z' };
		// last 4 finished weeks: 11-02, 11-09, 11-16, 11-23 → 2, 1, 0, 3(capped 2) = 5 of 8
		const logs = new Set(['2026-11-03', '2026-11-05', '2026-11-10', '2026-11-23', '2026-11-25', '2026-11-27']);
		expect(consistency(h, logs, '2026-11-30')).toBe(63);
	});
});

describe('backOnIt', () => {
	const daily = { schedule: 'daily' as const, days: [], target_per_week: 7 };
	it('is true when today is done after two or more missed days', () => {
		expect(backOnIt(daily, new Set(['2026-11-30', '2026-11-26']), '2026-11-30')).toBe(true);
	});
	it('is false on an unbroken run or a single slip', () => {
		expect(backOnIt(daily, new Set(['2026-11-30', '2026-11-29']), '2026-11-30')).toBe(false);
		expect(backOnIt(daily, new Set(['2026-11-30', '2026-11-28']), '2026-11-30')).toBe(false);
	});
	it('is false when today is not done', () => {
		expect(backOnIt(daily, new Set(['2026-11-26']), '2026-11-30')).toBe(false);
	});
});
