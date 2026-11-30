// What gets pushed to the phone, and when. Runs every 15 minutes; `once`
// makes sure each reminder goes out a single time.
import { addDays, localHour, todayIn, weekStart } from '$lib/time';
import { checkinDate, checkinStatus } from './checkin';
import { getSettings } from './db';
import { nudges } from './nudges';
import { once, type PushMessage } from './push';
import { eventsBetween } from './records/events';
import { listHabits } from './records/habits';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export async function runReminders(db: D1Database, now: Date, send: (m: PushMessage) => Promise<unknown>): Promise<void> {
	const s = await getSettings(db);
	const tz = s.timezone;
	const today = todayIn(tz, now);
	const hour = localHour(tz, now);

	if (hour === s.morning_hour && (await once(db, `morning:${today}`, now))) {
		const events = (await eventsBetween(db, today, today)).map((e) => (e.time ? `${e.title} ${e.time}` : e.title));
		const tasks = (await db.prepare("SELECT COUNT(*) AS n FROM tasks WHERE status != 'done' AND due_date <= ?").bind(today).first<{ n: number }>())!.n;
		const habits = (await listHabits(db, today)).filter((h) => h.dueToday).length;
		const parts = [events.length ? events.join(', ') : '', tasks ? plural(tasks, 'task') : '', habits ? plural(habits, 'habit') : ''].filter(Boolean);
		await send({ title: 'Good morning', body: `${parts.length ? `Today: ${parts.join(' · ')}. ` : ''}What are your three for today?`, url: '/?morning=1', tag: 'morning' });
	}

	const evening = checkinDate(tz, now);
	if (hour === s.evening_hour && (await checkinStatus(db, tz, now)) !== 'done' && (await once(db, `evening:${evening}`, now))) {
		const tomorrow = (await eventsBetween(db, addDays(today, 1), addDays(today, 1))).map((e) => e.title);
		const body = `${s.honest ? "Be honest with yourself: how did today really go?" : 'How did today go? Your check-in is ready.'}${tomorrow.length ? ` Tomorrow: ${tomorrow.join(', ')}.` : ''}`;
		await send({ title: 'Evening check-in', body, url: '/?checkin=1', tag: 'evening' });
	}

	// Timed events starting within the hour.
	const nowMin = hour * 60 + Number(new Intl.DateTimeFormat('en-GB', { timeZone: tz, minute: '2-digit' }).format(now));
	for (const e of await eventsBetween(db, today, today)) {
		if (!e.time) continue;
		const [h, m] = e.time.split(':').map(Number);
		const until = h * 60 + m - nowMin;
		if (until > 0 && until <= 60 && (await once(db, `event:${e.id}:${today}`, now)))
			await send({ title: e.title, body: `${e.title} at ${e.time}${e.person_name ? ` with ${e.person_name}` : ''}.`, url: '/calendar', tag: `event-${e.id}` });
	}

	// One nudge a day, early afternoon; the same nudge at most once a week.
	if (hour === 13 && !(await db.prepare('SELECT 1 FROM sent WHERE key = ?').bind(`nudge-day:${today}`).first())) {
		for (const n of await nudges(db, tz, now, !!s.honest)) {
			if (!(await once(db, `nudge:${n.key}:${weekStart(today)}`, now))) continue;
			if (await once(db, `nudge-day:${today}`, now)) await send({ title: 'Alfred', body: n.text, url: n.href, tag: 'nudge' });
			break;
		}
	}
}
