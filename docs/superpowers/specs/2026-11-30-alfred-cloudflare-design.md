# Alfred on Cloudflare — design

Date: 2026-11-30. Status: approved, amended by the senate.

> **Amended 2026-11-30 by `docs/senate/alfred-features-RATIFIED.md` (binding).** Where this doc and the ratified doc disagree, the ratified doc wins. The main changes:
> - **Journal-first.** Every capture becomes a journal entry in your own words, written by code, not the AI.
> - **Light cleanup with code-enforced limits.** Fillers and spelling are tidied, and the "As said" view is always available.
> - **One-tap "Alfred noticed" chips** replace the review card. Nothing auto-files.
> - **Habits count progress per week.** No day streaks.
> - **One optional evening ritual**, with prompts from a fixed library.
> - **Opt-in "Hold me to this" commitments.**
> - **Welcome back** after a gap.
> - **"Your week in your own words"**, built with no AI.
> - **Learnings quote you, with each quote checked in code.**
> - **The briefing is built in code** and never lists your slips.
> - **One evening push reminder**, in Phase 2.

## Intent

Alfred is a personal "speak your thoughts, get them organised" app. Until now it filed everything into Notion, first through a FastAPI + Next.js server and then through a native iPhone app that called Claude and Notion directly.

The owner wants one web app that:

- runs on their own domain, at **https://alfred.trail.gripe**,
- can be saved to the iPhone home screen as an app and also used in Safari on their Mac,
- uses Cloudflare's built-in AI (Workers AI), so there are no outside API keys or bills,
- **is the home for the organised information itself.** No Notion. Alfred holds the tasks, goals, habits, journal and notes, and has its own screens for them.

Same idea, same features, new home. The owner said "it's all up to you, go crazy" on the daily screens. They named five uses: a morning check, working through tasks, ticking off habits, important notes, and looking back at journal entries. They also floated AI-generated learnings from the previous day.

## Goals

1. **Capture in seconds** by voice or text, on iPhone (home-screen app) and Mac Safari.
2. **AI sorting**, carried over from the current app: one input is split into items of kind task, goal, habit, habit check-in, journal, idea, memory or note. The AI resolves dates in the owner's timezone, flags duplicates against existing open items, links items to existing goals and habits, and asks one clarifying question when a wrong guess would mis-file something.
3. **Review before filing**: change kind, title, date, priority, project and goal link; untick items; answer Alfred's question; or save the input as a plain note.
4. **Never lose words.** The raw input is saved before any AI step and never modified. AI failure offers "Retry" or "Save as note". Voice that fails to upload or transcribe stays on the device for a retry. Filing is idempotent, so a retried save never creates duplicates.
5. **Alfred is the home**, with screens for:
   - **Today**: the morning check.
   - **Tasks**: work through them.
   - **Habits**: tick off and see streaks.
   - **Goals**: with linked tasks and habits, and progress.
   - **Journal**: look back by date.
   - **Notes**: ideas, memories and insights, with pinned "important" notes.
   - **Inbox**: every capture, with its original words and what was filed from it.
6. **Daily reflection**: each night Alfred writes "learnings from yesterday" plus a short morning briefing. Both are shown on Today.
7. **Ask Alfred** (the old Phase 2): search everything, and ask questions such as "what did I say about the gym?", answered from the owner's own records with links to them.
8. Data export (one JSON file) and a weekly automatic backup.

## Non-goals

- Notion, the Claude API, OpenAI or any other outside AI or API.
- Importing old data. The owner chose to **start fresh**: nothing is copied over from Notion or the old iPhone app.
- The native iPhone app. It is replaced by the home-screen web app.
- More than one person. It is built single-user. The schema keeps no `user_id`, and adding people later is a separate project.
- Full offline use. Only *capturing* works offline: typed input and recordings queue on the device and send when back online. Browsing your lists needs a connection.
- Calendar sync, notifications and reminders. These are possible later; the iOS home-screen web app supports push notifications, but they are not in this build.
- Sharing with others, collaboration or public pages.

## Anti-goals (it fails if…)

- …a capture is ever lost, or the raw words are altered.
- …anything about Trail changes or breaks. Alfred is a separate Worker with its own database and KV namespace, and shares no bindings with Trail. The only shared thing is the `trail.gripe` zone the subdomain lives on.
- …capturing feels slow. The mic must be one tap from opening the app, and the AI work happens after the input is safely saved.
- …it costs money for normal personal use. It should stay inside the Workers free tier and the Workers AI free daily allowance. The builder confirms the free allowance against current Cloudflare pricing.

## Constraints

- **Cloudflare account**: the owner's personal account, the same one Trail is on. `trail.gripe` is already a zone there (Trail uses it as a custom domain). Like Trail, the config has **no `account_id`**, so deploys use whichever account wrangler is logged in to, and the builder runs `npx wrangler whoami` first.
- **Platform**: Workers, D1, KV, Workers AI and Cron Triggers. The account is on the **free Workers plan** (the owner confirmed). Free Workers allow about 10 ms of CPU time per request. Waiting on AI calls and D1 doesn't count toward that, but heavy local parsing or loops would, so keep server work light. Background work in `ctx.waitUntil` has a limit of about 30 s, so the AI step must finish within it. If the step is cut off, the capture stays `processing`, and polling marks it `failed` (retryable) after 90 s.
- **Shared AI allowance**: the Workers AI free daily allowance is per account, and **Trail uses the same pool** for every bank-alert email. Going over the allowance fails the calls rather than billing, but it would break Trail's parsing for the rest of the day. See "AI usage guard" below.
- **iOS home-screen web app**:
  - Needs a manifest, icons and `apple-mobile-web-app-*` meta tags.
  - Microphone access in standalone mode needs HTTPS (the custom domain provides it) and a user tap to start.
  - `MediaRecorder` in Safari produces `audio/mp4` (AAC), so the server must accept mp4/AAC as well as webm/opus.
- **Timezone**: Asia/Singapore by default, changeable in Settings. All "today" logic, dates and the nightly job use it.
- The owner is in Singapore, so the spelling and wording follow British English.

## Approaches considered

1. **A separate SvelteKit app on Cloudflare Workers, modelled on Trail. CHOSEN.** Its own Worker, D1 database, KV namespace and Workers AI binding, on the custom domain `alfred.trail.gripe`. It reuses Trail's proven pieces: the passcode and passkey sign-in, the session cookies, the login lockout, the SvelteKit + Tailwind + adapter-cloudflare setup, and the Workers AI JSON-extraction pattern. It is fully isolated from Trail.
2. **A section inside Trail.** One app and one sign-in, but every Alfred change would ship inside the live money app. Rejected because the risk to Trail outweighs saving one login.
3. **A static front end plus a separate API Worker** (like the old Next.js + FastAPI). That means two deployables, a CORS and auth split, and none of Trail's code carries over. Rejected.

The owner left the how to Claude. The choice above was made by Claude and stated to the owner before this doc was written.

## Design

### Stack

These match Trail's versions:

- **SvelteKit 2 + Svelte 5 (runes)**, TypeScript, `@sveltejs/adapter-cloudflare`, **Tailwind 4**, Vitest for tests.
- **Wrangler 4**, with Trail's two-file pattern: an adapter-only config for the build (whatever file Trail's adapter setup actually reads; Trail's is named differently from `wrangler.toml`), and `wrangler.jsonc` for deploy. The deploy `main` is a thin `worker/index.ts` that wraps the SvelteKit worker and adds the `scheduled()` handler for cron.
- Bindings: `DB` (D1 database `alfred`), `KV` (sign-in challenges, lockout counters, the offline-capture idempotency key and backups), `AI` (Workers AI).
- Route: `{ "pattern": "alfred.trail.gripe", "custom_domain": true }`. `workers_dev: false` and `preview_urls: false`.
- Crons: `"0 * * * *"`, once an hour. The handler runs the nightly reflection when it is 03:00 in the owner's timezone, and the weekly backup on Sunday at 03:00. This is the same approach as Trail.
- Observability: logs on, `persist: false`. Never log the text of captures.

### Sign-in

Single user, copied from Trail and simplified:

- The first-run setup screen needs a one-time **setup code**, set beforehand as a Wrangler secret (`SETUP_CODE`). This stops a stranger who finds the URL first from claiming the app. Once setup is done, the setup screen is gone for good.
- On first visit with no account, a setup screen sets a passcode (hashed with PBKDF2 via WebCrypto, as Trail does). It then offers to add a passkey (Face ID on iPhone, Touch ID on Mac).
- After that, the login screen offers the passkey, with the passcode as fallback. Repeated failures are locked out in KV, as in Trail (5 tries, then 15 minutes).
- Sessions use an HttpOnly, Secure, SameSite=Lax cookie that lasts 90 days and renews on use, so the home-screen app rarely asks to sign in again.
- Every route except `/login*`, the manifest, icons and the service worker requires a session (enforced in `hooks.server.ts`).
- A passkey made for `alfred.trail.gripe` cannot be used on `trail.gripe`, and vice versa (the RP ID is the exact host). This is intended.

### Data model (D1)

All IDs are text (`crypto.randomUUID()`). All timestamps are ISO UTC text. Fields named `*_date` are plain `YYYY-MM-DD` dates in the owner's timezone. `source_capture_id` links every filed record back to the capture it came from, so the old "Source" relation carries over.

| Table | Columns |
|---|---|
| `settings` | single row: `timezone`, `passcode_hash`, `passcode_salt`, `ai_model`, `created_at` |
| `passkeys` | `id`, `public_key`, `counter`, `name`, `created_at` |
| `sessions` | `id_hash`, `expires_at`, `created_at` |
| `captures` | `id`, `client_id` (unique, from the device, for idempotency), `raw_input` (never updated), `source` (`voice`\|`text`), `status` (`processing`\|`question`\|`review`\|`failed`\|`filed`\|`discarded`), `summary`, `question`, `answers` (JSON array), `proposal` (JSON: the AI's items), `error`, `created_at`, `processed_at`, `filed_at` |
| `tasks` | `id`, `title`, `details`, `priority` (`high`\|`medium`\|`low`\|null), `due_date`, `status` (`todo`\|`doing`\|`done`), `project`, `goal_id`, `tags` (JSON), `source_capture_id`, `created_at`, `completed_at`, `sort` |
| `goals` | `id`, `title`, `details`, `horizon` (`short_term`\|`long_term`), `status` (`active`\|`paused`\|`done`\|`dropped`), `target_date`, `milestones` (JSON list of `{text, done}`), `source_capture_id`, `created_at` |
| `habits` | `id`, `name`, `details`, `frequency` (free text as said, e.g. "4x per week"), `target_per_week` (int, parsed; 7 = daily), `active`, `goal_id`, `source_capture_id`, `created_at` |
| `habit_log` | `id`, `habit_id`, `date`, `note`, `source_capture_id`, `created_at`; UNIQUE(`habit_id`, `date`) |
| `journal` | `id`, `date`, `title`, `body`, `type` (`reflection`\|`event`\|`gratitude`\|`win`\|`struggle`\|`other`), `tags` (JSON), `source_capture_id`, `created_at` |
| `notes` | `id`, `title`, `details`, `type` (`idea`\|`memory`\|`insight`\|`note`), `tags` (JSON), `pinned` (0/1, shown as "Important"), `source_capture_id`, `created_at` |
| `reflections` | `date` (the day reflected on, PK), `learnings` (markdown), `briefing` (markdown, for the following morning), `model`, `generated_at` |
| `search` | FTS5 virtual table over (`kind`, `ref_id`, `title`, `body`, `date`), kept in sync by the app on every write. It covers captures (raw input), tasks, goals, habits, journal and notes. |

Goal progress is computed, not stored. If the goal has milestones, progress is the share of milestones done; otherwise it is the share of linked tasks done.

### Capture flow

1. **On the device.** The owner taps the mic or types. The input gets a `client_id` (a UUID) and is written to an **outbox in IndexedDB** before anything is sent.
   - Voice: `MediaRecorder` records. The blob goes into the outbox, is POSTed to `/api/transcribe`, and its text then becomes the capture. A live timer and level meter show while recording, and recording stops at 5 minutes.
   - Typed text goes straight in as a capture.
   - An outbox item is removed only after the server confirms it. On failure it stays and shows "Not sent yet — Retry". The outbox is retried on app open, on `online` events and when the Today page becomes visible.
2. **`POST /api/transcribe`**, which takes audio. It runs Workers AI `@cf/openai/whisper-large-v3-turbo`, or the current best Whisper model on Workers AI, and returns text. It accepts mp4/AAC from Safari and webm/opus. It is limited to about 25 MB per request. If transcription fails, the client keeps the audio and offers "Retry".
3. **`POST /api/captures`**, which takes `{client_id, raw_input, source}`. It inserts into `captures` with `status=processing` and **returns at once**; a repeated `client_id` returns the existing capture. It then runs the AI step in `ctx.waitUntil`.
4. **AI step (`extract`).**
   - It sends the system prompt, the context and the raw input to the Workers AI chat model with JSON-schema output (`response_format: { type: "json_schema", ... }`).
   - The context is: today's date and time and weekday in the owner's timezone; open tasks (id, title, due, project), active goals (id, title) and active habits (id, name), capped at about 150 items; and previous answers to clarifying questions.
   - The output schema is the current app's `ExtractionSchema.json`, carried over: `summary`, `items[]` (kind, title, details, intent, due_date, priority, project, horizon, frequency, entry_date, tags, related_goal_id, related_habit_id, duplicate_of_id) and `clarifying_question`.
   - **Validate everything**: kinds and enums, dates parse as real `YYYY-MM-DD`, and every referenced ID exists in the context. An invalid field is nulled, not trusted.
   - If the JSON is invalid, retry once. If it is still invalid, set `status=failed` with a readable `error`.
   - If a question is returned, set `status=question`; otherwise set `status=review`.
5. **The client polls** `GET /api/captures/:id` every 1.5 s while it is processing (up to 60 s, then "Still working — check back"). The review card appears in place.
6. **Review card.** It shows Alfred's summary and the item list. Each item has a kind chip (changeable), an editable title, a date and priority where relevant, goal or habit links, a "Possible duplicate of: X" warning that unticks the item by default, and an include tick box. The actions are **File it**, **Answer the question** (which re-runs the AI step with the answer appended), **Retry**, **Save as note** and **Discard**.
7. **`POST /api/captures/:id/file`**, which takes the reviewed items.
   - It writes all records **in one D1 batch** (`db.batch`, which is atomic), each with `source_capture_id`, and updates the FTS index.
   - It sets `status=filed` and `filed_at`. A capture that is already filed returns its existing result instead of writing again (idempotent).
   - If every item is unticked, it files one `note` holding the raw input.
   - A `habit_checkin` becomes a `habit_log` row for `entry_date` or today. An existing row for that date is updated, not duplicated.

### AI models (Workers AI)

- **Sorting, reflection and Ask Alfred:** default `@cf/meta/llama-3.3-70b-instruct-fp8-fast`, which Trail already uses for JSON extraction on this account. The model ID is stored in `settings.ai_model` so it can be switched without a deploy. **The builder checks the current Workers AI catalogue** for a stronger model that supports JSON-schema output within free-tier limits and uses that as the default if one exists. Settings offers a short, fixed list of models that were checked.
- **Speech-to-text:** Whisper on Workers AI (see step 2).
- The prompts are written for a mid-size open model: short rules, a few worked examples for splitting and date resolution, and strict JSON. The review card is the safety net, so the prompt should prefer clear, conservative items over clever ones.

### AI usage guard (protects Trail)

- Alfred keeps its own daily counter in KV (`ai:<UTC date>`), estimated in neurons from the token counts each call returns (or from input and output length when none are returned). This is Claude's call: Alfred may use at most **half of the account's free daily allowance**, and the rest is kept for Trail. The cap is a constant in the code, and the builder sets it from the current free allowance.
- Order of what pauses as Alfred nears its cap:
  1. At 70%, **Generate now**, **Ask** and the nightly reflection pause. They show "Alfred's AI is resting until tomorrow". Search without AI still works.
  2. At 100%, **sorting pauses** too. New captures are still saved instantly and shown as "Waiting — AI resumes tomorrow", with **Save as note** available. The hourly cron resumes waiting captures after the daily reset at 00:00 UTC (08:00 Singapore).
  3. Transcription draws on the same cap. At 100%, voice recordings are kept on the device with "Type it instead".
- Settings shows today's usage as a share of Alfred's cap.
- When a Workers AI call fails because of quota (for example, Trail used the pool up first), Alfred treats it the same way as hitting its cap.

### Screens

The navigation is a bottom tab bar on iPhone and a left sidebar on Mac/desktop: **Today · Tasks · Habits · Journal · More** (More opens Goals, Notes, Inbox, Ask and Settings). A floating **mic button** sits on every screen (bottom right, above the tab bar); tapping it opens the capture sheet with recording already started. Long-pressing it, or the "Type instead" link, opens the text box. On Mac, the `/` key or ⌘K opens a typed capture.

```
┌ Today ── Mon 30 Nov ────────────┐
│ Good morning.                    │
│ ▸ Briefing (3 lines)             │
│ ▸ Learnings from yesterday  ⌄    │
├ Needs review (2) ───────────────┤
│  "pick up dry cleaning and…" →   │
├ Tasks: overdue & due today ─────┤
│ ○ Send invoice to Kepler   High  │
│ ○ Book dentist          Due today│
├ Habits today ───────────────────┤
│ [✓] Gym 3/4 this wk  [ ] Read    │
├ Important ──────────────────────┤
│ ★ Passport renewal by Feb        │
└──────────────────────── (🎤) ───┘
```

- **Today** (the morning check):
  - a greeting and date, the briefing, and "Learnings from yesterday" (collapsible, from `reflections`; if none exist yet, a "Generate now" button);
  - captures waiting for review or with a question;
  - tasks that are overdue, due today or marked doing, with a tap to complete;
  - today's habits, with a tap to tick and progress for the week;
  - pinned Important notes;
  - "On this day": journal entries from 1 week, 1 month and 1 year ago, when they exist.
- **Tasks**: filters Today / Upcoming / Anytime / Done, plus grouping by project. Tap to complete (undo via a toast), swipe or button for doing, and inline edit of title, due, priority, project and goal. Manual add, without AI, is also available.
- **Habits**: one row per active habit, with a tick for today and a week strip of the last 7 days (tap any day to toggle it). There is a streak count and this week's count against the target. Tapping a habit shows its history as a calendar heat-grid of the last 12 weeks, plus notes.
- **Goals**: active goals with a progress bar. A goal's page shows its milestones (checkable), linked tasks and habits, and its source captures. You can change status and target date.
- **Journal**: a reverse-chronological timeline grouped by day, with type chips and tag filters, and a month jump. Tap an entry for the full text and its original capture.
- **Notes**: Ideas / Memories / Insights / Notes filters, a pin toggle (Important) and tag filters.
- **Inbox**: every capture newest first, with status. Each shows the original words exactly as said and what was filed from them, with links. Failed and processing captures can be retried here.
- **Ask Alfred**:
  - A search box gives instant FTS5 results across everything.
  - An "Ask" button sends the question, together with the top ~20 FTS matches (and recent items if there are few matches), to the chat model. The answer must cite records as `[kind:id]`, which are rendered as links. If nothing relevant is found, it says so rather than guessing.
  - It is read-only: Ask never changes data. Changing data by conversation stays future work.
- **Settings**: timezone, AI model choice, passkeys (add or remove), change passcode, "Export all data" (a JSON download), the last backup time and sign out.

### Nightly reflection and morning briefing

- An hourly cron runs. When the owner's local time is 03:00 and there is no `reflections` row for yesterday, it gathers yesterday's activity. That covers captures (raw input), journal entries, tasks completed and created, habit ticks and misses against target, and new notes and goals.
- The chat model writes:
  - **Learnings**: 3–5 short bullets on patterns, wins, slips and recurring themes, grounded only in that data, with no generic advice.
  - **Briefing**: 2–4 lines for the morning, covering what's due today, overdue items, the habits most at risk this week and one nudge tied to a goal.
- It stores both in `reflections`. If yesterday had no activity, it writes a one-line briefing only.
- "Generate now" on Today runs the same function on demand (rate-limited to once per 10 minutes via KV).

### Backup and export

- **Export**: `GET /api/export` returns every table as one JSON file, as a download.
- **Weekly backup**: Sunday at 03:00 local, the same JSON goes to KV under `backup:<date>`, and the last 8 are kept (as Trail does). R2 can be added later.

### PWA

- `manifest.webmanifest`: name "Alfred", `display: standalone`, theme and background colours, and icons at 192, 512 and maskable sizes, plus `apple-touch-icon` (the existing Alfred icons are reused). There are `apple-mobile-web-app-capable` and status-bar meta tags, and safe-area insets are respected.
- Service worker (SvelteKit `src/service-worker.ts`):
  - It precaches the app shell and static assets, so the app opens instantly and the capture sheet works offline.
  - API requests are **never** cached.
  - Navigations fall back to the cached shell when offline, with an "Offline — captures will send when you're back" banner.
- Design: a clean, calm look with light and dark modes following the system. It takes a cue from Trail's typography (Fraunces for headings, Instrument Sans for body) so the two apps feel related, but uses a distinct accent colour. Tap targets are at least 44 px.

### Error handling (summary)

| Failure | What happens |
|---|---|
| Offline or send fails | The capture stays in the device outbox and shows "Not sent yet — Retry", with automatic retry later |
| Transcription fails | The audio is kept on the device; Retry is offered, or "Type it instead" |
| AI is invalid, times out or fails | `status=failed`, the raw input is safe, and the owner can Retry or Save as note |
| Filing fails partway | Impossible: one atomic D1 batch. A retry is idempotent |
| Session expires mid-capture | The outbox keeps the input; after login the outbox sends |

### Repo changes

- This work lives on branch `cloudflare-rebuild` in `zapperbolt/alfred`.
- The old `backend/`, `frontend/`, `ios/`, `supabase/` and `render.yaml` are **removed** from the tree (they remain in git history).
- The README is rewritten for the new app: setup, deploy and costs.
- The new app is at the repo root, in the same layout as Trail: `src/`, `migrations/`, `worker/`, `static/`, `wrangler.jsonc` and `wrangler.toml`.

### Deploy (first time)

These are one-time steps on the owner's Cloudflare account. The builder runs them only with the owner's go-ahead, because they create resources on the account:

1. `npx wrangler whoami`. Confirm it is the personal account that holds `trail.gripe`.
2. `npx wrangler d1 create alfred` and `npx wrangler kv namespace create alfred`. Put the IDs in `wrangler.jsonc`.
3. `npx wrangler d1 migrations apply alfred --remote`.
4. `npm run build && npx wrangler deploy`. The custom-domain route creates the `alfred.trail.gripe` DNS record and certificate automatically.
5. Open https://alfred.trail.gripe, set the passcode, add a passkey, and on iPhone choose Share → Add to Home Screen.

### Testing

- **Unit (Vitest):**
  - extraction validation and coercion (bad enums, bad dates, unknown IDs, malformed JSON, retry path);
  - date helpers in the owner's timezone;
  - filing (the item-to-record mapping, an all-unticked capture becoming a note, a habit check-in upserting, idempotency);
  - goal progress and habit streak/week counts;
  - the reflection trigger (03:00 local, at most once a day);
  - passkey, passcode and session (ported from Trail's tests).
- **Integration:** run locally with `wrangler dev` (local D1 and KV, remote AI binding). Then go through the whole flow in the browser preview: set up, sign in, capture by text, review, file, check each screen, tick a habit, complete a task, Ask, Export.
- **On-device check after deploy:** add to the iPhone home screen; record voice and file it; open in Mac Safari and sign in with a passkey.

## Left to the builder

- Exact Workers AI model IDs (chat and Whisper), confirmed against the current catalogue and free-tier limits.
- Prompt wording and few-shot examples.
- Visual details within the direction above (colours, spacing, icons).
- Internal module layout.
