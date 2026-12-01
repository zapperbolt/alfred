// Nudges: Alfred looking out for you. All worked out by code from what is
// already stored; no AI. Honest mode says the same things more plainly, always
// as a question, never a scolding (coach senate D12). A nudge you dismiss stays
// away for the rest of that week.
import { dueOn } from '$lib/habit-schedule';
import { addDays, daysBetween, localDateOf, localHour, startOfDayUtc, todayIn, weekStart, weekdayName } from '$lib/time';
import { parseJson } from './db';
import { eventsBetween, type Occurrence } from './records/events';
import type { Milestone } from './records/goals';
import { listHabits, type ListedHabit } from './records/habits';
import { listPeople } from './records/people';

export type Nudge = { key: string; text: string; href: string };

/** What the caller already loaded for `today`, so nothing is read twice (Today loads both). */
export type NudgeContext = { habits?: ListedHabit[]; events?: Occurrence[] };

export async function nudges(db: D1Database, tz: string, now: Date = new Date(), honest = false, ctx: NudgeContext = {}): Promise<Nudge[]> {
	const today = todayIn(tz, now);
	const hour = localHour(tz, now);
	const weekAgo = addDays(today, -7);
	const since = startOfDayUtc(weekAgo, tz);
	const out: Nudge[] = [];
	const keys = new Set<string>();
	const say = (key: string, href: string, gentle: string, plain: string) => {
		if (keys.has(key) || away.has(key)) return;
		keys.add(key);
		out.push({ key, href, text: honest ? plain : gentle });
	};

	// Everything this needs, read at once.
	const [events, habits, pushed, goals, movedRows, people, decisions, dismissed] = await Promise.all([
		ctx.events ?? eventsBetween(db, today, addDays(today, 3)),
		ctx.habits ?? listHabits(db, today),
		db.prepare("SELECT id, title, postponed FROM tasks WHERE status != 'done' AND postponed >= 3 ORDER BY postponed DESC LIMIT 2").all<{ id: string; title: string; postponed: number }>(),
		db.prepare("SELECT id, title, milestones, created_at FROM goals WHERE status = 'active'").all<{ id: string; title: string; milestones: string; created_at: string }>(),
		db
			.prepare(
				`SELECT goal_id FROM goal_log WHERE date >= ?
				 UNION SELECT goal_id FROM tasks WHERE goal_id IS NOT NULL AND completed_at >= ?
				 UNION SELECT h.goal_id FROM habit_log l JOIN habits h ON h.id = l.habit_id WHERE h.goal_id IS NOT NULL AND l.date >= ?`
			)
			.bind(weekAgo, since, weekAgo)
			.all<{ goal_id: string }>(),
		listPeople(db, today),
		db.prepare("SELECT id, title FROM notes WHERE type = 'decision' AND revisit_date <= ? AND (outcome IS NULL OR outcome = '')").bind(today).all<{ id: string; title: string }>(),
		db.prepare('SELECT key FROM sent WHERE key LIKE ?').bind(`dismissed:%:${weekStart(today)}`).all<{ key: string }>()
	]);
	const away = new Set(dismissed.results.map((r) => r.key.slice(10, -11)));

	// Deadlines and exams in the next two days, birthdays in the next three.
	for (const e of events) {
		const inDays = daysBetween(today, e.date);
		if (inDays < 0 || inDays > 3) continue;
		if (e.kind === 'birthday' && e.person_id) {
			const when = inDays === 0 ? 'is today' : inDays === 1 ? 'is tomorrow' : `is in ${inDays} days`;
			say(`birthday:${e.person_id}`, `/people/${e.person_id}`, `${e.title} ${when}.`, `${e.title} ${when}. Sorted a message or a gift yet?`);
		} else if (['deadline', 'exam'].includes(e.kind) && inDays <= 2) {
			const when = inDays === 0 ? 'today' : inDays === 1 ? 'tomorrow' : 'in 2 days';
			say(`soon:${e.id}`, '/calendar', `${e.title} is ${when}.`, `${e.title} is ${when}. Are you ready, honestly?`);
		}
	}

	// Tasks pushed back again and again.
	for (const t of pushed.results)
		say(`postponed:${t.id}`, `/tasks?open=${t.id}`, `You've moved “${t.title}” ${t.postponed} times. Still want it?`, `“${t.title}” has moved ${t.postponed} times. What's really in the way?`);

	// Habits on set days, not ticked by the evening.
	if (hour >= 17) {
		for (const h of habits) {
			if (h.schedule !== 'days' || h.doneToday || !dueOn(h, today, 0)) continue;
			say(`habit:${h.id}`, '/habits', `It's ${weekdayName(today)}: ${h.name} isn't ticked yet.`, `${weekdayName(today)} is a ${h.name} day and it hasn't happened. There's still time.`);
		}
	}

	// Goals nothing has moved in a week.
	const moved = new Set(movedRows.results.map((r) => r.goal_id));
	for (const g of goals.results) {
		if (localDateOf(g.created_at, tz) > weekAgo || moved.has(g.id)) continue;
		if (parseJson<Milestone[]>(g.milestones, []).some((m) => m.done_at && localDateOf(m.done_at, tz) >= weekAgo)) continue;
		say(`goal:${g.id}`, `/goals/${g.id}`, `Nothing toward “${g.title}” this week yet.`, `“${g.title}” hasn't moved in a week. What's one small step that would count?`);
	}

	// Weekly habits that can no longer be met unless you start now.
	const daysLeft = 7 - daysBetween(weekStart(today), today);
	for (const h of habits) {
		if (h.schedule !== 'weekly') continue;
		const left = h.target_per_week - h.week.done;
		// At risk once every remaining day is needed.
		if (left > 0 && left >= daysLeft)
			say(`week:${h.id}`, '/habits', `${h.name}: ${left} more this week, ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} left.`, `${h.name}: ${left} to go and ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} left. When will you fit the next one in?`);
	}

	// People you meant to keep up with.
	for (const p of people) {
		if (!p.overdue) continue;
		const since = p.daysSinceContact === null ? 'a while' : `${p.daysSinceContact} days`;
		say(`contact:${p.id}`, `/people/${p.id}`, `It's been ${since} since you caught up with ${p.name}.`, `${since} since you spoke to ${p.name}. A two-minute message counts.`);
	}

	// Decisions to look back on.
	for (const d of decisions.results) say(`decision:${d.id}`, `/notes?type=decision&open=${d.id}`, `Time to look back on a decision: “${d.title}”. How did it turn out?`, `You said you'd revisit “${d.title}”. Was your reasoning good?`);

	return out;
}

/** Hides a nudge for the rest of this week (coach senate D12). */
export async function dismissNudge(db: D1Database, key: string, today: string): Promise<void> {
	await db.prepare('INSERT OR IGNORE INTO sent (key, sent_at) VALUES (?, ?)').bind(`dismissed:${key}:${weekStart(today)}`, new Date().toISOString()).run();
}
