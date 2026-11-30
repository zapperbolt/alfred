// Nudges: Alfred looking out for you. All worked out by code from what is
// already stored; no AI. Honest mode says the same things more plainly: it
// names the excuse, it never shames.
import { dueOn } from '$lib/habit-schedule';
import { addDays, daysBetween, localHour, todayIn, weekStart, weekdayName } from '$lib/time';
import { parseJson } from './db';
import { eventsBetween } from './records/events';
import type { Milestone } from './records/goals';
import { listHabits } from './records/habits';
import { listPeople } from './records/people';

export type Nudge = { key: string; text: string; href: string };

export async function nudges(db: D1Database, tz: string, now: Date = new Date(), honest = false): Promise<Nudge[]> {
	const today = todayIn(tz, now);
	const hour = localHour(tz, now);
	const out: Nudge[] = [];
	const say = (key: string, href: string, gentle: string, plain: string) => out.push({ key, href, text: honest ? plain : gentle });

	// Deadlines, exams and big days in the next two days.
	for (const e of await eventsBetween(db, today, addDays(today, 3))) {
		const inDays = daysBetween(today, e.date);
		if (e.kind === 'birthday' && e.person_id) {
			const when = inDays === 0 ? 'is today' : inDays === 1 ? 'is tomorrow' : `is in ${inDays} days`;
			say(`birthday:${e.person_id}`, `/people/${e.person_id}`, `${e.title} ${when}.`, `${e.title} ${when}. Sorted a message or a gift yet?`);
		} else if (['deadline', 'exam'].includes(e.kind) && inDays <= 2) {
			const when = inDays === 0 ? 'today' : inDays === 1 ? 'tomorrow' : 'in 2 days';
			say(`soon:${e.id}`, '/calendar', `${e.title} is ${when}.`, `${e.title} is ${when}. Are you ready, honestly?`);
		}
	}

	// Tasks pushed back again and again.
	const pushed = (await db.prepare("SELECT id, title, postponed FROM tasks WHERE status != 'done' AND postponed >= 3 ORDER BY postponed DESC LIMIT 2").all<{ id: string; title: string; postponed: number }>()).results;
	for (const t of pushed)
		say(`postponed:${t.id}`, `/tasks?open=${t.id}`, `You've moved “${t.title}” ${t.postponed} times. Still want it?`, `“${t.title}” has been pushed back ${t.postponed} times. Do it today or let it go.`);

	// Habits on set days, not ticked by the evening.
	if (hour >= 17) {
		for (const h of await listHabits(db, today)) {
			if (h.schedule !== 'days' || h.doneToday || !dueOn(h, today, 0)) continue;
			say(`habit:${h.id}`, '/habits', `It's ${weekdayName(today)}: ${h.name} isn't ticked yet.`, `${weekdayName(today)} is a ${h.name} day and it hasn't happened. There's still time.`);
		}
	}

	// Goals nothing has moved in a week.
	const weekAgo = addDays(today, -7);
	const goals = (await db.prepare("SELECT id, title, milestones, created_at FROM goals WHERE status = 'active'").all<{ id: string; title: string; milestones: string; created_at: string }>()).results;
	for (const g of goals) {
		if (g.created_at.slice(0, 10) > weekAgo) continue;
		const moved =
			parseJson<Milestone[]>(g.milestones, []).some((m) => m.done_at && m.done_at.slice(0, 10) >= weekAgo) ||
			(await db.prepare('SELECT 1 FROM goal_log WHERE goal_id = ? AND date >= ?').bind(g.id, weekAgo).first()) ||
			(await db.prepare('SELECT 1 FROM tasks WHERE goal_id = ? AND completed_at >= ?').bind(g.id, weekAgo).first()) ||
			(await db.prepare('SELECT 1 FROM habit_log l JOIN habits h ON h.id = l.habit_id WHERE h.goal_id = ? AND l.date >= ?').bind(g.id, weekAgo).first());
		if (!moved) say(`goal:${g.id}`, `/goals/${g.id}`, `Nothing toward “${g.title}” this week yet.`, `“${g.title}” hasn't moved in a week. Is it still a goal, or just a wish?`);
	}

	// Weekly habits that can no longer be met unless you start now.
	const daysLeft = 7 - daysBetween(weekStart(today), today);
	for (const h of await listHabits(db, today)) {
		if (h.schedule !== 'weekly') continue;
		const left = h.target_per_week - h.week.done;
		// At risk once every remaining day is needed.
		if (left > 0 && left >= daysLeft)
			say(`week:${h.id}`, '/habits', `${h.name}: ${left} more this week, ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} left.`, `${h.name}: ${left} to go and ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} left. No more "tomorrow".`);
	}

	// People you meant to keep up with.
	for (const p of await listPeople(db, today)) {
		if (!p.overdue) continue;
		const since = p.daysSinceContact === null ? "a while" : `${p.daysSinceContact} days`;
		say(`contact:${p.id}`, `/people/${p.id}`, `It's been ${since} since you caught up with ${p.name}.`, `${since} since you spoke to ${p.name}. A two-minute message counts.`);
	}

	// Decisions to look back on.
	const decisions = (await db.prepare("SELECT id, title FROM notes WHERE type = 'decision' AND revisit_date <= ? AND (outcome IS NULL OR outcome = '')").bind(today).all<{ id: string; title: string }>()).results;
	for (const d of decisions) say(`decision:${d.id}`, `/notes?type=decision&open=${d.id}`, `Time to look back on a decision: “${d.title}”. How did it turn out?`, `You said you'd revisit “${d.title}”. Was your reasoning good?`);

	// Days without writing.
	const last = await db.prepare("SELECT MAX(date) AS d FROM journal WHERE quick = 0 AND type != 'intention'").first<{ d: string | null }>();
	if (last?.d && daysBetween(last.d, today) >= 3) {
		const n = daysBetween(last.d, today);
		say('journal', '/', `You haven't written in ${n} days. A few words is enough.`, `${n} days without a word. What are you avoiding?`);
	}
	return out;
}
