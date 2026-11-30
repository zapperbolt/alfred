# Alfred

A quiet place for your thoughts. Speak or type, and Alfred keeps it as a journal page **in your own words**. It also notices the practical things in what you said (tasks, habits, ideas) and offers them as one-tap chips. It runs on your own domain, at **https://alfred.trail.gripe**, as a home-screen app on iPhone and in Safari on a Mac.

Everything runs on your Cloudflare account: Workers, D1, KV and Workers AI. There are no other services or API keys.

## How it feels

- **Two taps to a saved page.** Tap the mic and talk. Tap Done. Your words are already saved, lightly tidied (stutters, "um", capitals). Underneath, "Alfred noticed" shows up to three chips. Tap the ones you want, or ignore them.
- **Your words stay yours.** Alfred never rewrites an entry. The AI can only *suggest* small fixes: spelling, "she go" → "she goes", missing apostrophes. Code rejects any fix that touches a negation, a number, a name, a pronoun or a swear word, or that swaps in a different word. **As said** shows exactly what you said, and changed words are faintly underlined.
- **Today is a page, not a dashboard.** You see the date, one question for the morning or evening, and the mic. Below, quietly: today's tasks, habits as "2 of 3 this week", and Important notes.
- **Consistency without guilt.**
  - Habits are counted by the week, never as a streak that resets.
  - Every habit can have a 2-minute version.
  - Your evening is one optional page.
  - "Hold me to this" on a task means Alfred asks you once, quoting your own words: Done / Still on / Let go.
  - After three days away there is no backlog, just *Welcome back* and an optional *Start fresh*.
  - On Sunday evening and Monday, *Your week in your own words* shows your own sentences.
- **Nightly learnings** quote you back with one question. Each quote is checked in code to be really yours.
- **Ask Alfred** searches everything and answers from your own records, with links.

The decisions behind all of this are in [`docs/senate/alfred-features-RATIFIED.md`](docs/senate/alfred-features-RATIFIED.md). The design is in [`docs/superpowers/specs/`](docs/superpowers/specs/).

## Costs and the AI allowance

Alfred stays inside the Workers free plan and the Workers AI free allowance of 10,000 neurons a day. That allowance is **shared with Trail** on the same account, so Alfred caps itself at half of it.

- At 70% of its share, these pause until the allowance resets at 08:00 Singapore time: tidying entries, Ask, nightly learnings and "Generate now".
- At 100%, sorting and transcription pause too. New entries are still saved instantly and sorted the next morning.
- Settings shows today's use.

Rough costs:

| Action | Approximate cost |
|---|---|
| Typed capture, sorted on Llama 3.3 70B | about 150–200 neurons |
| Tidying an entry, on Gemma 4 26B | a few neurons |
| One minute of voice, on Whisper | about 47 neurons |

## Run it locally

Requirements: Node 22 or later, and `npx wrangler login` on your personal Cloudflare account. Workers AI always runs remotely, even in local dev, and counts against the shared allowance.

```bash
npm install
cp .dev.vars.example .dev.vars   # fill in SESSION_SECRET and SETUP_CODE
npm run db:migrate:local
npm run cf:dev                    # http://localhost:8787
```

Tests and checks:

```bash
npm test
npm run check
```

`DEV_TOOLS=1` in `.dev.vars` enables `/api/dev/golden`. That route runs the golden cleanup set ([`src/lib/server/clean.fixtures.ts`](src/lib/server/clean.fixtures.ts)) against the real cleanup model, which is the launch check for AI tidying.

**Golden run, 2026-11-30, Gemma 4 26B: pass.**
- 22 entries; 21 answered and 1 timed out, keeping the code-only tidy.
- **Zero changes in meaning.**
- Every expected fix was made: didnt → didn't, definately → definitely, "she know" → "she knows", "a hour" → "an hour", and so on.
- The guard rejected the two traps: "loose" → "lose" (already a real word) and "Their" → "There" (changes a pronoun).

## Deploy (first time)

Each step creates something on your Cloudflare account.

1. Run `npx wrangler whoami` and confirm it is the personal account that holds `trail.gripe`.
2. Run `npx wrangler d1 create alfred` and `npx wrangler kv namespace create alfred`. Put both IDs in `wrangler.jsonc`.
3. Run `npx wrangler secret put SESSION_SECRET` with a long random value, and `npx wrangler secret put SETUP_CODE` with a code only you know.
4. Run `npx wrangler d1 migrations apply alfred --remote`.
5. Run `npm run build && npx wrangler deploy`. The custom domain `alfred.trail.gripe` is created automatically. Trail is not touched.
6. Open https://alfred.trail.gripe and enter the setup code. Choose a passcode, then add Face ID under Settings. On iPhone, tap Share → **Add to Home Screen**.

## Layout

| Path | What it holds |
|---|---|
| `src/lib/server/` | Captures, cleanup and its guard, extraction, filing, records, rituals, reflection, cron, AI and usage guard, sign-in |
| `src/lib/client/` | The outbox, which keeps unsent entries on the device; the recorder; API calls |
| `src/lib/components/` | The capture sheet, entry page, chips and rituals |
| `src/routes/` | Today, Tasks, Habits, Journal, Goals, Notes, Inbox, Ask, Settings, and the API |
| `migrations/` | The D1 schema |
| `worker/index.ts` | The Worker entry: the SvelteKit app plus the hourly cron |

The earlier Notion-based versions (the FastAPI server, the Next.js app and the SwiftUI iPhone app) are in the git history before this rebuild.
