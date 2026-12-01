import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

// Patterns now live on Progress, with everything else that looks back.
export const load: PageServerLoad = () => redirect(308, '/progress');
