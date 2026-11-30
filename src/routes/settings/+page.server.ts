import { fail, redirect } from '@sveltejs/kit';
import { CHAT_MODELS, DEFAULT_CHAT_MODEL } from '$lib/server/ai';
import { checkPasscode, hashPasscode } from '$lib/server/crypto';
import { getSettings, updateSettings } from '$lib/server/db';
import { listPasskeys } from '$lib/server/passkey';
import { SESSION_COOKIE, startSession } from '$lib/server/session';
import { ALFRED_DAILY_NEURONS, usageToday } from '$lib/server/usage';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ platform }) => {
	const env = platform!.env;
	const s = await getSettings(env.DB);
	return {
		passkeys: await listPasskeys(env.DB),
		timezone: s.timezone,
		model: s.ai_model ?? DEFAULT_CHAT_MODEL,
		models: CHAT_MODELS.map((m) => ({ id: m.id, label: m.label })),
		usage: Math.min(100, Math.round(((await usageToday(env.KV)) / ALFRED_DAILY_NEURONS) * 100)),
		lastBackup: s.last_backup_at,
		honest: !!s.honest,
		morningHour: s.morning_hour,
		eveningHour: s.evening_hour,
		dayHours: s.day_hours,
		devices: ((await env.DB.prepare('SELECT COUNT(*) AS n FROM push_subscriptions').first<{ n: number }>())?.n ?? 0) as number
	};
};

export const actions: Actions = {
	timezone: async ({ request, platform }) => {
		const tz = String((await request.formData()).get('timezone') ?? '');
		if (!Intl.supportedValuesOf('timeZone').includes(tz)) return fail(400, { error: 'Pick a timezone from the list.' });
		await updateSettings(platform!.env.DB, { timezone: tz });
		return { saved: 'timezone' };
	},
	alfred: async ({ request, platform }) => {
		const f = await request.formData();
		const hour = (k: string) => {
			const n = Number(f.get(k));
			return Number.isInteger(n) && n >= -1 && n <= 23 ? n : null;
		};
		const morning = hour('morning_hour');
		const evening = hour('evening_hour');
		const day = Number(f.get('day_hours'));
		if (morning === null || evening === null || !(Number.isInteger(day) && day >= 1 && day <= 16)) return fail(400, { error: 'Pick times from the lists.' });
		await updateSettings(platform!.env.DB, { honest: f.get('honest') === 'on' ? 1 : 0, morning_hour: morning, evening_hour: evening, day_hours: day });
		return { saved: 'alfred' };
	},
	model: async ({ request, platform }) => {
		const model = String((await request.formData()).get('model') ?? '');
		if (!CHAT_MODELS.some((m) => m.id === model)) return fail(400, { error: 'Pick a model from the list.' });
		await updateSettings(platform!.env.DB, { ai_model: model });
		return { saved: 'model' };
	},
	passcode: async ({ request, platform, cookies }) => {
		const env = platform!.env;
		const f = await request.formData();
		const s = await getSettings(env.DB);
		if (!(await checkPasscode(String(f.get('current') ?? ''), s.passcode_hash, s.passcode_salt))) return fail(401, { error: 'Your current passcode is not right.' });
		const next = String(f.get('next') ?? '');
		if (next.length < 6) return fail(400, { error: 'Choose a passcode of at least 6 characters.' });
		const { hash, salt } = await hashPasscode(next);
		// A new passcode signs out every other device.
		await updateSettings(env.DB, { passcode_hash: hash, passcode_salt: salt, session_epoch: s.session_epoch + 1 });
		await startSession(cookies, env.SESSION_SECRET, s.session_epoch + 1);
		return { saved: 'passcode' };
	},
	everywhere: async ({ platform, cookies }) => {
		const s = await getSettings(platform!.env.DB);
		await updateSettings(platform!.env.DB, { session_epoch: s.session_epoch + 1 });
		cookies.delete(SESSION_COOKIE, { path: '/' });
		throw redirect(303, '/login');
	}
};
