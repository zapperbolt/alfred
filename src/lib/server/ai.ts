// The only way Alfred talks to Workers AI. Every call checks the usage guard
// first and records what it spent after.
import { aiState, allowed, markQuotaHit, recordUsage, type AiUse } from './usage';

/** Minimal shape of the Workers AI binding, so tests can pass a fake. */
export interface AiRunner {
	run(model: string, input: Record<string, unknown>): Promise<unknown>;
}

// Neurons per million tokens, from the Workers AI pricing page (checked 2026-11-30).
export const CHAT_MODELS = [
	{ id: '@cf/meta/llama-3.3-70b-instruct-fp8-fast', label: 'Llama 3.3 70B (best)', inPerM: 26_668, outPerM: 204_805 },
	{ id: '@cf/google/gemma-4-26b-a4b-it', label: 'Gemma 4 26B (lighter)', inPerM: 9_091, outPerM: 27_273 },
	{ id: '@cf/qwen/qwen3-30b-a3b-fp8', label: 'Qwen3 30B (lighter)', inPerM: 4_625, outPerM: 30_475 }
] as const;

/** Sorting, learnings and Ask. At ~2,000 tokens in and 600 out a capture costs ~176 neurons: ~28 a day in Alfred's share. */
export const DEFAULT_CHAT_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
/** Tidying entries returns only a short edit list, so a lighter model is enough (senate D5; the golden set decides). */
export const CLEAN_MODEL = '@cf/google/gemma-4-26b-a4b-it';
export const WHISPER_MODEL = '@cf/openai/whisper-large-v3-turbo';
export const WHISPER_NEURONS_PER_MIN = 46.63;

type Fail<R extends string> = { ok: false; reason: R };

function price(model: string): { inPerM: number; outPerM: number } {
	return CHAT_MODELS.find((m) => m.id === model) ?? CHAT_MODELS[0];
}

function isQuotaError(e: unknown): boolean {
	const msg = e instanceof Error ? e.message : String(e);
	return /daily free allocation|neurons|quota|\b4006\b|\b429\b/i.test(msg);
}

async function spend(kv: KVNamespace, model: string, out: unknown, promptChars: number, now: Date) {
	const usage = (out as { usage?: { prompt_tokens?: number; completion_tokens?: number } } | null)?.usage;
	const response = (out as { response?: unknown } | null)?.response;
	const outChars = typeof response === 'string' ? response.length : JSON.stringify(response ?? '').length;
	const inTok = usage?.prompt_tokens ?? promptChars / 4;
	const outTok = usage?.completion_tokens ?? outChars / 4;
	const p = price(model);
	await recordUsage(kv, (inTok * p.inPerM + outTok * p.outPerM) / 1_000_000, now);
}

/** Pulls a JSON object out of what the model returned (object, or text around one). */
export function parseModelJson(out: unknown): unknown {
	let v: unknown = out;
	if (v && typeof v === 'object' && 'response' in v) v = (v as { response: unknown }).response;
	if (typeof v !== 'string') return v;
	const match = v.match(/\{[\s\S]*\}/);
	if (!match) return null;
	try {
		return JSON.parse(match[0]);
	} catch {
		return null;
	}
}

type Opts = { now?: Date; use?: AiUse; maxTokens?: number; retry?: boolean };

export async function runJson<T>(
	ai: AiRunner,
	kv: KVNamespace,
	model: string,
	system: string,
	user: string,
	schema: object,
	coerce: (v: unknown) => T | null,
	opts: Opts = {}
): Promise<{ ok: true; value: T } | Fail<'paused' | 'invalid' | 'error' | 'quota'>> {
	const now = opts.now ?? new Date();
	const attempts = opts.retry === false ? 1 : 2;
	for (let i = 0; i < attempts; i++) {
		if (!allowed(await aiState(kv, now), opts.use ?? 'sort')) return { ok: false, reason: 'paused' };
		let out: unknown;
		try {
			out = await ai.run(model, {
				messages: [
					{ role: 'system', content: system },
					{ role: 'user', content: user }
				],
				response_format: { type: 'json_schema', json_schema: schema },
				max_tokens: opts.maxTokens ?? 1500,
				temperature: 0
			});
		} catch (e) {
			if (isQuotaError(e)) {
				await markQuotaHit(kv, now);
				return { ok: false, reason: 'quota' };
			}
			return { ok: false, reason: 'error' };
		}
		await spend(kv, model, out, system.length + user.length, now);
		const value = coerce(parseModelJson(out));
		if (value !== null) return { ok: true, value };
	}
	return { ok: false, reason: 'invalid' };
}

export async function runText(
	ai: AiRunner,
	kv: KVNamespace,
	model: string,
	system: string,
	user: string,
	opts: Opts = {}
): Promise<{ ok: true; text: string } | Fail<'paused' | 'error' | 'quota'>> {
	const now = opts.now ?? new Date();
	if (!allowed(await aiState(kv, now), opts.use ?? 'extra')) return { ok: false, reason: 'paused' };
	try {
		const out = await ai.run(model, {
			messages: [
				{ role: 'system', content: system },
				{ role: 'user', content: user }
			],
			max_tokens: opts.maxTokens ?? 800,
			temperature: 0.2
		});
		await spend(kv, model, out, system.length + user.length, now);
		const text = (out as { response?: unknown } | null)?.response;
		return typeof text === 'string' ? { ok: true, text: text.trim() } : { ok: false, reason: 'error' };
	} catch (e) {
		if (isQuotaError(e)) {
			await markQuotaHit(kv, now);
			return { ok: false, reason: 'quota' };
		}
		return { ok: false, reason: 'error' };
	}
}

function toBase64(buf: ArrayBuffer): string {
	const bytes = new Uint8Array(buf);
	let s = '';
	for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
	return btoa(s);
}

/** Speech to text. Duration is estimated from size (~16 kB a second of compressed speech). */
export async function transcribe(ai: AiRunner, kv: KVNamespace, audio: ArrayBuffer, now: Date = new Date()): Promise<{ ok: true; text: string } | Fail<'paused' | 'error' | 'quota'>> {
	if (!allowed(await aiState(kv, now), 'transcribe')) return { ok: false, reason: 'paused' };
	try {
		const out = (await ai.run(WHISPER_MODEL, { audio: toBase64(audio) })) as { text?: unknown } | null;
		await recordUsage(kv, (audio.byteLength / 16_000 / 60) * WHISPER_NEURONS_PER_MIN, now);
		return typeof out?.text === 'string' ? { ok: true, text: out.text.trim() } : { ok: false, reason: 'error' };
	} catch (e) {
		if (isQuotaError(e)) {
			await markQuotaHit(kv, now);
			return { ok: false, reason: 'quota' };
		}
		return { ok: false, reason: 'error' };
	}
}
