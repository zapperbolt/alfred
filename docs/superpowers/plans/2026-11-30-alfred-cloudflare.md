# Alfred on Cloudflare Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild Alfred as a single-user SvelteKit web app on Cloudflare Workers at `alfred.trail.gripe`. It keeps voice and text capture, AI sorting with review, and filing; it is now the home for tasks, goals, habits, journal and notes, and adds a nightly reflection and Ask Alfred.

**Architecture:** One Worker (SvelteKit via `@sveltejs/adapter-cloudflare`, wrapped by `worker/index.ts` to add cron), with D1 `alfred`, KV, and the Workers AI binding. Server logic lives in small, pure-ish modules under `src/lib/server/` that take `D1Database` / `KVNamespace` / `AiRunner` as arguments, so Vitest can run them against `node:sqlite` and fakes. The client keeps an IndexedDB outbox, so no capture is ever lost.

**Tech Stack:** SvelteKit 2, Svelte 5 (runes), TypeScript, Tailwind 4, Vitest 3, Wrangler 4, D1 (SQLite + FTS5), KV, Workers AI. Versions are pinned to Trail's `package.json` (the read-only clone is at `C:\Users\Intern\AppData\Local\Temp\claude\eb0e8e47cc9b2c12\df8e13c2-229d-4303-a914-7b48bddfc739\scratchpad\trail`, called **TRAIL** below).

**Spec:** `docs/superpowers/specs/2026-11-30-alfred-cloudflare-design.md`. Read it before any task.

## Senate amendments (binding — read before every task)

`docs/senate/alfred-features-RATIFIED.md` is binding. Where it conflicts with a task below, **the ratified doc wins**. The changes per task are listed here, followed by the new tasks. `Dn` refers to the ratified decisions and `Rn` to the rejected options.

- **Task 2 (schema):** add the following to `0001_init.sql`.
  - `journal`: `clean_method TEXT NOT NULL DEFAULT 'mechanical'` (`mechanical|ai|owner`), `clean_model TEXT`, `clean_version INTEGER`, `applied_edits TEXT` (JSON), `quick INTEGER NOT NULL DEFAULT 0`, `mood INTEGER` (1–5, nullable). Extend `type` with `intention`.
  - `habits.minimum TEXT`; `habit_log.minimum INTEGER NOT NULL DEFAULT 0`.
  - `tasks.hold INTEGER NOT NULL DEFAULT 0`, `tasks.follow_up TEXT` (`null|asked|done|still_on|let_go`), `tasks.follow_up_at TEXT`.
  - `settings.last_capture_at TEXT`.
  - `search` indexes both the raw text (kind `capture`) and the cleaned text (kind `journal`).
  - Push tables are **not** added here. They go in Task 18.
- **Task 4 (AI):**
  - Add `CLEAN_MODEL` (default `@cf/google/gemma-4-26b-a4b-it`, confirmed by the Task 5b golden run).
  - Add `AiUse` `'clean'`. `allowed(state,'clean')` needs `ok` (D20).
  - Cleanup calls **never retry**.
- **Task 5 (extraction):**
  - The AI's kinds become `['task','goal','habit','habit_checkin','idea','memory','note']`. `journal` is removed (D1).
  - Extraction reads `raw_input` only.
  - The prompt wraps the entry in `<<<ENTRY … ENTRY>>>` and states that it is data, not instructions (D7).
  - `ProposedItem` loses `journal`. `validateProposal` never fails the proposal over one bad item; it drops that item.
- **NEW Task 5b (below):** cleanup, meaning the mechanical clean, the edit guard and the golden set.
- **Task 6 (captures):**
  - `createCapture` writes the capture **and** its `journal` row in one batch. The body is `mechanicalClean(raw)`, the title is `titleFrom(raw)`, and the date is today in the owner's timezone (D1, D2). It also updates `settings.last_capture_at`.
  - `processCapture` runs extraction and, if `allowed('clean')` and the entry is ≤1,500 words, cleanup.
  - The cleanup result is applied with `applyEdits`. If it passes the guard, the journal row gets `clean_method='ai'`, `clean_model`, `clean_version=CLEAN_VERSION` and `applied_edits`. **Code never overwrites a journal row whose `clean_method` is `ai` or `owner`** (D4).
  - Quick rule (D9): ≤25 words and every extracted item is a task gives `journal.quick=1`.
- **Task 7 (filing):**
  - Filing comes from chips. `fileCapture(db, id, items, tz, now)` keeps its signature, but `items` never contains `journal`.
  - Task items carry `hold: boolean` (D15). At most 3 open holds: a 4th "Hold me to this" returns 409 "You're already holding 3 — let one go first".
  - Nothing auto-files (D8).
- **Task 8 (records):**
  - Replace `habitStreak` with `weeksOnTarget(logDates: string[], today: string, targetPerWeek: number): number`. It counts consecutive **completed** weeks before the current one that met the target, plus 1 if the current week has already met it (D13).
  - The `habitStreak` tests are removed. New tests:
    - a daily habit (target 7) with 6 of 7 last week gives 0 and never shows a reset day count;
    - target 3 with 3, 4 and 3 in the last three weeks gives 3.
  - `toggleHabitLog(db, habitId, date, minimum = false)`.
  - Add `updateJournalBody(db, id, body)`, which sets `clean_method='owner'`.
- **Task 9 (client capture):**
  - The recorder uses `MediaRecorder.start(5000)`. Each chunk is saved to IndexedDB under the recording's `client_id`. It finalises on `visibilitychange`→hidden, and chains into a new segment at 5:00 instead of stopping (D10).
  - Segments are transcribed one by one and joined with a space.
  - Test: `recorder keeps chunks when hidden`. Simulate 3 chunks and a hidden event; the store holds 3 chunks and the item is marked finalised.
  - The `ReviewCard` is replaced by `EntryPage.svelte` (the saved page, an **As said** toggle, a "Tidied" marker that never swaps text mid-read, and faint underlines for changed words) plus `NoticedChips.svelte`. NoticedChips shows at most 3 one-tap chips, a "Hold me to this" toggle on task chips, duplicates unticked, and the clarifying question inline (D4, D8).
- **Task 10 (Today):** page mode (D12).
  - `loadToday` returns these fields:
    - `mode: 'morning'|'day'|'evening'`: `morning` from 04:00 to 11:59; `evening` from 18:00 onwards, until 03:59 the next day; `day` otherwise.
    - `prompt: string`: from `src/lib/prompts.ts`, a deterministic pick per date.
    - `intention: Journal|null`, `followUps: Task[]` (at most 1 shown), `noticedCount: number` (chips under 48 h old).
    - `welcomeBack: boolean`: no capture for ≥3 days, using `settings.last_capture_at`. When true, `tasks` excludes overdue and `atRisk` is empty.
    - `weekInWords: WeekInWords|null`: Sunday from 18:00 and all of Monday.
  - No streak numbers, red counts, badges or confetti (R13). "Needs review" is gone.
  - Add tests:
    - `welcome back hides overdue`;
    - `evening mode at 18:00 SGT`;
    - `week in words only Sunday evening and Monday`;
    - `followUps only for hold=1 and asked once`.
- **Task 11 (Habits):**
  - Each row shows "x of y this week" and "n weeks on target". There is no day-streak number anywhere.
  - Missed days are hollow, never red.
  - A "Did the minimum" long-press option appears when `minimum` is set, and shows as a dot.
- **Task 12 (Journal):**
  - Entry pages use `EntryPage.svelte` (As said / Tidied, an owner-edit button).
  - The timeline hides entries with `quick=1`. The Inbox shows them, with an "Add to journal" button.
  - Mood, if set, is shown as a small, quiet number.
- **Task 14 (reflection):**
  - The learnings schema becomes `{ items: { quote: string; source_id: string; question: string }[] }`.
  - `validateLearnings(v, sources)` keeps an item only if all of these hold:
    - `quote` is an exact normalised substring of the source's raw or clean text;
    - `question` is ≤20 words and ends with "?";
    - no banned phrase appears (`journey`, `it's important`, `remember to`, `embrace`, `self-care`, `you've got this`).
  - The items are rendered from a template: `On {weekday} you said: "{quote}" [journal:{id}]` followed by the question.
  - The briefing is built **in code**, not by AI. It lists what's due today and one intention, never slips or overdue items. `atRisk` appears only on Mondays (D16).
  - A follow-up that has been asked and gets no answer by the next day lapses to `null` silently (D15).
  - Add tests:
    - an invented quote is dropped;
    - a banned phrase is dropped;
    - the briefing never contains "overdue".
- **Task 15 (local check):** add two steps.
  - (a) Run the golden cleanup set against the real model via the dev-only route from Task 5b, and record the result in the README.
  - (b) **Device test.** On the owner's iPhone home-screen app, close and reopen the app twice, tapping the mic each time. If iOS asks for mic permission again, switch the setting `MIC_AUTOSTART` to `false` (the sheet then opens with a big Speak button) and note it (D11).
- **NEW Task 17 (below):** rituals and prompts.
- **NEW Task 18 (Phase 2, after Task 16 deploy):** push reminders.

## Global Constraints

- Domain: `alfred.trail.gripe`, route `{ "pattern": "alfred.trail.gripe", "custom_domain": true }`. Set `workers_dev: false` and `preview_urls: false`. **No `account_id`** in config.
- Separate from Trail: its own Worker name `alfred`, its own D1 `alfred` and its own KV. Never import from, or change anything in, TRAIL. Copy files instead.
- No outside AI or API: only `env.AI` (Workers AI).
- Single user: no `user_id` columns.
- Default timezone is `Asia/Singapore`, stored in `settings.timezone`. Every "today" uses it.
- `captures.raw_input` is written once and never updated.
- Never log capture text, journal text or AI prompts or outputs. Observability: logs `enabled: true`, `persist: false`.
- Secrets (Wrangler): `SESSION_SECRET` and `SETUP_CODE`. Local values go in `.dev.vars`, which git ignores; `.dev.vars.example` lists the names.
- AI usage guard: Alfred's cap is **50% of the account's free daily Workers AI allowance**. At ≥70% of that cap, Ask, reflection and Generate now pause. At ≥100%, sorting and transcription pause too. The counter resets at 00:00 UTC.
- Copy is in British English. Tap targets are ≥44 px. Light and dark mode follow the system.
- Fonts are Fraunces (headings) and Instrument Sans (body) via `@fontsource-variable/*`, as in TRAIL.
- **Deviation from spec, decided here:** sessions use TRAIL's stateless HMAC-signed cookie, not a `sessions` table. To sign out everywhere, the `settings.session_epoch` value is bumped. Changing the passcode or using "Sign out everywhere" bumps it. The cookie lasts 90 days and renews when older than 7 days.

## Review Focus

1. **Safari audio.** On iPhone, `MediaRecorder` gives `audio/mp4`. The server must accept it, and a denied mic permission must show "Allow the microphone in Settings → Safari" plus a text box. It must not fail silently. This is tested in Task 6 (`transcribe accepts audio/mp4`) and Task 9 (`recorder reports permission denied`).
2. **Double submit.** A double tap, or the outbox resending after a lost response, must not create two captures or file twice. This is tested in Task 6 (`same client_id returns same capture`) and Task 7 (`filing twice writes once`).
3. **AI made-up references.** IDs that aren't in the context, impossible dates (`2026-02-30`), unknown kinds or priorities: each is nulled or dropped, never trusted. This is tested in Task 5.
4. **Midnight in Singapore.** A capture at 23:50 SGT is "today" in SGT, not UTC. A habit ticked at 00:10 SGT counts for the new day. The reflection runs once at 03:00 SGT. This is tested in Task 1 (time) and Task 14 (`reflection due once`).
5. **Signed out with unsent captures.** A 401 from `/api/captures` keeps the outbox items, and they send after sign-in. This is tested in Task 9 (`flush keeps items on 401`).

---

### Task 1: Scaffold the app and remove the old one

**Files:**
- Delete: `backend/`, `frontend/` (but first copy `frontend/public/icon-192.png`, `icon-512.png`, `apple-touch-icon.png` and `icon.svg` into `static/`), `ios/`, `supabase/`, `render.yaml`, `.claude/launch.json`
- Create: `package.json`, `.npmrc`, `.gitignore`, `svelte.config.js`, `vite.config.ts`, `tsconfig.json`, `wrangler.adapter.jsonc`, `wrangler.jsonc`, `worker/index.ts`, `.dev.vars.example`, `src/app.html`, `src/app.css`, `src/app.d.ts`, `src/routes/+layout.svelte`, `src/routes/+page.svelte` (placeholder "Alfred"), `src/lib/time.ts`
- Test: `src/lib/time.test.ts`

**Interfaces:**
- Produces (`src/lib/time.ts`):
  - `todayIn(tz: string, now?: Date): string` (YYYY-MM-DD)
  - `localHour(tz: string, now?: Date): number`
  - `localWeekday(tz: string, now?: Date): number` (0 = Sunday)
  - `addDays(date: string, n: number): string`
  - `isIsoDate(s: unknown): s is string` (a real calendar date)
  - `weekStart(date: string): string` (the Monday of that week)
  - `nowLocalLabel(tz: string, now?: Date): string`, e.g. `"Monday 2026-11-30 09:15"`
  - `daysBetween(a: string, b: string): number`
- Produces (`src/app.d.ts`): `App.Platform.env` has `DB: D1Database; KV: KVNamespace; AI: Ai; SESSION_SECRET: string; SETUP_CODE: string`, and `App.Platform.ctx: ExecutionContext`; `App.Locals` has `authed: boolean`.

- [ ] **Step 1: Copy the icons, then delete the old app.** Run `git rm -r backend frontend ios supabase render.yaml .claude/launch.json` after copying the four icon files into `static/`.
- [ ] **Step 2: Create the config files**, modelled on TRAIL's `package.json`, `svelte.config.js` (same CSP and `version.pollInterval`), `vite.config.ts`, `tsconfig.json`, `.gitignore`, `.npmrc` and `wrangler.adapter.jsonc` (with `name: "alfred"`). Drop TRAIL-only dependencies (`html-to-text`, `postal-mime`, `unpdf`). Scripts: `dev`, `build`, `check`, `test`, `db:migrate:local` (`wrangler d1 migrations apply alfred --local`), `db:migrate:remote`, `cf:dev` (`npm run build && wrangler dev`).
- [ ] **Step 3: Create `wrangler.jsonc`.**

```jsonc
{
	"$schema": "node_modules/wrangler/config-schema.json",
	"name": "alfred",
	"main": "worker/index.ts",
	"compatibility_date": "2025-09-01",
	"compatibility_flags": ["nodejs_compat"],
	"assets": { "binding": "ASSETS", "directory": ".svelte-kit/cloudflare" },
	"routes": [{ "pattern": "alfred.trail.gripe", "custom_domain": true }],
	"workers_dev": false,
	"preview_urls": false,
	"d1_databases": [{ "binding": "DB", "database_name": "alfred", "database_id": "REPLACE_AT_DEPLOY", "migrations_dir": "migrations" }],
	"kv_namespaces": [{ "binding": "KV", "id": "REPLACE_AT_DEPLOY" }],
	"ai": { "binding": "AI" },
	"triggers": { "crons": ["0 * * * *"] },
	"observability": { "logs": { "enabled": true, "persist": false } }
}
```

- [ ] **Step 4: Create `worker/index.ts`.** It default-exports `{ fetch: app.fetch, scheduled(event, env, ctx) { ctx.waitUntil(runHourly(env, new Date(event.scheduledTime))) } }`. For now, `runHourly` is imported from `src/lib/server/cron.ts`, which Task 14 fills in; create it here as `export async function runHourly(env: CronEnv, now: Date): Promise<void> {}`.
- [ ] **Step 5: Write the failing test** `src/lib/time.test.ts`:

```ts
expect(todayIn('Asia/Singapore', new Date('2026-11-30T15:50:00Z'))).toBe('2026-11-30'); // 23:50 SGT
expect(todayIn('Asia/Singapore', new Date('2026-11-30T16:10:00Z'))).toBe('2026-12-01'); // 00:10 SGT
expect(localHour('Asia/Singapore', new Date('2026-11-29T19:00:00Z'))).toBe(3);
expect(isIsoDate('2026-02-30')).toBe(false);
expect(isIsoDate('2026-02-28')).toBe(true);
expect(isIsoDate('30/11/2026')).toBe(false);
expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
expect(weekStart('2026-12-06')).toBe('2026-11-30'); // Sunday → Monday
expect(daysBetween('2026-11-28', '2026-11-30')).toBe(2);
expect(nowLocalLabel('Asia/Singapore', new Date('2026-11-30T01:15:00Z'))).toBe('Monday 2026-11-30 09:15');
```

- [ ] **Step 6: Run it.** Run `npm install`, then `npx vitest run src/lib/time.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 7: Implement `src/lib/time.ts`** using `Intl.DateTimeFormat('en-CA', { timeZone, ... }).formatToParts`. Do date arithmetic on UTC-noon `Date`s so it is safe across DST.
- [ ] **Step 8: Verify.** Run `npx vitest run`, then `npm run check`, then `npm run build`. Expected: tests PASS, 0 check errors, the build writes `.svelte-kit/cloudflare/_worker.js`.
- [ ] **Step 9: Commit.** Message: `Replace old Alfred with SvelteKit-on-Workers scaffold`.

### Task 2: Database schema, test shim and search index

**Files:**
- Create: `migrations/0001_init.sql`, `src/lib/server/testdb.ts`, `src/lib/server/db.ts`, `src/lib/server/search.ts`
- Test: `src/lib/server/db.test.ts`, `src/lib/server/search.test.ts`

**Interfaces:**
- Produces (`db.ts`):
  - `newId(): string`
  - `type Settings = { timezone: string; passcode_hash: string | null; passcode_salt: string | null; ai_model: string | null; session_epoch: number; last_backup_at: string | null }`
  - `getSettings(db): Promise<Settings>` (it creates the single row if missing)
  - `updateSettings(db, patch: Partial<Settings>): Promise<void>`
  - `const KINDS = ['task','goal','habit','habit_checkin','journal','idea','memory','note'] as const`
  - `type Kind`
- Produces (`search.ts`):
  - `type SearchKind = 'capture'|'task'|'goal'|'habit'|'journal'|'note'`
  - `indexStmt(db, kind: SearchKind, refId: string, title: string, body: string, date: string | null): D1PreparedStatement[]` (a delete followed by an insert, both to add to a batch)
  - `unindexStmt(db, kind, refId): D1PreparedStatement`
  - `search(db, query: string, limit = 20): Promise<{ kind: SearchKind; ref_id: string; title: string; snippet: string; date: string | null }[]>`
- Produces (`testdb.ts`): `testDb(): D1Database` and `testKv(): KVNamespace`, ported from TRAIL `src/lib/server/testdb.ts`. **Change:** `batch` runs inside `BEGIN`/`COMMIT` and does `ROLLBACK` on error, so it is atomic like D1.

- [ ] **Step 1: Write `migrations/0001_init.sql`** with the tables from the spec's data model table. Leave out `sessions`. Add these to `settings`: a `session_epoch INTEGER NOT NULL DEFAULT 1` column, a `last_backup_at TEXT` column, and `id INTEGER PRIMARY KEY CHECK (id = 1)`. Also add `UNIQUE(captures.client_id)` and `UNIQUE(habit_log.habit_id, habit_log.date)`, and give the `REFERENCES` clauses `ON DELETE SET NULL` for `goal_id` and `source_capture_id` and `ON DELETE CASCADE` for `habit_log.habit_id`. Add `captures.status` values `waiting` (the AI is paused) alongside the spec's list, and a `captures.filed_refs TEXT` column (JSON, used in Task 7). Add the FTS table `CREATE VIRTUAL TABLE search USING fts5(kind UNINDEXED, ref_id UNINDEXED, title, body, date UNINDEXED, tokenize='porter unicode61')`. Indexes: `tasks(status, due_date)`, `journal(date)`, `habit_log(date)`, `captures(status, created_at)`.
- [ ] **Step 2: Write failing tests.**
  - `db.test.ts`:
    - `getSettings` on a fresh DB returns `timezone: 'Asia/Singapore'` and `session_epoch: 1`;
    - `updateSettings({timezone:'Europe/London'})` persists;
    - `testDb().batch` rolls back every statement when the second one violates `UNIQUE(captures.client_id)`.
  - `search.test.ts`:
    - after a batch of `indexStmt(db,'task','t1','Book dentist','call before Friday',null)`, `search(db,'dentist')` returns `[{kind:'task', ref_id:'t1', ...}]`;
    - `search(db,'dentists')` also matches (porter);
    - after `unindexStmt`, the search returns `[]`;
    - `search(db,'"unbalanced')` returns `[]` and does not throw (the user's query is quoted per token).
- [ ] **Step 3: Run them.** Run `npx vitest run src/lib/server`. Expected: FAIL.
- [ ] **Step 4: Implement `db.ts`, `search.ts` and `testdb.ts`.** `search` turns user input into FTS syntax by splitting on whitespace, stripping `"`, and wrapping each token as `"tok"*`, joined by spaces. It uses `snippet(search, 3, '', '', '…', 12)`.
- [ ] **Step 5: Verify.** Run `npx vitest run src/lib/server`. Expected: PASS. (Node 22's `node:sqlite` includes FTS5. If it doesn't, stop and report.)
- [ ] **Step 6: Commit.** Message: `Add D1 schema, test shim and search index`.

### Task 3: Sign-in (setup code, passcode, passkeys, sessions)

**Files:**
- Create: `src/lib/b64url.ts` (copied from TRAIL), `src/lib/server/crypto.ts` (copied from TRAIL, plus PBKDF2), `src/lib/server/session.ts`, `src/lib/server/passkey.ts` (ported; `user_id` removed), `src/hooks.server.ts`, `src/routes/setup/+page.svelte`, `src/routes/setup/+page.server.ts`, `src/routes/login/+page.svelte`, `src/routes/login/+page.server.ts`, `src/routes/login/passkey/+server.ts`, `src/routes/logout/+server.ts`, `src/routes/settings/passkey/+server.ts` (registration, ported from TRAIL)
- Test: `src/lib/server/crypto.test.ts`, `src/lib/server/session.test.ts`, `src/lib/server/passkey.test.ts` (ported)

**Interfaces:**
- Consumes: `getSettings` and `updateSettings` (Task 2).
- Produces:
  - `hashPasscode(passcode: string, salt?: string): Promise<{ hash: string; salt: string }>` (PBKDF2-SHA256, 100 000 iterations, 32 bytes, hex)
  - `checkPasscode(passcode, hash, salt): Promise<boolean>` (timing-safe)
  - `SESSION_COOKIE = 'alfred_session'`, `SESSION_DAYS = 90`
  - `createSession(secret, epoch, nowMs?): Promise<string>` (token `${exp}.${epoch}.${hmac}`)
  - `verifySession(secret, token, epoch, nowMs?): Promise<{ exp: number } | null>`
  - `startSession(cookies, secret, epoch)`
  - `isLockedOut`, `recordFailure` and `clearFailures`, as in TRAIL (5 failures / 15 min, keyed `lock:<ip>`)
  - The passkey functions keep TRAIL's names and signatures. `listPasskeys(db)` takes no `userId`.
  - `hooks.server.ts`:
    - PUBLIC paths are `/login`, `/login/passkey`, `/setup`, `/manifest.webmanifest`, `/service-worker.js`, `/icon-*` and `/apple-touch-icon.png`.
    - With no passcode set yet, every non-public path redirects to `/setup`. Once a passcode is set, `/setup` returns 404.
    - Headers are as in TRAIL (`cache-control: private, no-store` on non-public, `referrer-policy`, `nosniff`).
    - `/api/*` without a session returns **401 JSON**, not a redirect.

- [ ] **Step 1: Port TRAIL's `passkey.test.ts`**, with `user_id` removed and the origin set to `https://alfred.trail.gripe`.
- [ ] **Step 2: Write failing tests.**
  - `crypto.test.ts`:
    - `checkPasscode('1234', ...hashPasscode('1234'))` is true;
    - the wrong code is false;
    - two hashes of the same code get different salts.
  - `session.test.ts`:
    - the token verifies with the same epoch;
    - a different epoch gives `null`;
    - expired gives `null`;
    - a tampered signature gives `null`;
    - `undefined` gives `null`.
- [ ] **Step 3: Run them.** Run `npx vitest run src/lib/server`. Expected: the new tests FAIL.
- [ ] **Step 4: Implement the modules.**
  - `/setup` form action: checks `SETUP_CODE` (timing-safe, counted by the lockout), requires a passcode of 6 or more characters, stores the hash and salt, starts a session, and redirects to `/settings?passkey=1`, which offers "Add Face ID / Touch ID".
  - `/login`: a passkey button plus a passcode form, ported from TRAIL's page and endpoint. The RP ID is `url.hostname`.
  - `/logout` POST clears the cookie. `POST /settings` "Sign out everywhere" bumps `session_epoch`.
- [ ] **Step 5: Verify.** Run `npx vitest run`, then `npm run check`. Expected: PASS and 0 errors.
- [ ] **Step 6: Commit.** Message: `Add setup, passcode, passkey sign-in and sessions`.

### Task 4: Workers AI wrapper and usage guard

**Files:**
- Create: `src/lib/server/ai.ts`, `src/lib/server/usage.ts`
- Test: `src/lib/server/ai.test.ts`, `src/lib/server/usage.test.ts`

**Interfaces:**
- Produces (`ai.ts`):
  - `interface AiRunner { run(model: string, input: Record<string, unknown>): Promise<unknown> }`
  - `CHAT_MODELS: { id: string; label: string; inPerM: number; outPerM: number }[]` (neurons per million tokens)
  - `DEFAULT_CHAT_MODEL: string`
  - `WHISPER_MODEL: string`, `WHISPER_NEURONS_PER_MIN: number`
  - `runJson<T>(ai, kv, model, system: string, user: string, schema: object, coerce: (v: unknown) => T | null, opts?: { maxTokens?: number }): Promise<{ ok: true; value: T } | { ok: false; reason: 'paused' | 'invalid' | 'error' | 'quota' }>`. It retries once on `invalid` and records usage after every call.
  - `runText(ai, kv, model, system, user, opts?): Promise<{ ok: true; text: string } | { ok: false; reason: 'paused' | 'error' | 'quota' }>`
  - `transcribe(ai, kv, audio: ArrayBuffer): Promise<{ ok: true; text: string } | { ok: false; reason: 'paused' | 'error' | 'quota' }>`
- Produces (`usage.ts`):
  - `ALFRED_DAILY_NEURONS: number` (50% of the free allowance)
  - `usageToday(kv, now?): Promise<number>`
  - `recordUsage(kv, neurons: number, now?): Promise<void>` (key `ai:<UTC YYYY-MM-DD>`, TTL 2 days)
  - `aiState(kv, now?): Promise<'ok' | 'low' | 'out'>` (`low` at ≥70%, `out` at ≥100%)
  - `markQuotaHit(kv, now?)` (sets the usage to the cap, so the state becomes `out` for the rest of the UTC day)
  - `type AiUse = 'sort' | 'transcribe' | 'extra'`
  - `allowed(state, use: AiUse): boolean`. `extra` covers Ask, reflection and Generate now, and needs `ok`; `sort` and `transcribe` need not-`out`.

- [ ] **Step 1: Check the live catalogue.** Read the current Workers AI models list (developers.cloudflare.com/workers-ai/models/) and pricing (developers.cloudflare.com/workers-ai/platform/pricing/).
  - Record the free daily neuron allowance, and the neurons per million tokens for `@cf/meta/llama-3.3-70b-instruct-fp8-fast`.
  - Find any stronger chat model that supports `response_format: json_schema` at a similar or lower neuron cost.
  - Find the Whisper model ID (expected `@cf/openai/whisper-large-v3-turbo`) and its cost per audio minute.
  - Put the values, with a dated source comment, in `ai.ts` and `usage.ts`. If the 70B model would allow fewer than about 20 captures a day within Alfred's cap (assume 2 000 tokens in and 600 out per capture), make a cheaper JSON-capable model the default and keep 70B as an option.
- [ ] **Step 2: Write failing tests**, with a fake `AiRunner` and `testKv()`.
  - `usage.test.ts`:
    - the state is `ok` at 0;
    - `low` at 70% of the cap;
    - `out` at 100%;
    - the counter for a new UTC day is 0;
    - `allowed('low','sort')` is true and `allowed('low','extra')` is false.
  - `ai.test.ts`:
    - `runJson` returns the coerced value from `{response: '{"a":1}'}` and from `{response: {a:1}}`;
    - it retries once when the first response doesn't coerce, and returns `invalid` after two bad ones;
    - it returns `paused` without calling `run` when the state is `out`;
    - a thrown error whose message contains `"daily free allocation"` or status 429 returns `quota` and makes `aiState` `out`;
    - usage is recorded from `usage.prompt_tokens` and `usage.completion_tokens` when present.
- [ ] **Step 3: Run them.** Run `npx vitest run src/lib/server/ai.test.ts src/lib/server/usage.test.ts`. Expected: FAIL.
- [ ] **Step 4: Implement both modules.**
  - Chat input is `{ messages: [{role:'system',...},{role:'user',...}], response_format: { type: 'json_schema', json_schema: schema }, max_tokens }`. `coerce` gets the parsed object (string responses are parsed by extracting the first `{...}`, as in TRAIL's `extract.ts`).
  - When usage isn't reported, estimate tokens as characters ÷ 4.
  - `transcribe` sends `{ audio: base64(audio) }` and estimates the duration from the byte size (assume 16 kB/s).
- [ ] **Step 5: Verify.** Run `npx vitest run`. Expected: PASS.
- [ ] **Step 6: Commit.** Message: `Add Workers AI wrapper with shared-allowance guard`.

### Task 5: Extraction (prompt, context, validation)

**Files:**
- Create: `src/lib/server/extract.ts`, `src/lib/extraction-schema.ts` (the JSON schema, carried over from the old `ios/Alfred/ExtractionSchema.json`, which is in git history at commit `5786930`; recover it with `git show 5786930:ios/Alfred/ExtractionSchema.json`)
- Test: `src/lib/server/extract.test.ts`

**Interfaces:**
- Consumes: `runJson` and `AiRunner` (Task 4), and `todayIn` and `isIsoDate` (Task 1).
- Produces:
  - `type ProposedItem = { kind: Kind; title: string; details: string; intent: 'commitment'|'passing_thought'|'observation'|'reflection'|'reference'; due_date: string|null; priority: 'high'|'medium'|'low'|null; project: string|null; horizon: 'short_term'|'long_term'|null; frequency: string|null; entry_date: string|null; tags: string[]; related_goal_id: string|null; related_habit_id: string|null; duplicate_of_id: string|null; include: boolean }`
  - `type Proposal = { summary: string; items: ProposedItem[]; clarifying_question: string|null }`
  - `type ExtractContext = { now: string; today: string; timezone: string; tasks: {id,title,due_date,project}[]; goals: {id,title}[]; habits: {id,name}[] }`
  - `loadContext(db, tz, now?): Promise<ExtractContext>` (open tasks, i.e. status ≠ done, newest 100; goals with status `active`; habits with `active=1`)
  - `buildUserMessage(raw: string, ctx: ExtractContext, answers: string[]): string`
  - `SYSTEM_PROMPT: string`
  - `validateProposal(v: unknown, ctx: ExtractContext): Proposal | null`
  - `extract(ai, kv, model, raw, ctx, answers): ReturnType<typeof runJson<Proposal>>`

- [ ] **Step 1: Write failing tests** (`extract.test.ts`, with a context of one task `t1`, one goal `g1` and one habit `h1`):
  - `validateProposal` keeps a valid task item and sets `include: true`;
  - it sets `include: false` when `duplicate_of_id` is `'t1'`;
  - an unknown `duplicate_of_id: 'zzz'` becomes `null`;
  - an unknown `related_goal_id` becomes `null`;
  - `habit_checkin` with an unknown `related_habit_id` becomes kind `note` (the original text is kept in `details`);
  - `due_date: '2026-02-30'` becomes `null`, and `priority: 'urgent'` becomes `null`;
  - `kind: 'reminder'` is dropped, and if no items remain the result has `items: []`;
  - `title` is trimmed and capped at 200 characters, and `tags` are capped at 8 lowercase strings;
  - a non-object returns `null`, and a missing `summary` returns `null`;
  - `buildUserMessage` contains `ctx.now`, the timezone, `[t1]`, the raw input, and each answer prefixed `Answer:`.
- [ ] **Step 2: Run them.** Run `npx vitest run src/lib/server/extract.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement it.**
  - `SYSTEM_PROMPT` is short rules for a mid-size model: split the input into items, use the user's own words for titles, and resolve relative dates against `now` in `timezone`.
  - It sets `duplicate_of_id` only for a near-identical open item, links `related_goal_id` only to a listed goal, and makes a check-in only for a listed habit.
  - It asks `clarifying_question` only when a wrong guess would mis-file something. Otherwise it is `null`.
  - The prompt includes 3 worked examples: a two-task ramble with "next Friday"; a journal entry plus a habit check-in; a vague input that needs a question.
- [ ] **Step 4: Verify.** Run `npx vitest run`. Expected: PASS.
- [ ] **Step 5: Commit.** Message: `Add extraction prompt, context and strict validation`.

### Task 6: Captures lifecycle and API (including transcription)

**Files:**
- Create: `src/lib/server/captures.ts`, `src/routes/api/captures/+server.ts` (GET list, POST create), `src/routes/api/captures/[id]/+server.ts` (GET), `src/routes/api/captures/[id]/[action]/+server.ts` (POST `answer` | `retry` | `discard` | `note` | `file`), `src/routes/api/transcribe/+server.ts`
- Test: `src/lib/server/captures.test.ts`, `src/routes/api/transcribe/transcribe.test.ts`

**Interfaces:**
- Consumes: Tasks 2, 4 and 5. `fileCapture` comes from Task 7 (the `file` and `note` actions call it; write Task 7 before wiring those two actions, or stub them as 501 until then).
- Produces:
  - `type CaptureStatus = 'processing'|'waiting'|'question'|'review'|'failed'|'filed'|'discarded'`
  - `type Capture = { id; client_id; raw_input; source: 'voice'|'text'; status: CaptureStatus; summary: string|null; question: string|null; answers: string[]; proposal: Proposal|null; error: string|null; created_at; processed_at: string|null; filed_at: string|null }`
  - `createCapture(db, input: { client_id: string; raw_input: string; source }): Promise<{ capture: Capture; created: boolean }>` (`INSERT ... ON CONFLICT(client_id) DO NOTHING`, then select)
  - `processCapture(env: { DB; KV; AI }, id: string, now?): Promise<Capture>`:
    - it loads the settings and model;
    - if the AI state doesn't allow `sort`, the status becomes `waiting`;
    - otherwise it extracts: `question` if the proposal has a question, `review` otherwise; `failed` with `error` on `invalid`/`error`; `waiting` on `paused`/`quota`;
    - it also indexes the raw input in search (`kind 'capture'`).
  - `getCapture(db, id)`
  - `listCaptures(db, { status?: CaptureStatus[]; limit?: number })`
  - `answerCapture(env, id, answer: string)` (appends to `answers`, then processes again)
  - `discardCapture(db, id)`
  - `failStale(db, now?)` (`processing` older than 90 s becomes `failed` with "Took too long — try again"; it is called by GET so the poller sees it)
  - API: POST `/api/captures` takes `{client_id, raw_input, source}`. It answers 201 for a new capture and 200 for an existing one, then `platform.ctx.waitUntil(processCapture(...))` (only when created). An empty or whitespace `raw_input` returns 400, and input over 20 000 characters returns 413.
  - POST `/api/transcribe` takes a raw body with `content-type` `audio/mp4`, `audio/aac`, `audio/webm`, `audio/ogg` or `audio/wav` (other types return 415; over 25 MB returns 413). It returns `{ text }`, or 503 `{ reason: 'paused' | 'quota' | 'error' }`.

- [ ] **Step 1: Write failing tests** (`captures.test.ts`, with `testDb`, `testKv` and a fake AI returning a fixed proposal):
  - `same client_id returns same capture`: the second call gives `created: false` and the same id, with one row;
  - `processCapture` gives `review` and a stored proposal; a proposal with a question gives `question`;
  - with the usage at the cap it gives `waiting`, and AI is never called;
  - a fake AI returning garbage twice gives `failed` with `error` set, and `raw_input` is unchanged;
  - `answerCapture` stores the answer, and the AI's user message contains it;
  - `failStale` turns a 2-minute-old `processing` capture into `failed` and leaves a 10-second-old one alone;
  - `search(db, <word from raw>)` finds the capture after processing.
- [ ] **Step 2: Write the failing route test** `transcribe accepts audio/mp4`: call the POST handler with a stubbed `platform.env` (fake AI returns `{text:'hello'}`) and an `audio/mp4` body; it returns 200 `{text:'hello'}`. `text/plain` returns 415.
- [ ] **Step 3: Run them.** Run `npx vitest run src/lib/server/captures.test.ts src/routes/api`. Expected: FAIL.
- [ ] **Step 4: Implement `captures.ts` and the routes.**
- [ ] **Step 5: Verify.** Run `npx vitest run`. Expected: PASS.
- [ ] **Step 6: Commit.** Message: `Add capture lifecycle, capture API and transcription`.

### Task 7: Filing reviewed items

**Files:**
- Create: `src/lib/server/file.ts`
- Modify: `src/routes/api/captures/[id]/[action]/+server.ts` (wire `file` and `note`)
- Test: `src/lib/server/file.test.ts`

**Interfaces:**
- Consumes: `Capture`, `ProposedItem` and `indexStmt`.
- Produces:
  - `type FiledRef = { kind: SearchKind | 'habit_log'; id: string; title: string }`
  - `fileCapture(db, id: string, items: ProposedItem[], tz: string, now?): Promise<{ capture: Capture; filed: FiledRef[] }>`
  - `saveAsNote(db, id, tz, now?)` (equals `fileCapture` with no included items)
  - The filed refs are stored in `captures.filed_refs` (JSON). That column is created in Task 2's `0001_init.sql`.
- Mapping (only items with `include: true`; each record gets `source_capture_id = id`):

| kind | becomes |
|---|---|
| task | `tasks`: priority, due, project, `goal_id = related_goal_id` |
| goal | `goals`: horizon, `target_date = due_date`, status `active` |
| habit | `habits`: frequency, `target_per_week = parsePerWeek(frequency)`, `goal_id` |
| habit_checkin | `habit_log` upsert on `(habit_id, date)`, date = `entry_date ?? today` |
| journal | `journal`: date = `entry_date ?? today`, `type` (`reflection`) |
| idea / memory / note | `notes`: `type` = kind |

  - `parsePerWeek(freq: string|null): number`: "daily" or "every day" gives 7; "Nx per week" or "N times a week" gives N; "weekdays" gives 5; "weekly" gives 1; otherwise 7.

- [ ] **Step 1: Write failing tests:**
  - filing a proposal with a task, a journal entry and an idea writes 3 rows, each with `source_capture_id`; the capture becomes `filed` with `filed_at` and `filed_refs` of length 3;
  - `filing twice writes once`: a second call returns the same `filed` and the row counts don't change;
  - all items unticked gives exactly 1 `notes` row whose `details` is `raw_input`;
  - `habit_checkin` for an existing log date updates its note, and there are no duplicate rows;
  - when one statement fails (simulate with a `related_goal_id` that violates a FK in a test-only goal delete), **no** rows are written and the status stays `review`;
  - `parsePerWeek('4x per week')` is 4, `('every day')` is 7, and `(null)` is 7;
  - every filed record is findable with `search`.
- [ ] **Step 2: Run them.** Run `npx vitest run src/lib/server/file.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement it** with a single `db.batch([...inserts, ...indexStmts, updateCapture])`. Re-check `status === 'filed'` at the start for idempotency.
- [ ] **Step 4: Verify.** Run `npx vitest run`. Expected: PASS.
- [ ] **Step 5: Commit.** Message: `File reviewed items atomically and idempotently`.

### Task 8: Records (tasks, goals, habits, journal, notes)

**Files:**
- Create: `src/lib/server/records/tasks.ts`, `goals.ts`, `habits.ts`, `journal.ts`, `notes.ts`, `src/routes/api/[kind]/+server.ts` (POST create), `src/routes/api/[kind]/[id]/+server.ts` (PATCH, DELETE), `src/routes/api/habits/[id]/log/+server.ts` (POST toggle `{date}`)
- Test: `src/lib/server/records/records.test.ts`

**Interfaces:**
- Produces, per module: `list…(db, filter)`, `get…(db, id)`, `create…(db, input)`, `update…(db, id, patch)` and `delete…(db, id)`. Each write also updates search (in the same batch).
  - Task filters: `'today'` (overdue + due today + status doing), `'upcoming'` (due later), `'anytime'` (no due), `'done'` (latest 100). Completing a task sets `completed_at`; un-completing clears it.
  - `goalProgress(goal, tasks): number` (0–1): the share of milestones done if there are any; otherwise the share of linked tasks done; 0 if there is neither.
  - `habitWeek(db, habitId, date): Promise<{ done: number; target: number; days: { date: string; done: boolean }[] }>` (Monday–Sunday)
  - `habitStreak(logDates: string[], today: string, targetPerWeek: number): number`. For daily habits, it counts consecutive days ending today or yesterday. For others, it counts consecutive past weeks that met the target, plus the current week if met.
  - `toggleHabitLog(db, habitId, date): Promise<boolean>` (true means now done)
  - `onThisDay(db, today): Promise<{ label: '1 week ago'|'1 month ago'|'1 year ago'; entries: Journal[] }[]>`
  - `listJournal(db, { month?: 'YYYY-MM'; tag?; type? })`
  - Notes: `pinned` toggles via PATCH.
- [ ] **Step 1: Write failing tests:**
  - `listTasks(db,'today')` on 2026-11-30 includes one overdue (due 11-28), one due today and one doing; it excludes one due 12-02 and one done;
  - `goalProgress` with milestones 1/4 done is 0.25; with no milestones and 2 of 3 linked tasks done it is ≈0.667;
  - `habitStreak` for daily logs on 11-28, 11-29 and 11-30 with today 11-30 is 3; with the 11-30 log missing it is still 2 (yesterday counts);
  - a 3-per-week habit with 3 logs last week and 1 this week has a streak of 1;
  - `toggleHabitLog` twice leaves no row;
  - `onThisDay` finds the entry from 2025-11-30;
  - PATCHing a task title updates the search hit.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement it.** The API routes validate the `kind` path segment against an allow-list and return 404 otherwise. PATCH only allows known columns per kind.
- [ ] **Step 4: Verify.** Run `npx vitest run`. Expected: PASS.
- [ ] **Step 5: Commit.** Message: `Add record queries, habit streaks and goal progress`.

### Task 9: Client capture (outbox, recorder, sheet, review card)

**Files:**
- Create: `src/lib/client/outbox.ts`, `src/lib/client/recorder.ts`, `src/lib/client/api.ts`, `src/lib/components/MicButton.svelte`, `src/lib/components/CaptureSheet.svelte`, `src/lib/components/ReviewCard.svelte`, `src/lib/components/CaptureList.svelte`
- Test: `src/lib/client/outbox.test.ts`, `src/lib/client/recorder.test.ts`

**Interfaces:**
- Consumes: the API from Tasks 6 and 7.
- Produces:
  - `type OutboxItem = { client_id: string; kind: 'text' | 'audio'; text?: string; audio?: Blob; mime?: string; created_at: string; last_error?: string }`
  - `interface OutboxStore { all(): Promise<OutboxItem[]>; put(i: OutboxItem): Promise<void>; remove(id: string): Promise<void> }`
  - `idbStore(): OutboxStore` (IndexedDB `alfred`, store `outbox`)
  - `memoryStore(): OutboxStore` (for tests)
  - `enqueueText(store, text)` and `enqueueAudio(store, blob, mime)`, both returning `Promise<OutboxItem>`
  - `flush(store, send: (i: OutboxItem) => Promise<'ok'|'auth'|'retry'|'transcribe_paused'>): Promise<{ sent: string[]; kept: OutboxItem[]; needsLogin: boolean }>`
    - An audio item is first transcribed, then becomes a text item under the same `client_id`, and the audio is dropped only after the capture POST succeeds.
  - `startRecording(): Promise<{ stop(): Promise<{ blob: Blob; mime: string }>; level(): number }>`, which throws `RecorderError` with `code: 'denied' | 'unsupported'`. The MIME type is chosen from `['audio/mp4','audio/webm;codecs=opus','audio/webm']` via `MediaRecorder.isTypeSupported`. Recording stops automatically at 5 minutes.
  - `ReviewCard` props: `{ capture: Capture; onchange: (c: Capture) => void }`. It polls `GET /api/captures/:id` every 1.5 s while `processing` (stopping after 60 s with "Still working — check back in Inbox").
- [ ] **Step 1: Write failing tests:**
  - `outbox.test.ts`, with `memoryStore`:
    - `flush` removes an item on `'ok'`;
    - `flush keeps items on 401`: `'auth'` keeps every item and sets `needsLogin`;
    - `'retry'` keeps the item with `last_error`;
    - two flushes running at once send each item only once (guard with an in-progress flag).
  - `recorder.test.ts`:
    - with a stubbed `navigator.mediaDevices.getUserMedia` that rejects with `NotAllowedError`, `startRecording` rejects with `code: 'denied'`;
    - with no `MediaRecorder`, it rejects with `'unsupported'`;
    - with `isTypeSupported` true only for `audio/mp4`, the chosen MIME is `audio/mp4`.
  - Use `environment: 'jsdom'` per file: add `jsdom` as a devDependency and put `// @vitest-environment jsdom` at the top of each file.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement it.**
  - `CaptureSheet` is a bottom sheet. It opens with recording started (a timer and level bar, plus Stop, Cancel and "Type instead"). Its text mode has a textarea and Send, with ⌘↩ to send on Mac.
  - On Stop or Send it enqueues, flushes, and shows the resulting `ReviewCard`.
  - `ReviewCard` shows:
    - the summary;
    - per item: an include tick box, a kind `<select>`, the title input, and a date/priority/project/goal select where relevant;
    - "Possible duplicate of …" text;
    - the question with an answer box;
    - the buttons **File it**, **Retry**, **Save as note** and **Discard**.
  - The `denied` copy is "Alfred can't use the microphone. Allow it in Settings → Safari → Microphone, or type instead."
- [ ] **Step 4: Verify.** Run `npx vitest run`, then `npm run check`. Expected: PASS.
- [ ] **Step 5: Commit.** Message: `Add capture outbox, recorder, capture sheet and review card`.

### Task 10: App shell, Today page and PWA

**Files:**
- Create: `src/routes/+layout.server.ts`, and modify `src/routes/+layout.svelte` (nav: a bottom tab bar under 768 px and a left sidebar at 768 px and above; Today · Tasks · Habits · Journal · More; the MicButton on every signed-in page; `/` or ⌘K opens a typed capture; an offline banner; the outbox flushes on load, on `online` and on `visibilitychange`). Also create `src/routes/+page.server.ts`, `src/routes/+page.svelte` (Today), `src/routes/more/+page.svelte`, `static/manifest.webmanifest`, `src/service-worker.ts`, and `src/lib/components/` items as needed. In `src/app.html` add the manifest link, `apple-mobile-web-app-capable`, `apple-mobile-web-app-status-bar-style` = `default`, `theme-color` for light and dark, and `viewport-fit=cover`.
- Test: `src/lib/server/today.test.ts`, with `src/lib/server/today.ts`

**Interfaces:**
- Consumes: Tasks 6 and 8, and `reflections` (filled by Task 14; this page reads it).
- Produces: `loadToday(db, tz, now?): Promise<{ date: string; greeting: 'Good morning'|'Good afternoon'|'Good evening'; reflection: { learnings: string; briefing: string } | null; pending: Capture[]; tasks: Task[]; habits: (Habit & { doneToday: boolean; week: { done: number; target: number } })[]; important: Note[]; onThisDay: … }>`. `reflection` is the row for **yesterday**. `pending` is captures in `question`/`review`/`failed`/`waiting`.
- [ ] **Step 1: Write the failing test** `today.test.ts`:
  - at 08:00 SGT on 2026-11-30, the greeting is "Good morning";
  - `reflection` comes from the `2026-11-29` row;
  - `pending` includes `review` and `waiting` captures and excludes `filed`;
  - `tasks` equals `listTasks('today')`;
  - `important` holds only pinned notes.
- [ ] **Step 2: Run it.** Expected: FAIL.
- [ ] **Step 3: Implement `today.ts` and the pages.**
  - The Today layout follows the spec's sketch. Reflection sections collapse, and a "Generate now" button shows when `reflection` is null (it POSTs to `/api/reflect`, from Task 14).
  - Manifest: `name` "Alfred", `short_name` "Alfred", `start_url` "/", `display` "standalone", and the icons from `static/`.
  - Service worker: precache `build` + `files` from `$service-worker`; network-first for navigations, falling back to the cached `/` shell; **bypass `/api/*`** completely.
  - Visuals: use the existing Alfred icon's colour as the accent. Use CSS variables for light and dark.
- [ ] **Step 4: Verify.** Run `npx vitest run`, then `npm run check`, then `npm run build`. Expected: PASS.
- [ ] **Step 5: Commit.** Message: `Add app shell, Today page and PWA manifest and service worker`.

### Task 11: Tasks, Habits and Goals pages

**Files:**
- Create: `src/routes/tasks/+page.server.ts`, `+page.svelte`; `src/routes/habits/+page.server.ts`, `+page.svelte`; `src/routes/habits/[id]/+page.server.ts`, `+page.svelte`; `src/routes/goals/+page.server.ts`, `+page.svelte`; `src/routes/goals/[id]/+page.server.ts`, `+page.svelte`; `src/lib/components/TaskRow.svelte`, `HabitRow.svelte`, `HeatGrid.svelte`, `ProgressBar.svelte`, `Toast.svelte`
- Test: `src/lib/heatgrid.test.ts`, with `src/lib/heatgrid.ts`

**Interfaces:**
- Consumes: the Task 8 API and queries.
- Produces: `heatGrid(logDates: string[], today: string, weeks = 12): { date: string; done: boolean; future: boolean }[][]` (columns = weeks Monday–Sunday, last column = the current week).
- [ ] **Step 1: Write the failing test.** `heatGrid([...], '2026-11-30', 12)` has 12 columns of 7. The last column starts at `2026-11-30`. The cells after today are `future: true`. A logged date is marked `done`.
- [ ] **Step 2: Run it.** Expected: FAIL.
- [ ] **Step 3: Implement the pages.**
  - **Tasks**: filter tabs (Today/Upcoming/Anytime/Done) and a "Group by project" toggle.
    - Tapping the circle completes a task with a 5-second Undo toast.
    - A row expands to inline-edit title, due, priority, project and goal.
    - "+ Add task" opens a row form that doesn't use AI.
  - **Habits**: rows with today's tick, a 7-day strip (tap to toggle any day), the streak, and `done/target` this week. Archive a habit by setting `active=0`.
  - **Habit page**: `HeatGrid`, notes and the source capture link.
  - **Goals**: active goals first, each with a `ProgressBar`.
  - **Goal page**: checkable milestones (add, remove), linked tasks and habits, and status and target-date edit.
  - Writes call `src/lib/client/api.ts` and update the UI optimistically, rolling back on error with a toast.
- [ ] **Step 4: Verify.** Run `npx vitest run`, then `npm run check`. Expected: PASS.
- [ ] **Step 5: Commit.** Message: `Add Tasks, Habits and Goals pages`.

### Task 12: Journal, Notes and Inbox pages

**Files:**
- Create: `src/routes/journal/+page.server.ts`, `+page.svelte`, `src/routes/journal/[id]/+page.server.ts`, `+page.svelte`; `src/routes/notes/+page.server.ts`, `+page.svelte`; `src/routes/inbox/+page.server.ts`, `+page.svelte`, `src/routes/inbox/[id]/+page.server.ts`, `+page.svelte`; `src/lib/markdown.ts`
- Test: `src/lib/markdown.test.ts`

**Interfaces:**
- Produces: `renderMarkdownSafe(md: string): string`. It handles paragraphs, `**bold**`, `*em*`, `- ` lists and line breaks, HTML-escapes all other input, and rewrites `[kind:id]` into links to `/{kind-route}/{id}` (task → `/tasks?open=id`, goal → `/goals/id`, habit → `/habits/id`, journal → `/journal/id`, note → `/notes?open=id`, capture → `/inbox/id`). It is used by Today (reflections), Journal and Ask.
- [ ] **Step 1: Write the failing test:**
  - `<script>` comes out escaped;
  - `**a**` becomes `<strong>a</strong>`;
  - `[journal:j1]` becomes `<a href="/journal/j1">…</a>`;
  - an unknown kind `[foo:x]` stays plain text;
  - `- a\n- b` becomes a `<ul>` with 2 `<li>`.
- [ ] **Step 2: Run it.** Expected: FAIL.
- [ ] **Step 3: Implement the module and pages.**
  - **Journal**: entries grouped by day, newest first. Type chips, a tag filter, and a month picker (`?month=YYYY-MM`). An entry page shows the full body and a link to its original capture.
  - **Notes**: Ideas/Memories/Insights/Notes tabs, a ★ pin toggle and a tag filter.
  - **Inbox**: all captures newest first with a status chip.
  - **Inbox entry page**: the raw input shown exactly (`white-space: pre-wrap`), the summary, the filed refs as links, and the `ReviewCard` when the capture isn't filed or discarded.
- [ ] **Step 4: Verify.** Run `npx vitest run`, then `npm run check`. Expected: PASS.
- [ ] **Step 5: Commit.** Message: `Add Journal, Notes and Inbox pages`.

### Task 13: Search and Ask Alfred

**Files:**
- Create: `src/lib/server/ask.ts`, `src/routes/ask/+page.svelte`, `src/routes/ask/+page.server.ts` (`?q=` gives search results), `src/routes/api/ask/+server.ts`
- Test: `src/lib/server/ask.test.ts`

**Interfaces:**
- Consumes: `search` (Task 2), `runText` and `aiState` (Task 4), and `renderMarkdownSafe` (Task 12, client-side).
- Produces:
  - `gatherSources(db, question, today): Promise<{ kind; ref_id; title; body; date }[]>`: up to 20 FTS hits; if there are fewer than 5, it adds the 10 most recent journal entries and notes. Each body is capped at 600 characters.
  - `ask(env, question, now?): Promise<{ ok: true; answer: string; sources: … } | { ok: false; reason: 'paused'|'quota'|'error'|'empty' }>`
    - `empty` (when there are no sources) gives "I couldn't find anything about that yet." without calling the AI.
    - The system prompt says: answer only from the sources, cite them as `[kind:id]`, and say so when the sources don't answer the question.
  - `POST /api/ask` takes `{question}` (1–500 characters).
- [ ] **Step 1: Write failing tests:**
  - with indexed journal `j1` "Gym felt great" and a fake AI, `ask` returns the answer, and the AI's user message contains `[journal:j1]`;
  - with no data, it returns `empty` and the AI is not called;
  - with the state `low`, it returns `paused` and the AI is not called;
  - `gatherSources` pads with recent items when there are fewer than 5 hits.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement it.** The page has a search box that updates results as you type (debounced 250 ms, via `?q=` with `goto(..., {keepFocus:true, replaceState:true})`). An **Ask** button shows the answer rendered with `renderMarkdownSafe`, followed by its sources. When paused, it shows "Alfred's AI is resting until tomorrow — search still works."
- [ ] **Step 4: Verify.** Run `npx vitest run`. Expected: PASS.
- [ ] **Step 5: Commit.** Message: `Add search and Ask Alfred`.

### Task 14: Nightly reflection, cron, export, backup and Settings

**Files:**
- Create: `src/lib/server/reflect.ts`, `src/lib/server/backup.ts`, `src/routes/api/reflect/+server.ts`, `src/routes/api/export/+server.ts`, `src/routes/settings/+page.server.ts`, `src/routes/settings/+page.svelte`
- Modify: `src/lib/server/cron.ts` (from Task 1)
- Test: `src/lib/server/reflect.test.ts`, `src/lib/server/cron.test.ts`, `src/lib/server/backup.test.ts`

**Interfaces:**
- Produces:
  - `gatherDay(db, date): Promise<{ captures: string[]; journal; tasksDone; tasksCreated; habits: { name; done: boolean; weekDone; target }[]; notes; goals }>`
  - `reflect(env, date: string, now?): Promise<'written'|'empty'|'paused'|'error'>`
    - With no activity, it writes `learnings: ''` and a one-line `briefing` built **without AI** from today's due tasks.
    - Otherwise it runs one `runJson` with the schema `{ learnings: string[] (3–5), briefing: string[] (2–4) }` and stores markdown bullet lists.
    - It upserts `reflections(date)`.
  - `CronEnv = { DB; KV; AI }`
  - `runHourly(env, now)`:
    - (a) if `localHour(tz) === 3` and there is no reflection row for yesterday, it runs `reflect(yesterday)`;
    - (b) if `localHour === 3`, `localWeekday === 0`, and `last_backup_at` isn't today, it writes a backup;
    - (c) if the AI state allows `sort`, it re-processes up to 10 `waiting` captures, oldest first;
    - (d) it runs `failStale`.
  - `exportAll(db): Promise<Record<string, unknown[]>>`, covering every table except `passkeys`, plus `settings` without the passcode hash and salt
  - `writeBackup(env, now)`: KV `backup:<date>`, keeping the newest 8 and deleting older ones
  - `POST /api/reflect`: Generate now for yesterday. A KV key `reflect:lock` with a 600 s TTL rate-limits it; if the lock is held it returns 429 "Try again in a few minutes".
  - `GET /api/export` sends a `content-disposition: attachment; filename="alfred-export-<date>.json"` header.
- [ ] **Step 1: Write failing tests:**
  - `reflection due once`: `runHourly` at 2026-11-29T19:00Z (03:00 SGT on 11-30) calls `reflect('2026-11-29')`; a second run in the same hour does nothing (the row exists); a run at 20:00Z doesn't reflect;
  - a day with no activity gives `'empty'`, no AI call, and a briefing listing tasks due 11-30;
  - with the state `low`, `reflect` returns `'paused'`;
  - `waiting` captures are re-processed when the state is `ok`;
  - `writeBackup` keeps only the 8 newest `backup:` keys;
  - `exportAll` has a `tasks` array and no `passcode_hash`.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement it.** The Settings page has:
  - a timezone select (all of `Intl.supportedValuesOf('timeZone')`);
  - the AI model select (`CHAT_MODELS`);
  - "AI used today: N% of Alfred's share", from `usageToday` ÷ `ALFRED_DAILY_NEURONS`;
  - passkeys: list, add, remove;
  - Change passcode (needs the current one; bumps `session_epoch`);
  - Sign out everywhere;
  - Export all data;
  - Last backup time;
  - Sign out.
- [ ] **Step 4: Verify.** Run `npx vitest run`, then `npm run check`. Expected: PASS.
- [ ] **Step 5: Commit.** Message: `Add nightly reflection, cron jobs, export, backups and Settings`.

### Task 15: README and local end-to-end check

**Files:**
- Modify: `README.md` (rewritten: what Alfred is, the screens, setup, deploy steps from the spec, costs and the AI guard, and local dev)
- Create: `.claude/launch.json` with `{ "name": "alfred", "runtimeExecutable": "npm", "runtimeArgs": ["run","cf:dev"], "port": 8787 }`, and `.dev.vars` (local only, git-ignored) with test values for `SESSION_SECRET` and `SETUP_CODE`

- [ ] **Step 1: Rewrite the README.**
- [ ] **Step 2: Prepare the local database.** Run `npm run db:migrate:local`. Expected: migrations applied.
- [ ] **Step 3: Run the whole flow in the browser preview** (`preview_start {name:"alfred"}`). Workers AI runs remotely even in `wrangler dev`, and it counts against the shared allowance, so keep the AI calls to 3 or fewer. Go through:
  - setup with the code;
  - sign out, then sign in with the passcode;
  - type a capture ("Book dentist next Friday and I went to the gym today, felt great");
  - the review card appears; File it;
  - check Tasks, Habits/Journal, Inbox and Today;
  - tick a habit and complete a task;
  - search "dentist";
  - Export.
  Check the console and server logs for errors, and take a screenshot of Today on the mobile and desktop presets.
- [ ] **Step 4: Run the full suite.** Run `npx vitest run`, then `npm run check`, then `npm run build`. Expected: all PASS.
- [ ] **Step 5: Commit.** Message: `Rewrite README and add local launch config`.

### Task 16: First deploy (needs the owner's go-ahead)

Every step creates or changes things on the owner's Cloudflare account. **Ask the owner before starting.**

- [ ] **Step 1: Check the account.** Run `npx wrangler whoami`. Expected: the personal account that holds `trail.gripe`. Show it to the owner and confirm.
- [ ] **Step 2: Create the resources.** Run `npx wrangler d1 create alfred` and `npx wrangler kv namespace create alfred`, then put the IDs into `wrangler.jsonc`.
- [ ] **Step 3: Set the secrets.** Run `npx wrangler secret put SESSION_SECRET` (a random 32-byte hex value, generated locally and never echoed) and `npx wrangler secret put SETUP_CODE`. The owner chooses the setup code and types it themselves.
- [ ] **Step 4: Apply the migrations.** Run `npx wrangler d1 migrations apply alfred --remote`.
- [ ] **Step 5: Deploy.** Run `npm run build && npx wrangler deploy`. Expected: the output lists `alfred.trail.gripe (custom domain)`.
- [ ] **Step 6: Check it's live.** Run `curl -sI https://alfred.trail.gripe/login`. Expected: 200 or a redirect to `/setup`. Also confirm `https://trail.gripe` still answers 200, unchanged.
- [ ] **Step 7: Commit the IDs.** Commit `wrangler.jsonc` with the IDs. Message: `Point config at the alfred D1 and KV`.
- [ ] **Step 8: Hand over to the owner.** They open the site, set up with their code, add a passkey, Add to Home Screen on iPhone, and try voice on the phone and Safari on the Mac.

### Task 5b: Cleanup (mechanical clean, edit guard, golden set)

**Files:**
- Create: `src/lib/server/clean.ts`, `src/lib/server/wordlist.ts` (an exported `Set<string>` of about 50k lowercase English words, British and American; generated once from a public-domain list, with the source noted in a comment), `src/lib/server/clean.fixtures.ts` (at least 20 golden entries), `src/routes/api/dev/golden/+server.ts` (returns 404 unless `env.DEV_TOOLS === '1'`)
- Test: `src/lib/server/clean.test.ts`

**Interfaces:**
- Consumes: `runJson` and `CLEAN_MODEL` (Task 4).
- Produces:
  - `CLEAN_VERSION = 1`
  - `mechanicalClean(raw: string): string`
  - `titleFrom(raw: string): string` (first 8 words, without a trailing comma)
  - `type Edit = { from: string; to: string; class: 'spelling'|'grammar'|'filler'|'punctuation'|'repeat'|'capitalisation' }`
  - `applyEdits(text: string, edits: unknown): { text: string; applied: Edit[]; rejected: { edit: unknown; reason: string }[]; changedRatio: number }`
  - `passesGuard(raw: string, cleaned: string, applied: Edit[]): boolean` (≤5% of tokens changed, equal negation count)
  - `cleanWithAi(env, rawOrMechanical: string): Promise<{ ok: true; text: string; applied: Edit[] } | { ok: false; reason: string }>`

- [ ] **Step 1: Write failing tests:**
  - `mechanicalClean('um so i i went to the gym, you know')` gives `'So I went to the gym.'`
  - "like" is kept: `mechanicalClean('it was like amazing')` gives `'It was like amazing.'`
  - `applyEdits` rejects each of the following, and keeps every other valid edit from the same list:
    - `{from:'quite', to:'quiet', class:'spelling'}` ("quite" is a dictionary word)
    - `{from:"didn't", to:'did', class:'grammar'}` (negation)
    - `{from:'3', to:'13'}` (number)
    - `{from:'she', to:'he'}` (pronoun)
    - `{from:'Priya', to:'Pria'}` (name)
    - `{from:'fucking', to:''}` (swear word)
    - a `from` longer than 4 tokens
    - a `from` that matches twice
    - an edit adding the new content word `'happily'`
  - `{from:'recieve', to:'receive', class:'spelling'}` is applied.
  - `changedRatio` above 0.05 makes `passesGuard` false.
  - `edits: 'garbage'` gives no applied edits and does not throw.
  - Every golden fixture's `expected` text passes `passesGuard` against its raw text. This proves the fixtures fit the rules.
- [ ] **Step 2: Run the tests.** Run `npx vitest run src/lib/server/clean.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement it.** The cleanup prompt says:
  - "You are a proofreader, not an editor. Return only edits of at most 4 words each."
  - Allowed: spelling, agreement, fillers, repeats, punctuation, capitalisation.
  - Forbidden: synonyms, tone changes, merging or splitting sentences, removing slang or swearing, adding words that carry meaning.
  - "If unsure, return no edit."
  - It includes 3 examples. One of them returns `edits: []`.
- [ ] **Step 4: Verify.** Run `npx vitest run`. Expected: PASS.
- [ ] **Step 5: Add the dev route.** `/api/dev/golden` runs `cleanWithAi` on every fixture and returns, per fixture, `{ id, meaningChanged: boolean, applied, rejected }`. `meaningChanged` is true when any applied edit differs from the fixture's allowed edits. It is used in Task 15.
- [ ] **Step 6: Commit.** Message: `Add mechanical clean, edit guard and golden cleanup set`.

### Task 17: Rituals, prompts, follow-ups and Week in your words

**Files:**
- Create: `src/lib/prompts.ts`, `src/lib/server/rituals.ts`, `src/routes/api/rituals/+server.ts`, `src/lib/components/PromptLine.svelte`, `src/lib/components/EveningSheet.svelte`, `src/lib/components/WeekInWords.svelte`, `src/lib/components/WelcomeBack.svelte`
- Test: `src/lib/server/rituals.test.ts`, `src/lib/prompts.test.ts`

**Interfaces:**
- Produces:
  - `MORNING_PROMPTS: string[]`, `EVENING_PROMPTS: string[]` (each at least 30 hand-written, reflective, calm prompts with no therapy jargon; for example "What felt heavy today, and what felt light?" and "Where did you show up for yourself, even a little?")
  - `promptFor(mode, date): string` (deterministic: a hash of the date picks the prompt)
  - `saveIntention(db, text, tz, now)`: a journal row of type `intention`, `clean_method='mechanical'`
  - `answerOneThing(db, date, 'yes'|'partly'|'not_today')`: stored on the intention row's `tags`
  - `answerFollowUp(db, taskId, 'done'|'still_on'|'let_go')`: `done` also completes the task
  - `setMood(db, journalId, 1..5)`
  - `weekInWords(db, today): Promise<WeekInWords>`, where `WeekInWords = { habits: {name; done; target}[]; quotes: {text; journal_id; date}[]; kept: Task[]; letGo: Task[]; question: string }`. Quotes are up to 3 whole sentences, preferring types `win` and `struggle`, then the longest; there are no AI calls.
  - `startFresh(db, today)`: clears `due_date` on overdue, unfinished tasks and returns their ids for Undo
- [ ] **Step 1: Write failing tests:**
  - `promptFor('evening','2026-11-30')` is stable across calls and is a member of `EVENING_PROMPTS`.
  - `weekInWords` quotes are exact sentences from the entries.
  - `startFresh` then Undo restores the due dates.
  - `answerFollowUp('let_go')` leaves the task open and not done, and clears `hold`.
  - `setMood(…, 7)` throws.
- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement it.**
  - `PromptLine` sits above the mic on Today.
  - `EveningSheet` shows the optional one-thing question (only if an intention exists), the prompt, the mic, an optional "one good thing" line and an optional 1–5 mood tap. Everything can be skipped, and the sheet never repeats a skipped prompt.
  - "Not today" shows only "Tomorrow's a fresh page."
- [ ] **Step 4: Verify.** Run `npx vitest run`, then `npm run check`. Expected: PASS.
- [ ] **Step 5: Commit.** Message: `Add rituals, prompt library, follow-ups and Week in your words`.

### Task 18 (Phase 2): Evening reminder by Web Push

Start only after Task 16 is live and the owner has used Phase 1. **Ask the owner before starting.**

**Files:**
- Create: `migrations/0002_push.sql` (`push_subs(id, endpoint UNIQUE, p256dh, auth, created_at)`, plus these `settings` columns: `push_time TEXT`, `push_last_sent_date TEXT`, `push_ignored INTEGER DEFAULT 0`), `src/lib/server/push.ts`, `src/routes/api/push/+server.ts` (subscribe, unsubscribe, GET message), a `push` and `notificationclick` handler in `src/service-worker.ts`
- Modify: the `wrangler.jsonc` cron becomes `"*/15 * * * *"`; `runHourly` is renamed `runScheduled` and gates its 03:00 jobs on `minute < 15`; Settings gets a "Remind me in the evening" toggle and a quarter-hour time picker (the permission request happens on that tap; 03:00 to 03:59 is not allowed)
- Test: `src/lib/server/push.test.ts`

**Interfaces:**
- Produces:
  - `vapidJwt(privateJwk: JsonWebKey, audience: string, subject: string, nowS: number): Promise<string>` (ES256 via WebCrypto `sign`)
  - `sendPayloadless(sub, jwt, publicKey): Promise<number>` (`TTL: 3600`, empty body)
  - `dueForReminder(settings, today, localHHMM, hasEntryToday): boolean`
  - Secrets: `VAPID_PRIVATE_JWK`, `VAPID_PUBLIC_KEY`
- Rules (D21):
  - At most 1 a day.
  - Skipped if today already has an entry.
  - `push_ignored` goes up by 1 when the previous reminder's day ended with no app open (tracked by `settings.last_capture_at` and a `last_open_at` column added in 0002). At 3, reminders stop and Settings shows "Reminders paused — turn back on?".
  - Sends never happen in the 03:00 run.
- [ ] **Step 1: Write failing tests:**
  - `dueForReminder` is true at the chosen quarter-hour, false if already sent today, false if there is an entry today, and false when `push_ignored >= 3`.
  - `vapidJwt` verifies with the matching public key, and its `exp` is at most 24 h.
- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement it.** The notification text comes from `GET /api/push` (the evening prompt line). Tapping the notification opens `/?sheet=evening`, which does **not** start recording.
- [ ] **Step 4: Verify.** Run `npx vitest run`. Then, on the owner's iPhone home-screen app, turn on the reminder for the next quarter-hour and confirm one notification arrives and opens the evening sheet.
- [ ] **Step 5: Commit.** Message: `Add opt-in evening reminder via payload-less Web Push`.
