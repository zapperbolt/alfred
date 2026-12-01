// Alfred's own daily AI budget. The Workers AI free allowance (10,000 neurons
// a day, reset at 00:00 UTC; developers.cloudflare.com/workers-ai/platform/pricing,
// checked 2026-11-30) is shared with Trail on the same account, so Alfred keeps
// itself to half of it. Senate D20 sets the order things pause in.

export const FREE_DAILY_NEURONS = 10_000;
export const ALFRED_DAILY_NEURONS = FREE_DAILY_NEURONS / 2;
const LOW_AT = 0.7;
/** Coach replies pause first, so learnings and Ask keep priority (coach senate D6). */
const HALF_AT = 0.5;

export type AiState = 'ok' | 'half' | 'low' | 'out';
/** sort = extraction, clean = tidying an entry, extra = Ask, learnings, Generate now. */
export type AiUse = 'sort' | 'transcribe' | 'clean' | 'extra' | 'coach';

const key = (now: Date) => `ai:${now.toISOString().slice(0, 10)}`;

export async function usageToday(kv: KVNamespace, now: Date = new Date()): Promise<number> {
	return Number((await kv.get(key(now))) ?? '0');
}

// KV has no atomic add, so spends inside one Worker are applied one at a time
// (sorting and tidying finish together). Two separate requests can still race;
// at one person's scale that under-counts by a few neurons at most.
const queues = new WeakMap<KVNamespace, Promise<void>>();

export function recordUsage(kv: KVNamespace, neurons: number, now: Date = new Date()): Promise<void> {
	if (!(neurons > 0)) return Promise.resolve();
	const run = (queues.get(kv) ?? Promise.resolve()).then(async () => {
		const total = (await usageToday(kv, now)) + neurons;
		await kv.put(key(now), String(Math.round(total * 100) / 100), { expirationTtl: 2 * 86_400 });
	});
	queues.set(kv, run.catch(() => undefined));
	return run;
}

/** Called when Workers AI itself refuses for quota: nothing more today. */
export async function markQuotaHit(kv: KVNamespace, now: Date = new Date()): Promise<void> {
	const used = await usageToday(kv, now);
	if (used < ALFRED_DAILY_NEURONS) await recordUsage(kv, ALFRED_DAILY_NEURONS - used, now);
}

export async function aiState(kv: KVNamespace, now: Date = new Date()): Promise<AiState> {
	const used = await usageToday(kv, now);
	if (used >= ALFRED_DAILY_NEURONS) return 'out';
	if (used >= ALFRED_DAILY_NEURONS * LOW_AT) return 'low';
	if (used >= ALFRED_DAILY_NEURONS * HALF_AT) return 'half';
	return 'ok';
}

export function allowed(state: AiState, use: AiUse): boolean {
	if (use === 'sort' || use === 'transcribe') return state !== 'out';
	if (use === 'coach') return state === 'ok';
	return state === 'ok' || state === 'half';
}
