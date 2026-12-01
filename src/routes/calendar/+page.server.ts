import { monthData } from '$lib/server/calendar';
import { lastNightDifferently } from '$lib/server/checkin';
import { getSettings } from '$lib/server/db';
import { getDay } from '$lib/server/morning';
import { listBlocks } from '$lib/server/records/blocks';
import { listHabits } from '$lib/server/records/habits';
import { listPeople } from '$lib/server/records/people';
import { isIsoDate, localHour, localMinute, todayIn } from '$lib/time';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ platform, url }) => {
	const db = platform!.env.DB;
	const tz = (await getSettings(db)).timezone;
	const now = new Date();
	const today = todayIn(tz, now);
	const m = url.searchParams.get('month');
	const d = url.searchParams.get('day');
	// A day link alone (from Today) opens that day's month.
	const month = m && /^\d{4}-(0[1-9]|1[0-2])$/.test(m) ? m : d && isIsoDate(d) ? d.slice(0, 7) : today.slice(0, 7);
	const day = d && isIsoDate(d) && d.startsWith(month) ? d : today.startsWith(month) ? today : `${month}-01`;
	const hour = localHour(tz, now);
	const [cal, people, blocks, habits, plan, differently] = await Promise.all([
		monthData(db, month),
		listPeople(db, today),
		listBlocks(db, day),
		listHabits(db, day),
		getDay(db, day),
		// Coach senate D20: last night's "do differently", offered on the day it was for, until noon.
		day === today && hour < 12 ? lastNightDifferently(db, day) : Promise.resolve(null)
	]);
	// Things to put on the clock: the day's three and its habits, each ticked through its own record (D18).
	const placed = new Set(blocks.flatMap((b) => [b.habit_id, b.task_id]).filter(Boolean));
	const tray = [
		...(plan?.priorities ?? []).filter((p) => !p.done && !placed.has(p.task_id)).map((p) => ({ title: p.title, task_id: p.task_id, habit_id: null as string | null, category: 'other' })),
		...habits
			.filter((h) => (h.dueToday || h.doneToday) && !placed.has(h.id))
			.map((h) => ({ title: h.name, task_id: null as string | null, habit_id: h.id, category: 'health' }))
	];
	return {
		today,
		month,
		day,
		from: cal.from,
		to: cal.to,
		days: cal.days,
		people: people.map((p) => ({ id: p.id, name: p.name })),
		blocks,
		tray,
		suggestion: differently?.text ?? null,
		minuteNow: hour * 60 + localMinute(tz, now)
	};
};
