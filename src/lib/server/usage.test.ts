import { describe, expect, it } from 'vitest';
import { aiState, ALFRED_DAILY_NEURONS, allowed, markQuotaHit, recordUsage, usageToday } from './usage';
import { testKv } from './testdb';

const NOW = new Date('2026-11-30T10:00:00Z');

describe('AI usage guard', () => {
	it('is ok at zero, low at 70%, out at 100%', async () => {
		const kv = testKv();
		expect(await aiState(kv, NOW)).toBe('ok');
		await recordUsage(kv, ALFRED_DAILY_NEURONS * 0.7, NOW);
		expect(await aiState(kv, NOW)).toBe('low');
		await recordUsage(kv, ALFRED_DAILY_NEURONS * 0.3, NOW);
		expect(await aiState(kv, NOW)).toBe('out');
	});
	it('a new UTC day starts at zero', async () => {
		const kv = testKv();
		await recordUsage(kv, ALFRED_DAILY_NEURONS, NOW);
		expect(await usageToday(kv, new Date('2026-12-01T00:00:01Z'))).toBe(0);
	});
	it('a quota error marks the rest of the day as out', async () => {
		const kv = testKv();
		await markQuotaHit(kv, NOW);
		expect(await aiState(kv, NOW)).toBe('out');
	});
	it('what each state allows (senate D20)', () => {
		expect(allowed('ok', 'clean')).toBe(true);
		expect(allowed('low', 'clean')).toBe(false);
		expect(allowed('low', 'extra')).toBe(false);
		expect(allowed('low', 'sort')).toBe(true);
		expect(allowed('low', 'transcribe')).toBe(true);
		expect(allowed('out', 'sort')).toBe(false);
		expect(allowed('out', 'transcribe')).toBe(false);
	});
	it('coach replies pause first, at half the cap (coach senate D6)', async () => {
		const kv = testKv();
		await recordUsage(kv, ALFRED_DAILY_NEURONS * 0.5, NOW);
		expect(await aiState(kv, NOW)).toBe('half');
		expect(allowed('half', 'coach')).toBe(false);
		expect(allowed('half', 'extra')).toBe(true);
		expect(allowed('half', 'clean')).toBe(true);
		expect(allowed('ok', 'coach')).toBe(true);
		expect(allowed('low', 'coach')).toBe(false);
	});
	it('Alfred uses half of the 10,000 free daily neurons', () => {
		expect(ALFRED_DAILY_NEURONS).toBe(5000);
	});
});
