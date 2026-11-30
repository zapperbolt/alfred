import { getSettings } from '$lib/server/db';
import type { LayoutServerLoad } from './$types';

/** Signed-in pages get the owner's timezone, to show stored UTC times in it. */
export const load: LayoutServerLoad = async ({ locals, platform }) => ({
	authed: locals.authed,
	timezone: locals.authed && platform ? (await getSettings(platform.env.DB)).timezone : null
});
