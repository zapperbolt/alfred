// The morning overview: the whole day on one page, read once, with no AI.
// Last night's own words, what is on the clock, habits, tasks and the week's
// commitments. No percentages, no "behind"; after days away, no backlog count.
import { addDays, daysBetween, localHour, todayIn } from '$lib/time';
import { lastNightDifferently } from './checkin';
import { latestCoachReply } from './coach';
import { getSettings } from './db';
import { getDay, morningStatusAt } from './morning';
import { listBlocks } from './records/blocks';
import { eventsBetween } from './records/events';
import { listHabits } from './records/habits';
import { listTasks } from './records/tasks';
import { becoming, heldNow } from './rituals';

export type TimelineItem = {
	kind: 'event' | 'block';
	id: string;
	title: string;
	start_min: number | null;
	end_min: number | null;
	category: string | null;
	done: boolean;
};

const minutes = (time: string | null) => {
	const m = time ? /^(\d{1,2}):(\d{2})/.exec(time) : null;
	return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

/** All-day events first, then timed events and blocks together by start time. */
export function dayTimeline(
	events: { id: string; title: string; time: string | null }[],
	blocks: { id: string; title: string; start_min: number; end_min: number; category: string; done: boolean }[]
): TimelineItem[] {
	const items: TimelineItem[] = [
		...events.map((e) => ({ kind: 'event' as const, id: e.id, title: e.title, start_min: minutes(e.time), end_min: null, category: null, done: false })),
		...blocks.map((b) => ({ kind: 'block' as const, id: b.id, title: b.title, start_min: b.start_min, end_min: b.end_min, category: b.category, done: b.done }))
	];
	return items.sort((a, b) => (a.start_min ?? -1) - (b.start_min ?? -1));
}

export async function loadMorning(db: D1Database, tz: string, now: Date = new Date()) {
	const settings = await getSettings(db);
	const today = todayIn(tz, now);
	const hour = localHour(tz, now);
	const lastCapture = settings.last_capture_at ? todayIn(tz, new Date(settings.last_capture_at)) : null;
	const welcomeBack = !!lastCapture && daysBetween(lastCapture, today) >= 3;

	const [differently, reply, day, events, blocks, habits, tasks, held, becomingList] = await Promise.all([
		lastNightDifferently(db, today),
		latestCoachReply(db, new Date(now.getTime() - 36 * 3_600_000).toISOString()),
		getDay(db, today),
		eventsBetween(db, today, addDays(today, 3)),
		listBlocks(db, today),
		listHabits(db, today),
		listTasks(db, 'today', today),
		heldNow(db),
		becoming(db)
	]);

	const before = tasks.filter((t) => t.due_date !== null && t.due_date < today);
	const dueToday = tasks.filter((t) => !before.includes(t));
	const ORDER = { morning: 0, anytime: 1, evening: 2 } as const;

	return {
		today,
		greeting: hour < 12 && hour >= 4 ? 'Good morning' : hour >= 18 || hour < 4 ? 'Good evening' : 'Good afternoon',
		becoming: becomingList,
		lastNight: differently?.text ?? null,
		question: reply && !reply.answer_capture_id ? { capture_id: reply.capture_id, quote: reply.quote, question: reply.question } : null,
		three: { status: morningStatusAt(!!day, hour), day },
		timeline: dayTimeline(
			events.filter((e) => e.date === today),
			blocks
		),
		comingUp: events.filter((e) => e.date > today).map((e) => ({ id: e.id, title: e.title, date: e.date, time: e.time })),
		habits: habits
			.filter((h) => h.dueToday || h.doneToday)
			.sort((a, b) => ORDER[a.time_of_day] - ORDER[b.time_of_day])
			.map((h) => ({ id: h.id, name: h.name, time_of_day: h.time_of_day, done: h.doneToday })),
		tasks: dueToday.map((t) => ({ id: t.id, title: t.title, done: t.status === 'done' })),
		fromBefore: welcomeBack ? 0 : before.length,
		welcomeBack,
		held,
		// For the "pick your three" step, the same list Today offers.
		candidates: [...(welcomeBack ? [] : before), ...dueToday].map((t) => ({ id: t.id, title: t.title, due_date: t.due_date }))
	};
}

export type Morning = Awaited<ReturnType<typeof loadMorning>>;
