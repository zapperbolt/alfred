import { addDays, weekStart } from './time';

export type HeatCell = { date: string; done: boolean; future: boolean };

/** Columns are weeks (Monday to Sunday); the last column is this week. */
export function heatGrid(logDates: string[], today: string, weeks = 12): HeatCell[][] {
	const done = new Set(logDates);
	const first = addDays(weekStart(today), -7 * (weeks - 1));
	return Array.from({ length: weeks }, (_, w) =>
		Array.from({ length: 7 }, (_, d) => {
			const date = addDays(first, w * 7 + d);
			return { date, done: done.has(date), future: date > today };
		})
	);
}
