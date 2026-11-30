/** Bindings the scheduled handler needs. Filled in by Task 14. */
export interface CronEnv {
	DB: D1Database;
	KV: KVNamespace;
	AI: Ai;
}

/** The hourly job. Task 14 adds the reflection, backup and resume work. */
export async function runHourly(_env: CronEnv, _now: Date): Promise<void> {}
