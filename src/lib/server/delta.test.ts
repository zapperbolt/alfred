// Senate delta pass (2026-11-30): every finding's falsifying test, run by the
// orchestrator. Each failed before its fix.
import { describe, expect, it } from 'vitest';
import { render } from 'svelte/server';
import EntryPage from '$lib/components/EntryPage.svelte';
import { CLEAN_MODEL, type AiRunner } from './ai';
import { applyEdits, mechanicalClean, passesGuard } from './clean';
import { createCapture, getCapture, journalFor, processCapture, retryCapture } from './captures';
import { runHourly } from './cron';
import { fileCapture } from './file';
import { validateLearnings } from './reflect';
import { underlinePieces } from '$lib/underline';
import { vi } from 'vitest';
import { updateJournalBody } from './records/journal';
import { search } from './search';
import { testDb, testKv } from './testdb';
import { recordUsage, usageToday } from './usage';

const TZ = 'Asia/Singapore';
const NOW = new Date('2026-11-30T01:15:00Z');
const quiet = { summary: 'x', entry_type: 'reflection', items: [], clarifying_question: null };

describe('Committee I: the entry stays the owner’s', () => {
	it('I-C1: "ah" in Singlish kinship names is kept', async () => {
		const db = testDb();
		const { capture } = await createCapture(db, { client_id: 'c1-aaaaaaa', raw_input: 'visited ah ma today, ah gong too', source: 'text' }, TZ, NOW);
		const body = (await journalFor(db, capture.id))!.body.toLowerCase();
		expect(body).toContain('ah ma');
		expect(body).toContain('ah gong');
	});
	it('I-C1b: a meaningful repeat like "can can" is kept; a stutter still goes', () => {
		expect(mechanicalClean('can can lah')).toBe('Can can lah.');
		expect(mechanicalClean('very very tired')).toBe('Very very tired.');
		expect(mechanicalClean('i i went to to the shop')).toBe('I went to the shop.');
	});
	it('I-C2: "you know" / "I mean" that carry meaning are kept', () => {
		expect(mechanicalClean("I don't think you know.")).toBe("I don't think you know.");
		expect(mechanicalClean("that's not what i mean.")).toBe("That's not what I mean.");
		expect(mechanicalClean('do you know?')).toBe('Do you know?');
	});
	it('I-C3 / I-O-B3: tense changes count against the budget, and modal/conjunction swaps are refused', () => {
		const raw = 'Mum is sick. I love her and I need her. We are scared.';
		const r = applyEdits(raw, [
			{ from: 'is', to: 'was', class: 'grammar' },
			{ from: 'love', to: 'loved', class: 'grammar' },
			{ from: 'need', to: 'needed', class: 'grammar' },
			{ from: 'are', to: 'were', class: 'grammar' }
		]);
		// Tense is the owner's: a tense change is refused outright, so it can never add up.
		expect(r.applied).toHaveLength(0);
		expect(passesGuard(raw, r.text, r.applied)).toBe(true);
		expect(applyEdits('I can leave him.', [{ from: 'can', to: 'must', class: 'grammar' }]).applied).toHaveLength(0);
		expect(applyEdits('I might go to the gym today.', [{ from: 'might', to: 'must', class: 'grammar' }]).applied).toHaveLength(0);
		expect(applyEdits('Tea and cake after.', [{ from: 'and', to: 'or', class: 'grammar' }]).applied).toHaveLength(0);
		// The fixes the golden set relies on still pass.
		expect(applyEdits('Read for a hour.', [{ from: 'a hour', to: 'an hour', class: 'grammar' }]).applied).toHaveLength(1);
		expect(applyEdits('My sister call me.', [{ from: 'sister call', to: 'sister calls', class: 'grammar' }]).applied).toHaveLength(1);
	});
	it('I-C4 / I-O-B1: "As said" survives an owner edit', () => {
		const { body } = render(EntryPage, { props: { raw: 'what i said', journal: { body: 'Rewritten.', clean_method: 'owner', applied_edits: null } as never } });
		expect(body).toContain('As said');
	});
	it('I-C5: every applied edit is underlined, in any order', () => {
		const pieces = underlinePieces('I got the mail. She received it.', [{ from: 'recieved', to: 'received' }, { from: 'teh', to: 'the' }]);
		expect(pieces.filter((p) => p.changed).map((p) => p.text)).toEqual(['the', 'received']);
		expect(pieces.map((p) => p.text).join('')).toBe('I got the mail. She received it.');
	});
	it('I-C6: a quote must match whole words', () => {
		expect(validateLearnings({ items: [{ quote: 'happy with work', source_id: 'j1', question: 'What helped?' }] }, [{ id: 'j1', text: 'I was unhappy with work' }])).toHaveLength(0);
		expect(validateLearnings({ items: [{ quote: 'happy with work', source_id: 'j1', question: 'What helped?' }] }, [{ id: 'j1', text: 'I am not happy with work' }])).toHaveLength(0);
		expect(validateLearnings({ items: [{ quote: 'happy with work', source_id: 'j1', question: 'What helped?' }] }, [{ id: 'j1', text: 'Honestly happy with work lately' }])).toHaveLength(1);
	});
	it('I-O-B2: an owner edit mid-tidy keeps search on the owner text', async () => {
		const DB = testDb();
		const KV = testKv();
		const { capture } = await createCapture(DB, { client_id: 'c1-bbbbbbb', raw_input: 'i recieve too many emails', source: 'text' }, TZ, NOW);
		const page = (await journalFor(DB, capture.id))!;
		const AI: AiRunner = {
			async run(model) {
				if (model === CLEAN_MODEL) {
					await updateJournalBody(DB, page.id, 'Inbox is drowning me.');
					return { response: { edits: [{ from: 'recieve', to: 'receive', class: 'spelling' }] } };
				}
				return { response: quiet };
			}
		};
		await processCapture({ DB, KV, AI }, capture.id, NOW);
		expect((await journalFor(DB, capture.id))!.body).toBe('Inbox is drowning me.');
		expect((await search(DB, 'drowning')).filter((h) => h.kind === 'journal')).toHaveLength(1);
	});
});

describe('Committee IV: never lose words, budget, platform', () => {
	it('IV-C3 / IV-O-B2: two filings at once write once', async () => {
		const db = testDb();
		const { capture } = await createCapture(db, { client_id: 'c1-ccccccc', raw_input: 'call mum', source: 'text' }, TZ, NOW);
		await db.prepare("UPDATE captures SET status = 'review' WHERE id = ?").bind(capture.id).run();
		const items = [{ kind: 'task', title: 'Call mum', details: '', intent: 'commitment', due_date: null, priority: null, project: null, horizon: null, frequency: null, entry_date: null, tags: [], related_goal_id: null, related_habit_id: null, duplicate_of_id: null, include: true }] as never;
		await Promise.all([fileCapture(db, capture.id, items, TZ, NOW), fileCapture(db, capture.id, items, TZ, NOW)]);
		expect((await db.prepare('SELECT COUNT(*) AS n FROM tasks').first<{ n: number }>())!.n).toBe(1);
	});
	it('IV-C5: sorting finishes inside the ~30 s background window even when it retries', async () => {
		vi.useFakeTimers();
		try {
			const db = testDb();
			const kv = testKv();
			const ai: AiRunner = { run: () => new Promise((r) => setTimeout(() => r({ response: 'nope' }), 15_000)) };
			const { capture } = await createCapture(db, { client_id: 'c1-eeeeeee', raw_input: 'call mum', source: 'text' }, TZ, NOW);
			void processCapture({ DB: db, KV: kv, AI: ai }, capture.id, NOW);
			await vi.advanceTimersByTimeAsync(28_000);
			expect((await getCapture(db, capture.id))!.status).not.toBe('processing');
		} finally {
			vi.useRealTimers();
		}
	});
	it('IV-C4: two spends at once both count', async () => {
		const kv = testKv();
		await Promise.all([recordUsage(kv, 100, NOW), recordUsage(kv, 50, NOW)]);
		expect(await usageToday(kv, NOW)).toBe(150);
	});
	it('IV-C6: the hourly job and a manual retry never sort the same capture twice', async () => {
		const db = testDb();
		const kv = testKv();
		let calls = 0;
		const ai: AiRunner = { run: async (model) => (model === CLEAN_MODEL ? { response: { edits: [] } } : (calls++, { response: quiet })) };
		const { capture } = await createCapture(db, { client_id: 'c1-ddddddd', raw_input: 'hi', source: 'text' }, TZ, NOW);
		await db.prepare("UPDATE captures SET status = 'waiting' WHERE id = ?").bind(capture.id).run();
		await Promise.all([retryCapture({ DB: db, KV: kv, AI: ai }, capture.id, NOW), runHourly({ DB: db, KV: kv, AI: ai }, NOW)]);
		expect(calls).toBe(1);
		expect((await getCapture(db, capture.id))!.status).toBe('filed');
	});
});
