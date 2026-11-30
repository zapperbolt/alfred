import { exportAll } from '$lib/server/backup';
import { ownerToday } from '$lib/server/db';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ platform }) => {
	const date = await ownerToday(platform!.env.DB);
	return new Response(JSON.stringify({ exported_at: new Date().toISOString(), ...(await exportAll(platform!.env.DB)) }, null, 2), {
		headers: {
			'content-type': 'application/json; charset=utf-8',
			'content-disposition': `attachment; filename="alfred-export-${date}.json"`
		}
	});
};
