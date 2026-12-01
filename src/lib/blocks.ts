// The day schedule (coach senate D16–D22), shared by the server and the page.
// Times are minutes from local midnight; nothing here needs AI.

export type BlockCategory = { id: string; label: string; colour: string };

/** Six fixed categories with a legend; the owner names the blocks, not the colours. */
export const CATEGORIES: BlockCategory[] = [
	{ id: 'health', label: 'Health', colour: '#5f9e6e' },
	{ id: 'study', label: 'Study', colour: '#5b7fbf' },
	{ id: 'work', label: 'Work', colour: '#b07a3b' },
	{ id: 'people', label: 'People', colour: '#c06a8a' },
	{ id: 'rest', label: 'Rest', colour: '#8a7fb5' },
	{ id: 'other', label: 'Other', colour: '#8c8579' }
];
export const categoryOf = (id: string | null | undefined) => CATEGORIES.find((c) => c.id === id) ?? CATEGORIES[CATEGORIES.length - 1];

type Timed = { id: string; start_min: number; end_min: number; done?: boolean };

/**
 * "Push the rest" (D19): the chosen block and every later one not done move by
 * `minutes`, keeping their length, never past midnight. Returns only the moves.
 */
export function shiftPlan<T extends Timed>(blocks: T[], fromId: string, minutes: number): { id: string; start_min: number; end_min: number }[] {
	const from = blocks.find((b) => b.id === fromId);
	if (!from) return [];
	return blocks
		.filter((b) => b.id === fromId || (!b.done && b.start_min >= from.start_min))
		.sort((a, b) => a.start_min - b.start_min || a.id.localeCompare(b.id))
		.map((b) => {
			const len = b.end_min - b.start_min;
			const start = Math.max(0, Math.min(b.start_min + minutes, 1440 - len));
			return { id: b.id, start_min: start, end_min: start + len };
		})
		.filter((m) => m.start_min !== blocks.find((b) => b.id === m.id)!.start_min);
}

/** What's on now and what's next, for Today (D22). */
export function nowNext<T extends Timed>(blocks: T[], minute: number): { now: T | null; next: T | null } {
	const sorted = [...blocks].sort((a, b) => a.start_min - b.start_min);
	return { now: sorted.find((b) => b.start_min <= minute && minute < b.end_min) ?? null, next: sorted.find((b) => b.start_min > minute) ?? null };
}

export const clock = (min: number) => `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
