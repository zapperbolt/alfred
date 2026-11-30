import { describe, expect, it } from 'vitest';
import { addDays, daysBetween, isIsoDate, localHour, localWeekday, nowLocalLabel, startOfDayUtc, todayIn, weekStart } from './time';

describe('time in the owner timezone', () => {
	it('today flips at local midnight, not UTC', () => {
		expect(todayIn('Asia/Singapore', new Date('2026-11-30T15:50:00Z'))).toBe('2026-11-30'); // 23:50 SGT
		expect(todayIn('Asia/Singapore', new Date('2026-11-30T16:10:00Z'))).toBe('2026-12-01'); // 00:10 SGT
	});
	it('local hour and weekday', () => {
		expect(localHour('Asia/Singapore', new Date('2026-11-29T19:00:00Z'))).toBe(3);
		expect(localWeekday('Asia/Singapore', new Date('2026-11-29T19:00:00Z'))).toBe(1); // Monday 03:00 SGT
	});
	it('isIsoDate accepts only real calendar dates', () => {
		expect(isIsoDate('2026-02-30')).toBe(false);
		expect(isIsoDate('2026-02-28')).toBe(true);
		expect(isIsoDate('30/11/2026')).toBe(false);
		expect(isIsoDate(20261130)).toBe(false);
	});
	it('date arithmetic', () => {
		expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
		expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
		expect(weekStart('2026-12-06')).toBe('2026-11-30'); // Sunday → Monday
		expect(weekStart('2026-11-30')).toBe('2026-11-30');
		expect(daysBetween('2026-11-28', '2026-11-30')).toBe(2);
	});
	it('label for prompts', () => {
		expect(nowLocalLabel('Asia/Singapore', new Date('2026-11-30T01:15:00Z'))).toBe('Monday 2026-11-30 09:15');
	});
});

describe('startOfDayUtc', () => {
	it('is the UTC instant a local day begins, half-hour offsets and DST included', () => {
		expect(startOfDayUtc('2026-11-30', 'Asia/Singapore')).toBe('2026-11-29T16:00:00.000Z');
		expect(startOfDayUtc('2026-11-30', 'Asia/Kolkata')).toBe('2026-11-29T18:30:00.000Z');
		expect(startOfDayUtc('2026-11-30', 'America/St_Johns')).toBe('2026-11-30T03:30:00.000Z');
		expect(startOfDayUtc('2026-03-08', 'America/New_York')).toBe('2026-03-08T05:00:00.000Z'); // DST starts at 02:00
		expect(startOfDayUtc('2026-03-09', 'America/New_York')).toBe('2026-03-09T04:00:00.000Z');
		expect(startOfDayUtc('2026-11-30', 'UTC')).toBe('2026-11-30T00:00:00.000Z');
	});
});
