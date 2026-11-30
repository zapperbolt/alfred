import { listGoals } from '$lib/server/records/goals';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ platform }) => ({ goals: await listGoals(platform!.env.DB) });
