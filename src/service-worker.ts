/// <reference types="@sveltejs/kit" />
/// <reference no-default-lib="true"/>
/// <reference lib="esnext" />
/// <reference lib="webworker" />
// The app shell is cached so Alfred opens instantly and the capture sheet works
// offline. API requests are never cached: journal text is never stored here.
import { build, files, version } from '$service-worker';

const sw = self as unknown as ServiceWorkerGlobalScope;
const CACHE = `alfred-${version}`;
const ASSETS = [...build, ...files];

sw.addEventListener('install', (event) => {
	event.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => sw.skipWaiting()));
});

sw.addEventListener('activate', (event) => {
	event.waitUntil(
		caches
			.keys()
			.then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
			.then(() => sw.clients.claim())
	);
});

sw.addEventListener('fetch', (event) => {
	const req = event.request;
	const url = new URL(req.url);
	if (req.method !== 'GET' || url.origin !== sw.location.origin || url.pathname.startsWith('/api/')) return;
	if (ASSETS.includes(url.pathname)) {
		event.respondWith(caches.match(url.pathname).then((r) => r ?? fetch(req)));
		return;
	}
	if (req.mode === 'navigate') {
		// Pages hold journal text, so they are never cached; offline, show a small shell.
		event.respondWith(
			fetch(req).catch(
				() =>
					new Response(
						'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Alfred</title><body style="font-family:-apple-system,sans-serif;background:#f6f3ee;color:#1f1c18;padding:3rem 1.5rem;text-align:center"><h1 style="font-weight:600">Offline</h1><p>Alfred will be here when you are back online. Anything you already said is safe on this device.</p><p><a href="/">Try again</a></p></body>',
						{ headers: { 'content-type': 'text/html; charset=utf-8' } }
					)
			)
		);
	}
});

// Reminders from Alfred. The payload is only a title, a line and where to go.
sw.addEventListener('push', (event) => {
	let msg: { title?: string; body?: string; url?: string; tag?: string } = {};
	try {
		msg = event.data?.json() ?? {};
	} catch {
		msg = { body: event.data?.text() };
	}
	event.waitUntil(
		sw.registration.showNotification(msg.title || 'Alfred', {
			body: msg.body ?? '',
			tag: msg.tag,
			icon: '/icon-192.png',
			badge: '/icon-192.png',
			// Only a path on Alfred itself: "//other.site" would leave the app.
			data: { url: typeof msg.url === 'string' && /^\/(?![/\\])/.test(msg.url) ? msg.url : '/' }
		})
	);
});

sw.addEventListener('notificationclick', (event) => {
	event.notification.close();
	const target = new URL((event.notification.data?.url as string) ?? '/', sw.location.origin);
	const url = target.origin === sw.location.origin ? target.href : sw.location.origin + '/';
	event.waitUntil(
		(async () => {
			const list = await sw.clients.matchAll({ type: 'window', includeUncontrolled: true });
			const open = list.find((c): c is WindowClient => 'focus' in c && new URL(c.url).origin === sw.location.origin);
			if (open) {
				// navigate() rejects for a window this worker does not control yet: then open a fresh one.
				const moved = await open.navigate(url).catch(() => null);
				if (moved) return void (await moved.focus());
			}
			await sw.clients.openWindow(url);
		})()
	);
});
