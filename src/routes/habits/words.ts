// Small shared words for the habit screens.

/** Monday-first order of weekday numbers (0 = Sunday). */
export const WEEK = [1, 2, 3, 4, 5, 6, 0] as const;
export const LETTER: Record<number, string> = { 0: 'S', 1: 'M', 2: 'T', 3: 'W', 4: 'T', 5: 'F', 6: 'S' };
export const NAME: Record<number, string> = { 0: 'Sunday', 1: 'Monday', 2: 'Tuesday', 3: 'Wednesday', 4: 'Thursday', 5: 'Friday', 6: 'Saturday' };
const SHORT: Record<number, string> = { 0: 'Sun', 1: 'Mon', 2: 'Tue', 3: 'Wed', 4: 'Thu', 5: 'Fri', 6: 'Sat' };

/** "Mon · Wed · Fri", Monday first. */
export function dayList(days: number[]): string {
	if (days.length === 7) return 'Every day';
	const set = new Set(days);
	if (set.size === 5 && [1, 2, 3, 4, 5].every((d) => set.has(d))) return 'Weekdays';
	if (set.size === 2 && set.has(0) && set.has(6)) return 'Weekends';
	return WEEK.filter((d) => set.has(d))
		.map((d) => SHORT[d])
		.join(' · ');
}

export const SCHEDULES = [
	{ id: 'daily', label: 'Every day' },
	{ id: 'days', label: 'Set days' },
	{ id: 'weekly', label: 'Times a week' }
];
export const TIMES = [
	{ id: 'morning', label: 'Morning' },
	{ id: 'anytime', label: 'Anytime' },
	{ id: 'evening', label: 'Evening' }
];

/** 7.5 → "7.5", 2000 → "2,000". */
export const fmt = (n: number) => n.toLocaleString('en-GB', { maximumFractionDigits: 2 });

/** "pick at least one day" → "Pick at least one day." */
export const sentence = (s: string) => {
	const t = s.charAt(0).toUpperCase() + s.slice(1);
	return /[.!?]$/.test(t) ? t : `${t}.`;
};

/** A typed number, or null when empty; undefined when it is not a number. */
export function readNumber(raw: string): number | null | undefined {
	const s = raw.trim().replace(',', '.');
	if (!s) return null;
	const n = Number(s);
	return Number.isFinite(n) ? n : undefined;
}

const CURRENCY = /^(\$|S\$|US\$|A\$|£|€|¥|₹|₩|RM|Rp|฿|₱|HK\$|NZ\$)$/i;

/** 820 with "$" → "$820"; 72 with "kg" → "72 kg"; no unit → "72". */
export function withUnit(n: number, unit: string | null | undefined): string {
	const u = unit?.trim();
	if (!u) return fmt(n);
	return CURRENCY.test(u) ? `${u}${fmt(n)}` : `${fmt(n)} ${u}`;
}
