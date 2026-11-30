import { addDays } from './time';

/** Today, tomorrow, and the weekend (the coming Saturday, or today on a weekend). */
export function quickDates(today: string): { today: string; tomorrow: string; weekend: string } {
	const dow = new Date(`${today}T12:00:00Z`).getUTCDay();
	return { today, tomorrow: addDays(today, 1), weekend: dow === 0 || dow === 6 ? today : addDays(today, 6 - dow) };
}

export function shiftMonth(month: string, n: number): string {
	const [y, m] = month.split('-').map(Number);
	const d = new Date(Date.UTC(y, m - 1 + n, 1, 12));
	return d.toISOString().slice(0, 7);
}

export function monthLabel(month: string): string {
	return new Date(`${month}-01T12:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

/** "Mon 30 Nov" */
export function shortDate(date: string): string {
	return new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
}
