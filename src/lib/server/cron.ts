// The scheduled job, every 15 minutes: reminders to the phone. Once an hour
// (the first run of each UTC hour, which is also once per local hour in a
// half-hour timezone): sort captures that waited for the AI allowance and fail
// stuck ones. Once a night, on the first hourly run at or after 03:00 in the
// owner's timezone (so a day whose clocks skip 03:00 still gets it): reflect on
// yesterday, let unanswered follow-ups go, write the weekly and monthly
// reviews, forget old reminder keys, and on Sundays the backup.
// Every step is tried on its own: one failing never stops the others.
import { addDays, localHour, localWeekday, todayIn } from '$lib/time';
import type { AiRunner } from './ai';
import { writeBackup } from './backup';
import { failStale, processCapture } from './captures';
import { getSettings } from './db';
import { once, sendPush } from './push';
import { lapseFollowUps, reflect } from './reflect';
import { runReminders } from './reminders';
import { makeReview, periodFor } from './reviews';
import { aiState, allowed } from './usage';

export interface CronEnv {
	DB: D1Database;
	KV: KVNamespace;
	AI: AiRunner;
}

/** Reminder keys are kept this long: long enough for "once a week" nudges. */
const SENT_KEEP_DAYS = 60;

async function step(what: string, f: () => Promise<unknown>): Promise<void> {
	try {
		await f();
	} catch (e) {
		// Only the name of the error: messages can quote journal text.
		console.error(`cron step failed: ${what}`, e instanceof Error ? e.name : 'unknown');
	}
}

export async function runScheduled(env: CronEnv, now: Date): Promise<void> {
	await step('reminders', () => runReminders(env.DB, now, (m) => sendPush(env.DB, m)));
	if (now.getUTCMinutes() < 15) await step('hourly', () => runHourly(env, now));
}

export async function runHourly(env: CronEnv, now: Date): Promise<void> {
	const settings = await getSettings(env.DB);
	const tz = settings.timezone;
	const today = todayIn(tz, now);
	if (localHour(tz, now) >= 3 && (await once(env.DB, `nightly:${today}`, now))) {
		const yesterday = addDays(today, -1);
		await step('reflect', async () => {
			if (!(await env.DB.prepare('SELECT 1 FROM reflections WHERE date = ?').bind(yesterday).first())) await reflect(env, yesterday, tz, now);
		});
		await step('follow-ups', () => lapseFollowUps(env.DB, today, tz));
		for (const p of periodFor(today)) await step(`review ${p.kind}`, () => makeReview(env, p, !!settings.honest, now, tz));
		await step('forget sent', () =>
			env.DB.prepare('DELETE FROM sent WHERE sent_at < ?').bind(new Date(now.getTime() - SENT_KEEP_DAYS * 86_400_000).toISOString()).run()
		);
		const lastBackup = settings.last_backup_at ? todayIn(tz, new Date(settings.last_backup_at)) : null;
		if (localWeekday(tz, now) === 0 && lastBackup !== today) await step('backup', () => writeBackup(env, now, today));
	}
	await step('waiting captures', async () => {
		if (!allowed(await aiState(env.KV, now), 'sort')) return;
		const waiting = (await env.DB.prepare("SELECT id FROM captures WHERE status = 'waiting' ORDER BY created_at LIMIT 3").all<{ id: string }>()).results;
		for (const c of waiting) {
			// Claim it, so a manual retry at the same moment never sorts it twice.
			const claim = await env.DB.prepare("UPDATE captures SET status = 'processing' WHERE id = ? AND status = 'waiting'").bind(c.id).run();
			if (claim.meta.changes === 1) await step('sort capture', () => processCapture(env, c.id, now));
		}
	});
	await step('stale captures', () => failStale(env.DB, now));
}
