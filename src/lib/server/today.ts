// Today is a coach page (coach senate D10–D12, 2026-12-01): who you're becoming,
// one coach line in your own words, one thing to do next, then your habits and
// your three. Everything else waits in one fold. No streaks, no red counts.
// Everything is read in parallel, and habits and events are read once and
// shared with the nudges, to stay well inside the free plan's limits.
import { promptFor } from '$lib/prompts';
import { addDays, daysBetween, localHour, localMinute, todayIn } from '$lib/time';
import { getSettings, parseJson } from './db';
import { listHabits } from './records/habits';
import { onThisDay } from './records/journal';
import { listNotes } from './records/notes';
import { listTasks } from './records/tasks';
import { checkinStatus, lastNightDifferently } from './checkin';
import { getDay, morningStatusAt } from './morning';
import { momentum } from './momentum';
import { nudges } from './nudges';
import { eventsBetween } from './records/events';
import { becoming, heldNow, intentionFor, isWeekReviewTime, latestPageToday, nextFollowUp, weekInWords } from './rituals';
import { latestCoachReply } from './coach';
import { listBlocks } from './records/blocks';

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
	const weekTime = isWeekReviewTime(tz, now, hour);

	const [reflection, intention, followUp, noticed, allToday, habits, important, ago, moodPage, upcoming, day, review, checkin, fromLastNight, lastPage, week, moves, blocks, reply, becomingList, held] = await Promise.all([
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
		latestPageToday(db, date),
		eventsBetween(db, today, addDays(today, 3)),
		getDay(db, today),
		db
			.prepare('SELECT period, kind FROM reviews WHERE created_at >= ? ORDER BY end_date DESC LIMIT 1')
			.bind(new Date(now.getTime() - 2 * 86_400_000).toISOString())
			.first<{ period: string; kind: string }>(),
		checkinStatus(db, tz, now),
		// What you said last night you'd do differently is today's focus, all day.
		lastNightDifferently(db, date),
		welcomeBack
			? db.prepare("SELECT id, date, body FROM journal WHERE quick = 0 AND type != 'intention' ORDER BY date DESC, created_at DESC").first<{ id: string; date: string; body: string }>()
			: Promise.resolve(null),
		weekTime ? weekInWords(db, date, tz) : Promise.resolve(null),
		momentum(db, today, tz),
		listBlocks(db, today),
		// Alfred's latest question, while it is still fresh (coach senate D11).
		latestCoachReply(db, new Date(now.getTime() - 36 * 3_600_000).toISOString()),
		becoming(db),
		heldNow(db)
	]);
	// Shares what was just read, so nothing is loaded twice.
	const nudgeList = await nudges(db, tz, now, !!settings.honest, { habits, events: upcoming });

	const overdue = allToday.filter((t) => t.due_date !== null && t.due_date < today);
	const openToday = allToday.filter((t) => !overdue.includes(t));
	const ORDER = { morning: 0, anytime: 1, evening: 2 } as const;
	const habitsToday = habits.filter((h) => h.dueToday || h.doneToday).sort((a, b) => ORDER[a.time_of_day] - ORDER[b.time_of_day]);

	return {
		date,
		today,
		// Coach senate D11 (as amended in the delta pass): today's one thing, else last night's "do differently".
		focus: intention?.body?.trim() ? { text: intention.body.trim(), journal_id: intention.id } : fromLastNight,
		momentum: moves,
		morning: { status: morningStatusAt(!!day, hour), day },
		eventsToday: upcoming.filter((e) => e.date === today),
		comingUp: upcoming.filter((e) => e.date > today),
		overdue: welcomeBack ? [] : overdue,
		openToday,
		plannedMin: openToday.reduce((n, t) => n + (t.estimate_min ?? 0), 0),
		dayHours: settings.day_hours,
		habitsToday,
		habitCount: habits.length,
		nudges: nudgeList.slice(0, 1),
		blocks,
		minuteNow: hour * 60 + localMinute(tz, now),
		coachReply: reply && !reply.answer_capture_id ? reply : null,
		becoming: becomingList,
		held,
		review,
		checkin,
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
		important,
		onThisDay: ago,
		moodPage: moodPage ? { id: moodPage.id, mood: moodPage.mood } : null,
		weekInWords: week ? worthShowing(week) : null
	};
}

/** An empty week is not shown at all: no "you wrote nothing" card. */
function worthShowing(w: Awaited<ReturnType<typeof weekInWords>>) {
	return w.quotes.length || w.kept.length || w.letGo.length || w.habits.some((h) => h.done) ? w : null;
}

export type Today = Awaited<ReturnType<typeof loadToday>>;
