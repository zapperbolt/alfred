// What gets pushed to the phone, and when. Runs every 15 minutes; `once`
// makes sure each reminder goes out a single time. Each reminder is tried on
// its own: one failing (a push service down, a bad row) never stops the rest.
import { addDays, daysBetween, localHour, localMinute, todayIn, weekStart } from '$lib/time';
import { checkinDate, checkinDone } from './checkin';
import { getSettings } from './db';
import { nudges } from './nudges';
import { once, type PushMessage } from './push';
import { eventsBetween } from './records/events';
import { listHabits } from './records/habits';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

async function attempt(what: string, f: () => Promise<unknown>): Promise<void> {
	try {
		await f();
	} catch (e) {
		// Never the message itself: it can quote the owner's tasks and events.
		console.error(`reminder failed: ${what}`, e instanceof Error ? e.name : 'unknown');
	}
}

export async function runReminders(db: D1Database, now: Date, send: (m: PushMessage) => Promise<unknown>): Promise<void> {
	const s = await getSettings(db);
	const tz = s.timezone;
	const today = todayIn(tz, now);
	const tomorrow = addDays(today, 1);
	const hour = localHour(tz, now);
	const nowMin = hour * 60 + localMinute(tz, now);
	// Today's and tomorrow's events, read once for every reminder below.
	const events = await eventsBetween(db, today, tomorrow);

	if (hour === s.morning_hour)
		await attempt('morning', async () => {
			if (!(await once(db, `morning:${today}`, now))) return;
			const todays = events.filter((e) => e.date === today).map((e) => (e.time ? `${e.title} ${e.time}` : e.title));
			const tasks = (await db.prepare("SELECT COUNT(*) AS n FROM tasks WHERE status != 'done' AND due_date <= ?").bind(today).first<{ n: number }>())?.n ?? 0;
			const habits = (await listHabits(db, today)).filter((h) => h.dueToday).length;
			const parts = [todays.join(', '), tasks ? plural(tasks, 'task') : '', habits ? plural(habits, 'habit') : ''].filter(Boolean);
			await send({ title: 'Good morning', body: `${parts.length ? `Today: ${parts.join(' · ')}. ` : ''}What are your three for today?`, url: '/?morning=1', tag: 'morning' });
		});

	if (hour === s.evening_hour)
		await attempt('evening', async () => {
			const evening = checkinDate(tz, now);
			// Done at any hour counts, also before 18:00 when the reminder is set for 17:00.
			if ((await checkinDone(db, evening)) || !(await once(db, `evening:${evening}`, now))) return;
			const next = events.filter((e) => e.date === addDays(evening, 1)).map((e) => e.title);
			const body = `${s.honest ? 'Be honest with yourself: how did today really go?' : 'How did today go? Your check-in is ready.'}${next.length ? ` Tomorrow: ${next.join(', ')}.` : ''}`;
			await send({ title: 'Evening check-in', body, url: '/?checkin=1', tag: 'evening' });
		});

	// Timed events starting within the hour, also just after midnight.
	for (const e of events) {
		if (!e.time) continue;
		const [h, m] = e.time.split(':').map(Number);
		const until = daysBetween(today, e.date) * 1440 + h * 60 + m - nowMin;
		if (until > 0 && until <= 60)
			await attempt('event', async () => {
				if (await once(db, `event:${e.id}:${e.date}`, now))
					await send({ title: e.title, body: `${e.title} at ${e.time}${e.person_name ? ` with ${e.person_name}` : ''}.`, url: '/calendar', tag: `event-${e.id}` });
			});
	}

	// One nudge a day, early afternoon; the same nudge at most once a week.
	if (hour === 13)
		await attempt('nudge', async () => {
			if (await db.prepare('SELECT 1 FROM sent WHERE key = ?').bind(`nudge-day:${today}`).first()) return;
			const week = weekStart(today);
			for (const n of await nudges(db, tz, now, !!s.honest)) {
				const key = `nudge:${n.key}:${week}`;
				if (await db.prepare('SELECT 1 FROM sent WHERE key = ?').bind(key).first()) continue;
				// Claim the day first, so a nudge is never marked sent without going out.
				if (!(await once(db, `nudge-day:${today}`, now))) return;
				await once(db, key, now);
				await send({ title: 'Alfred', body: n.text, url: n.href, tag: 'nudge' });
				return;
			}
		});
}
