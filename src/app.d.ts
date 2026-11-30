// See https://svelte.dev/docs/kit/types#app.d.ts
declare global {
	namespace App {
		interface Locals {
			authed: boolean;
		}
		interface Platform {
			env: {
				DB: D1Database;
				KV: KVNamespace;
				AI: Ai;
				SESSION_SECRET: string;
				SETUP_CODE: string;
				/** "1" enables /api/dev/* locally. Never set in production. */
				DEV_TOOLS?: string;
			};
			ctx: ExecutionContext;
		}
	}
}

export {};
