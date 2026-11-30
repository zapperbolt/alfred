import { describe, expect, it } from 'vitest';
import { testKv } from '$lib/server/testdb';
import { POST } from './+server';

function call(contentType: string, body: BodyInit, ai = { run: async () => ({ text: 'hello' }) }) {
	const request = new Request('https://alfred.trail.gripe/api/transcribe', { method: 'POST', headers: { 'content-type': contentType }, body });
	// Only the parts of the event the handler reads.
	return POST({ request, platform: { env: { AI: ai, KV: testKv() } } } as unknown as Parameters<typeof POST>[0]);
}

describe('POST /api/transcribe', () => {
	it('accepts Safari audio (audio/mp4)', async () => {
		const res = await call('audio/mp4', new Uint8Array(2000));
		expect(res.status).toBe(200);
		expect(await res.json()).toEqual({ text: 'hello' });
	});
	it('accepts webm with a codec parameter', async () => {
		expect((await call('audio/webm;codecs=opus', new Uint8Array(2000))).status).toBe(200);
	});
	it('refuses things that are not audio', async () => {
		expect((await call('text/plain', 'hi')).status).toBe(415);
	});
	it('refuses more than one 5-minute segment of audio at once (free-plan memory and CPU)', async () => {
		expect((await call('audio/mp4', new Uint8Array(9 * 1024 * 1024))).status).toBe(413);
		expect((await call('audio/mp4', new Uint8Array(4 * 1024 * 1024))).status).toBe(200);
	});
	it('refuses an empty recording', async () => {
		expect((await call('audio/mp4', new Uint8Array(0))).status).toBe(400);
	});
	it('says when the AI is paused or failed', async () => {
		const res = await call('audio/mp4', new Uint8Array(2000), {
			run: async () => {
				throw new Error('boom');
			}
		});
		expect(res.status).toBe(503);
		expect(await res.json()).toEqual({ reason: 'error' });
	});
});
