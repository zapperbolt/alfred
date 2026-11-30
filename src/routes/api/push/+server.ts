import { json } from '@sveltejs/kit';
import { subscribe, vapidKeys } from '$lib/server/push';
import type { RequestHandler } from './$types';

/** The public key a device needs to subscribe. */
export const GET: RequestHandler = async ({ platform }) => json({ key: (await vapidKeys(platform!.env.DB)).publicKey });

/** Saves this device's push subscription. */
export const POST: RequestHandler = async ({ platform, request }) => {
	const ok = await subscribe(platform!.env.DB, ((await request.json().catch(() => ({}))) ?? {}) as never);
	return ok ? json({ ok: true }) : json({ error: 'That subscription was not valid.' }, { status: 400 });
};

/** Forgets this device: { endpoint }. */
export const DELETE: RequestHandler = async ({ platform, request }) => {
	const b = (await request.json().catch(() => ({}))) as { endpoint?: unknown };
	if (typeof b.endpoint === 'string') await platform!.env.DB.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').bind(b.endpoint).run();
	return json({ ok: true });
};
