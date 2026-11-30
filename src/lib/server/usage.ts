// Alfred's own daily AI budget. The Workers AI free allowance (10,000 neurons
// a day, reset at 00:00 UTC; developers.cloudflare.com/workers-ai/platform/pricing,
// checked 2026-11-30) is shared with Trail on the same account, so Alfred keeps
// itself to half of it. Senate D20 sets the order things pause in.

export const FREE_DAILY_NEURONS = 10_000;
export const ALFRED_DAILY_NEURONS = FREE_DAILY_NEURONS / 2;
const LOW_AT = 0.7;

export type AiState = 'ok' | 'low' | 'out';
/** sort = extraction, clean = tidying an entry, extra = Ask, learnings, Generate now. */
export type AiUse = 'sort' | 'transcribe' | 'clean' | 'extra';

const key = (now: Date) => `ai:${now.toISOString().slice(0, 10)}`;

export async function usageToday(kv: KVNamespace, now: Date = new Date()): Promise<number> {
	return Number((await kv.get(key(now))) ?? '0');
}

export async function recordUsage(kv: KVNamespace, neurons: number, now: Date = new Date()): Promise<void> {
	if (!(neurons > 0)) return;
	const total = (await usageToday(kv, now)) + neurons;
	await kv.put(key(now), String(Math.round(total * 100) / 100), { expirationTtl: 2 * 86_400 });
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
	return 'ok';
}

export function allowed(state: AiState, use: AiUse): boolean {
	if (use === 'sort' || use === 'transcribe') return state !== 'out';
	return state === 'ok';
}
