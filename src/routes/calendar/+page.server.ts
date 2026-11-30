import { monthData } from '$lib/server/calendar';
import { getSettings } from '$lib/server/db';
import { listPeople } from '$lib/server/records/people';
import { isIsoDate, todayIn } from '$lib/time';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ platform, url }) => {
	const db = platform!.env.DB;
	const today = todayIn((await getSettings(db)).timezone);
	const m = url.searchParams.get('month');
	const month = m && /^\d{4}-(0[1-9]|1[0-2])$/.test(m) ? m : today.slice(0, 7);
	const d = url.searchParams.get('day');
	const day = d && isIsoDate(d) && d.startsWith(month) ? d : today.startsWith(month) ? today : `${month}-01`;
	const [cal, people] = await Promise.all([monthData(db, month), listPeople(db, today)]);
	return { today, month, day, from: cal.from, to: cal.to, days: cal.days, people: people.map((p) => ({ id: p.id, name: p.name })) };
};
