import { describe, expect, it } from 'vitest';
import { heatGrid } from './heatgrid';

describe('heatGrid', () => {
	it('12 week columns of 7, ending with this week, future days marked', () => {
		const g = heatGrid(['2026-11-30', '2026-11-18'], '2026-12-01', 12);
		expect(g).toHaveLength(12);
		expect(g.every((w) => w.length === 7)).toBe(true);
		expect(g[11][0].date).toBe('2026-11-30');
		expect(g[11][0].done).toBe(true);
		expect(g[11][1]).toMatchObject({ date: '2026-12-01', future: false });
		expect(g[11][2]).toMatchObject({ date: '2026-12-02', future: true });
		expect(g[10][2]).toMatchObject({ date: '2026-11-25' });
		expect(g.flat().filter((c) => c.done).map((c) => c.date)).toEqual(['2026-11-18', '2026-11-30']);
	});
});
