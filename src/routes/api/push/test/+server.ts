import { json } from '@sveltejs/kit';
import { sendPush } from '$lib/server/push';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ platform }) => {
	const n = await sendPush(platform!.env.DB, { title: 'Alfred', body: "Notifications are on. I'll keep an eye on things.", url: '/', tag: 'test' });
	return json({ sent: n });
};
