import { getSettings } from '$lib/server/db';
import { listOverdue, listTasks, type TaskFilter } from '$lib/server/records/tasks';
import { todayIn } from '$lib/time';
import type { PageServerLoad } from './$types';

const FILTERS: TaskFilter[] = ['today', 'upcoming', 'anytime', 'done'];

export const load: PageServerLoad = async ({ platform, url }) => {
	const db = platform!.env.DB;
	const today = todayIn((await getSettings(db)).timezone);
	const f = url.searchParams.get('f');
	const filter: TaskFilter = FILTERS.includes(f as TaskFilter) ? (f as TaskFilter) : 'today';
	const goals = (await db.prepare("SELECT id, title FROM goals WHERE status = 'active' ORDER BY title").all<{ id: string; title: string }>()).results;
	const overdue = filter === 'today' ? await listOverdue(db, today) : [];
	return { filter, today, tasks: await listTasks(db, filter, today), overdue, goals, open: url.searchParams.get('open') };
};
