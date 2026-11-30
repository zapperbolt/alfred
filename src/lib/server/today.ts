// Today is a page, not a dashboard (senate D12): the date, one prompt, the mic,
// and below the fold a few quiet things. No streaks, no red counts.
import { promptFor } from '$lib/prompts';
import { addDays, daysBetween, localHour, todayIn, weekStart } from '$lib/time';
import { getSettings, parseJson } from './db';
import { listHabits } from './records/habits';
import { onThisDay } from './records/journal';
import { listNotes } from './records/notes';
import { listTasks } from './records/tasks';
import { checkinStatus, lastNightDifferently } from './checkin';
import { getDay, morningStatus } from './morning';
import { nudges } from './nudges';
import { eventsBetween } from './records/events';
import { intentionFor, isWeekReviewTime, latestPageToday, nextFollowUp, weekInWords } from './rituals';

export type TodayMode = 'morning' | 'day' | 'evening';

export function modeAt(hour: number): TodayMode {
	if (hour >= 18 || hour < 4) return 'evening';
	if (hour < 12) return 'morning';
	return 'day';
}

export async function loadToday(db: D1Database, tz: string, now: Date = new Date()) {
	const settings = await getSettings(db);
	const hour = localHour(tz, now);
	const mode = modeAt(hour);
	// The prompt and rituals: late at night still belong to the day that is ending.
	// Tasks, habits and ticks always use the real date (a tick at 00:10 is for the new day).
	const today = todayIn(tz, now);
	const date = hour < 4 ? addDays(today, -1) : today;
	const greeting = hour < 4 || hour >= 18 ? 'Good evening' : hour < 12 ? 'Good morning' : 'Good afternoon';

	const lastCapture = settings.last_capture_at ? todayIn(tz, new Date(settings.last_capture_at)) : null;
	const welcomeBack = !!lastCapture && daysBetween(lastCapture, date) >= 3;

	const [reflection, intention, followUp, noticed, allToday, habits, important, ago, moodPage] = await Promise.all([
		db.prepare('SELECT learnings, briefing FROM reflections WHERE date = ?').bind(addDays(date, -1)).first<{ learnings: string; briefing: string }>(),
		intentionFor(db, date),
		nextFollowUp(db, date, now),
		db
			.prepare("SELECT COUNT(*) AS n FROM captures WHERE status IN ('review', 'question') AND created_at >= ?")
			.bind(new Date(now.getTime() - 48 * 3_600_000).toISOString())
			.first<{ n: number }>(),
		listTasks(db, 'today', today),
		listHabits(db, today),
		listNotes(db, { pinned: true }),
		onThisDay(db, date),
		latestPageToday(db, date)
	]);

	const overdue = allToday.filter((t) => t.due_date !== null && t.due_date < today);
	const tasks = welcomeBack ? allToday.filter((t) => !overdue.includes(t)) : allToday;
	const lastPage = welcomeBack
		? await db.prepare("SELECT id, date, body FROM journal WHERE quick = 0 AND type != 'intention' ORDER BY date DESC, created_at DESC").first<{ id: string; date: string; body: string }>()
		: null;

	// The morning overview (owner's decision, 2026-11-30): what's possible today, never misses.
	const daysLeft = 7 - daysBetween(weekStart(today), today);
	const overview =
		mode === 'morning'
			? {
					habitsToGo: habits
						.map((h) => ({ id: h.id, name: h.name, left: Math.min(daysLeft, h.week.target - h.week.done) }))
						.filter((h) => h.left > 0),
					fromLastNight: await lastNightDifferently(db, today)
				}
			: null;

	const ORDER = { morning: 0, anytime: 1, evening: 2 } as const;
	const habitsToday = habits.filter((h) => h.dueToday || h.doneToday).sort((a, b) => ORDER[a.time_of_day] - ORDER[b.time_of_day]);
	const upcoming = await eventsBetween(db, today, addDays(today, 3));
	const day = await getDay(db, today);
	const openToday = allToday.filter((t) => !overdue.includes(t));
	const plannedMin = openToday.reduce((n, t) => n + (t.estimate_min ?? 0), 0);
	const review = await db
		.prepare("SELECT period, kind FROM reviews WHERE created_at >= ? ORDER BY end_date DESC LIMIT 1")
		.bind(new Date(now.getTime() - 2 * 86_400_000).toISOString())
		.first<{ period: string; kind: string }>();

	return {
		date,
		today,
		overview,
		morning: { status: await morningStatus(db, tz, now), day },
		eventsToday: upcoming.filter((e) => e.date === today),
		comingUp: upcoming.filter((e) => e.date > today),
		overdue: welcomeBack ? [] : overdue,
		openToday,
		plannedMin,
		dayHours: settings.day_hours,
		habitsToday,
		nudges: (await nudges(db, tz, now, !!settings.honest)).slice(0, 3),
		review,
		checkin: await checkinStatus(db, tz, now),
		greeting,
		mode,
		prompt: promptFor(mode === 'evening' ? 'evening' : 'morning', date),
		reflection: reflection ?? null,
		intention: intention ? { body: intention.body, answered: parseJson<string[]>(intention.tags, []).find((t) => t.startsWith('one-thing:'))?.slice(10) ?? null } : null,
		followUps: followUp ? [followUp] : [],
		noticedCount: noticed?.n ?? 0,
		welcomeBack,
		overdueCount: welcomeBack ? overdue.length : 0,
		lastPage,
		tasks,
		habits,
		important,
		onThisDay: ago,
		moodPage: moodPage ? { id: moodPage.id, mood: moodPage.mood } : null,
		weekInWords: isWeekReviewTime(tz, now, hour) ? worthShowing(await weekInWords(db, date)) : null
	};
}

/** An empty week is not shown at all: no "you wrote nothing" card. */
function worthShowing(w: Awaited<ReturnType<typeof weekInWords>>) {
	return w.quotes.length || w.kept.length || w.letGo.length || w.habits.some((h) => h.done) ? w : null;
}

export type Today = Awaited<ReturnType<typeof loadToday>>;
