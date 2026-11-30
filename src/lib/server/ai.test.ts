import { describe, expect, it } from 'vitest';
import { runJson, runText, transcribe, type AiRunner } from './ai';
import { ALFRED_DAILY_NEURONS, aiState, recordUsage, usageToday } from './usage';
import { testKv } from './testdb';

const NOW = new Date('2026-11-30T10:00:00Z');
const coerce = (v: unknown) => (v && typeof v === 'object' && 'a' in v ? (v as { a: number }) : null);

function fakeAi(...responses: unknown[]): AiRunner & { calls: Record<string, unknown>[] } {
	const calls: Record<string, unknown>[] = [];
	return {
		calls,
		async run(_model, input) {
			calls.push(input);
			const r = responses[Math.min(calls.length - 1, responses.length - 1)];
			if (r instanceof Error) throw r;
			return r;
		}
	};
}

describe('runJson', () => {
	it('accepts a JSON string response or an object response', async () => {
		expect(await runJson(fakeAi({ response: 'Sure: {"a":1}' }), testKv(), 'm', 'sys', 'user', {}, coerce, { now: NOW })).toEqual({ ok: true, value: { a: 1 } });
		expect(await runJson(fakeAi({ response: { a: 2 } }), testKv(), 'm', 'sys', 'user', {}, coerce, { now: NOW })).toEqual({ ok: true, value: { a: 2 } });
	});
	it('retries once on output that does not coerce, then gives up', async () => {
		const ai = fakeAi({ response: 'nope' }, { response: '{"a":3}' });
		expect(await runJson(ai, testKv(), 'm', 's', 'u', {}, coerce, { now: NOW })).toEqual({ ok: true, value: { a: 3 } });
		const bad = fakeAi({ response: 'nope' });
		expect(await runJson(bad, testKv(), 'm', 's', 'u', {}, coerce, { now: NOW })).toEqual({ ok: false, reason: 'invalid' });
		expect(bad.calls).toHaveLength(2);
	});
	it('does not retry when retry is off', async () => {
		const ai = fakeAi({ response: 'nope' });
		expect(await runJson(ai, testKv(), 'm', 's', 'u', {}, coerce, { now: NOW, retry: false })).toEqual({ ok: false, reason: 'invalid' });
		expect(ai.calls).toHaveLength(1);
	});
	it('returns paused without calling the AI when the use is not allowed', async () => {
		const kv = testKv();
		await recordUsage(kv, ALFRED_DAILY_NEURONS, NOW);
		const ai = fakeAi({ response: '{"a":1}' });
		expect(await runJson(ai, kv, 'm', 's', 'u', {}, coerce, { now: NOW, use: 'sort' })).toEqual({ ok: false, reason: 'paused' });
		expect(ai.calls).toHaveLength(0);
	});
	it('a quota error returns quota and marks the day out', async () => {
		const kv = testKv();
		const ai = fakeAi(new Error('4006: you have used up your daily free allocation of 10,000 neurons'));
		expect(await runJson(ai, kv, 'm', 's', 'u', {}, coerce, { now: NOW })).toEqual({ ok: false, reason: 'quota' });
		expect(await aiState(kv, NOW)).toBe('out');
	});
	it('a call that never answers times out as an error instead of hanging', async () => {
		const hang: AiRunner = { run: () => new Promise(() => {}) };
		expect(await runJson(hang, testKv(), 'm', 's', 'u', {}, coerce, { now: NOW, timeoutMs: 20 })).toEqual({ ok: false, reason: 'error' });
		expect(await runText(hang, testKv(), 'm', 's', 'u', { now: NOW, timeoutMs: 20 })).toEqual({ ok: false, reason: 'error' });
	});
	it('reads the chat-completions shape newer models return, including a ```json fence', async () => {
		const out = { choices: [{ message: { content: '```json\n{"a":4}\n```' } }], usage: { prompt_tokens: 50, completion_tokens: 135, neurons: 4.1 } };
		expect(await runJson(fakeAi(out), testKv(), 'm', 's', 'u', {}, coerce, { now: NOW })).toEqual({ ok: true, value: { a: 4 } });
		expect(await runText(fakeAi({ choices: [{ message: { content: ' hi ' } }] }), testKv(), 'm', 's', 'u', { now: NOW })).toEqual({ ok: true, text: 'hi' });
	});
	it('uses the neurons a model reports when it reports them', async () => {
		const kv = testKv();
		await runJson(fakeAi({ choices: [{ message: { content: '{"a":1}' } }], usage: { prompt_tokens: 1_000_000, completion_tokens: 0, neurons: 4.5 } }), kv, 'm', 's', 'u', {}, coerce, { now: NOW });
		expect(await usageToday(kv, NOW)).toBeCloseTo(4.5, 1);
	});
	it('records usage from reported tokens', async () => {
		const kv = testKv();
		await runJson(fakeAi({ response: '{"a":1}', usage: { prompt_tokens: 1_000_000, completion_tokens: 0 } }), kv, '@cf/meta/llama-3.3-70b-instruct-fp8-fast', 's', 'u', {}, coerce, { now: NOW });
		expect(await usageToday(kv, NOW)).toBeCloseTo(26668, 0);
	});
	it('sends the schema and the entry as messages', async () => {
		const ai = fakeAi({ response: '{"a":1}' });
		await runJson(ai, testKv(), 'm', 'SYSTEM', 'USER', { type: 'object' }, coerce, { now: NOW });
		expect(ai.calls[0]).toMatchObject({
			messages: [
				{ role: 'system', content: 'SYSTEM' },
				{ role: 'user', content: 'USER' }
			],
			response_format: { type: 'json_schema', json_schema: { type: 'object' } }
		});
	});
});

describe('runText and transcribe', () => {
	it('runText returns the text', async () => {
		expect(await runText(fakeAi({ response: 'hello' }), testKv(), 'm', 's', 'u', { now: NOW })).toEqual({ ok: true, text: 'hello' });
	});
	it('transcribe returns the words and records usage', async () => {
		const kv = testKv();
		const r = await transcribe(fakeAi({ text: ' hi there ' }), kv, new Uint8Array(16_000 * 60).buffer, NOW);
		expect(r).toEqual({ ok: true, text: 'hi there' });
		expect(await usageToday(kv, NOW)).toBeGreaterThan(40);
	});
	it('transcribe pauses when out', async () => {
		const kv = testKv();
		await recordUsage(kv, ALFRED_DAILY_NEURONS, NOW);
		expect(await transcribe(fakeAi({ text: 'x' }), kv, new ArrayBuffer(10), NOW)).toEqual({ ok: false, reason: 'paused' });
	});
});
