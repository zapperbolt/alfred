// The hourly job. At 03:00 in the owner's timezone: reflect on yesterday, let
// unanswered follow-ups go, and on Sundays write the backup. Every hour: sort
// captures that waited for the AI allowance, and fail ones stuck processing.
import { addDays, localHour, localWeekday, todayIn } from '$lib/time';
import type { AiRunner } from './ai';
import { writeBackup } from './backup';
import { failStale, processCapture } from './captures';
import { getSettings } from './db';
import { lapseFollowUps, reflect } from './reflect';
import { aiState, allowed } from './usage';

export interface CronEnv {
	DB: D1Database;
	KV: KVNamespace;
	AI: AiRunner;
}

export async function runHourly(env: CronEnv, now: Date): Promise<void> {
	const settings = await getSettings(env.DB);
	const tz = settings.timezone;
	const today = todayIn(tz, now);
	if (localHour(tz, now) === 3) {
		const yesterday = addDays(today, -1);
		const done = await env.DB.prepare('SELECT 1 FROM reflections WHERE date = ?').bind(yesterday).first();
		if (!done) await reflect(env, yesterday, tz, now);
		await lapseFollowUps(env.DB, today, tz);
		const lastBackup = settings.last_backup_at ? todayIn(tz, new Date(settings.last_backup_at)) : null;
		if (localWeekday(tz, now) === 0 && lastBackup !== today) await writeBackup(env, now);
	}
	if (allowed(await aiState(env.KV, now), 'sort')) {
		const waiting = (await env.DB.prepare("SELECT id FROM captures WHERE status = 'waiting' ORDER BY created_at LIMIT 10").all<{ id: string }>()).results;
		for (const c of waiting) {
			await env.DB.prepare("UPDATE captures SET status = 'processing' WHERE id = ?").bind(c.id).run();
			await processCapture(env, c.id, now);
		}
	}
	await failStale(env.DB, now);
}
