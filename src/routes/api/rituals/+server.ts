import { error, json } from '@sveltejs/kit';
import { getSettings } from '$lib/server/db';
import { dismissNudge } from '$lib/server/nudges';
import { InvalidInput } from '$lib/server/records/util';
import { answerFollowUp, holdForWeek, answerOneThing, saveGoodThing, saveIntention, setMood, startFresh, undoStartFresh, type FreshUndo } from '$lib/server/rituals';
import { isIsoDate, todayIn } from '$lib/time';
import type { RequestHandler } from './$types';

/** The small, skippable ritual actions on Today. */
export const POST: RequestHandler = async ({ platform, request }) => {
	const db = platform!.env.DB;
	const b = (await request.json().catch(() => ({}))) as Record<string, unknown>;
	const { timezone } = await getSettings(db);
	const today = todayIn(timezone);
	const text = typeof b.text === 'string' ? b.text : '';
	try {
		switch (b.action) {
			case 'intention':
				if (!text.trim()) throw new InvalidInput('Write one thing.');
				return json(await saveIntention(db, text, timezone));
			case 'one-thing':
				if (!['yes', 'partly', 'not_today'].includes(String(b.answer))) throw new InvalidInput('Bad answer');
				await answerOneThing(db, today, b.answer as 'yes');
				return json({ ok: true });
			case 'follow-up':
				if (typeof b.task_id !== 'string' || !['done', 'still_on', 'let_go'].includes(String(b.answer))) throw new InvalidInput('Bad answer');
				await answerFollowUp(db, b.task_id, b.answer as 'done');
				return json({ ok: true });
			case 'mood':
				if (typeof b.journal_id !== 'string') throw new InvalidInput('No page');
				await setMood(db, b.journal_id, Number(b.mood));
				return json({ ok: true });
			case 'good-thing':
				if (!text.trim()) throw new InvalidInput('Write one good thing.');
				return json(await saveGoodThing(db, text, timezone));
			case 'hold-week': {
				const items = Array.isArray(b.items) ? (b.items as unknown[]).slice(0, 3) : [];
				const ok = items.filter((i): i is { title: string; if_then?: string } => !!i && typeof i === 'object' && typeof (i as { title?: unknown }).title === 'string');
				return json({ made: await holdForWeek(db, ok, today) });
			}
			case 'dismiss-nudge':
				if (typeof b.key !== 'string' || !b.key || b.key.length > 120) throw new InvalidInput('Bad nudge');
				await dismissNudge(db, b.key, today);
				return json({ ok: true });
			case 'start-fresh':
				return json({ undo: await startFresh(db, today) });
			case 'undo-fresh': {
				const undo = Array.isArray(b.undo) ? (b.undo as unknown[]).slice(0, 500) : [];
				const ok = (u: unknown): u is FreshUndo[number] => !!u && typeof u === 'object' && typeof (u as { id?: unknown }).id === 'string' && isIsoDate((u as { due_date?: unknown }).due_date);
				if (!undo.every(ok)) throw new InvalidInput('Bad undo');
				await undoStartFresh(db, undo);
				return json({ ok: true });
			}
			default:
				throw error(404, 'Not found');
		}
	} catch (e) {
		if (e instanceof InvalidInput || (e instanceof Error && /Empty|mood/i.test(e.message))) return json({ error: e.message }, { status: 400 });
		throw e;
	}
};
