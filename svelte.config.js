import adapter from '@sveltejs/adapter-cloudflare';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';

/** @type {import('@sveltejs/kit').Config} */
const config = {
	preprocess: vitePreprocess(),
	kit: {
		// The adapter reads only wrangler.adapter.jsonc, so it writes the SvelteKit
		// worker to .svelte-kit/cloudflare/_worker.js. Deploys use wrangler.jsonc,
		// whose main (worker/index.ts) wraps that file and adds the cron handler.
		adapter: adapter({ config: 'wrangler.adapter.jsonc' }),
		// Check for a new deploy every minute so the home-screen app picks it up.
		version: { pollInterval: 60_000 },
		// SvelteKit's default CSRF origin check stays ON.
		csp: {
			mode: 'auto',
			directives: {
				'default-src': ['self'],
				'script-src': ['self'],
				'style-src': ['self', 'unsafe-inline'],
				'img-src': ['self', 'data:'],
				'media-src': ['self', 'blob:'],
				'connect-src': ['self'],
				'frame-ancestors': ['none'],
				'base-uri': ['self'],
				'form-action': ['self']
			}
		}
	}
};

export default config;
