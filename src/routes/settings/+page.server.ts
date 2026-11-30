import { listPasskeys } from '$lib/server/passkey';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ platform }) => {
	return { passkeys: await listPasskeys(platform!.env.DB) };
};
