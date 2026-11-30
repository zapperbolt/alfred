<div align="center">

# Alfred

**A quiet place for your thoughts.**

Speak or type. Alfred keeps it as a journal page **in your own words**,<br>
notices the practical things in what you said, and helps you keep going, without the guilt.

**[alfred.trail.gripe](https://alfred.trail.gripe)** · iPhone home-screen app · Safari on Mac

`SvelteKit` · `Cloudflare Workers` · `D1` · `Workers AI` · `211 tests`

</div>

---

## Why Alfred exists

Most journaling apps do one of two things. They give you an empty box and leave you to it, or they let an AI "improve" what you wrote until you're reading someone else's diary.

Alfred is built on one promise: **your entries stay yours.** It tidies the stumbles of speech, like the "um", the "i i" and the missing apostrophe, and nothing more. Everything else it does happens *around* your words, never *to* them:

- It quietly picks out the tasks, habits and ideas in what you said.
- It gives you one gentle question a day.
- On Sunday evening and Monday, it shows you your week in your own sentences.
- It counts habits by the week, so one bad day never wipes out your progress.

It's designed for someone who struggles with consistency. Being consistent should never feel like being graded.

---

## What it does

### 🎙️ Capture in two taps
Tap the mic, talk, tap **Done**. Your page is saved before any AI runs, so nothing you say is ever lost. That holds when you're offline, signed out, or out of the AI allowance.

- Recordings are saved to the device every 5 seconds.
- Long reflections roll into new segments instead of being cut off.
- Anything unsent waits safely on the device and sends when you're back.

### ✍️ Your words, lightly tidied
| You said | Your page says |
|---|---|
| `um so i i didnt want to get up` | `So I didn't want to get up.` |
| `I definately need to stop comparing myself` | `I definitely need to stop comparing myself.` |
| `fucking hell what a day. visited ah ma` | `Fucking hell what a day. Visited ah ma.` |

The AI may only **propose** tiny edits. Code checks every edit and refuses any that would:

- change a negation, number, name, pronoun or swear word;
- swap a real word for another real word ("quite" → "quiet", "loose" → "lose");
- change your tense, or turn "might" into "must";
- touch more than about 5% of the entry.

Changed words are faintly underlined. **As said** always shows exactly what you said. Once you edit a page yourself, it's yours, and Alfred never touches it again.

### 🪶 "Alfred noticed"
Under each page, up to three one-tap chips appear: *Email Priya the deck · Thu 3 Dec*, *Gym · done today*, *Reading · new habit*.

- Nothing is filed until you tap it.
- Relative dates are worked out for you ("by Thursday" becomes the actual date).
- Likely duplicates are flagged.
- When something is unclear, Alfred asks one question.
- **Hold me to this** on a task means Alfred asks you once, quoting your own words, whether it happened: *Done · Still on · Let go*. "Let go" is a perfectly good answer.

### 🌅 Today is a page, not a dashboard
You see the date, then your morning overview or tonight's check-in, and the mic. Below, quietly:

- today's tasks;
- habits as *2 of 3 this week*;
- notes you've marked Important;
- *On this day* from a week, a month and a year ago.

There are no streaks, red badges or overdue counts.

### 🌙 Evening check-in
The first time you open Alfred after 6pm, a calm check-in asks a few hand-written questions, one at a time. None of them are written by AI:

- Did this morning's one thing happen?
- How did today go?
- What went well?
- What didn't get done, or didn't go to plan?
- What would you do differently tomorrow?
- What are you grateful for?
- Anything else on your mind?

Answer by voice or typing, or skip any of them. It ends with a 1–5 mood and **one thing for tomorrow**, and your answers become **one journal page in your words**, with the questions as small headings. If you close it, a card on Today waits quietly until midnight.

### ☀️ Morning check-in
Before noon Alfred asks three things, one screen at a time: **your three for today** (pick from your list or write them, and new ones become tasks due today), **what could get in the way**, and **your energy**. Today then shows your three with ticks, what's on, the "from before" pile, today's habits and what's coming up. At night the check-in starts by asking which of the three got done.

### 🫡 Alfred looks out for you
Nudges worked out by code, with no AI, show on Today and arrive as at most one notification a day:
- three days without writing
- a task you've pushed back three times
- a goal nothing has moved this week
- a set-day habit not ticked by evening ("It's Monday: Gym isn't ticked yet")
- a weekly habit that now needs every remaining day
- an exam or deadline in two days, or a birthday in three
- someone you meant to keep in touch with
- a decision you said you'd look back on

**Honest mode** (Settings) says the same things more plainly. It calls out excuses and promises to yourself, and never shames.

### 🔔 Reminders on your phone
Web Push to the home-screen app: a morning overview, the evening check-in (skipped if done), events within the hour, and one nudge a day. It is encrypted (RFC 8291) and signed (VAPID) inside the Worker. Turn it on in Settings; on iPhone, add Alfred to the Home Screen first.

### 🔁 Habits: daily, set days, or weekly
- **Every day** habits (wake at 6, eat properly) sit on their own, grouped morning / anytime / evening. **Set days** (gym Mon · Wed · Fri) and **N a week** each have their own section.
- Each habit shows a 7-day strip and "82% lately" (the share of the last four weeks), never a streak that resets.
- **Numbers:** a habit can track hours slept, glasses of water or steps.
- **Back on it:** after a slip, ticking it again says so quietly. 2-minute versions still count.
- **Welcome back** and **your week in your own words** are unchanged.

### 🎯 Goals you can measure, and goals you can't
- A measurable goal (save $2,000, weigh 72 kg) has a start, a target, readings and a small chart.
- A goal like "see abs" has no progress bar. It shows its milestones and how consistent its linked habits have been.
- Every goal has a **why it matters**.

### 📅 Calendar, events and people
- **Events** have a date, an optional time and a person. Exams, deadlines and trips are their own kinds; birthdays and anniversaries repeat each year.
- **Calendar** is a month view of events, tasks due and journal pages; tap a day to see it.
- **People** keeps a birthday (with or without the year), things to remember, gift ideas and "keep in touch every N days".
- **Alfred notices them:** "Mia's presentation next Thursday at 2" becomes an event chip with Mia. "Wake up at 6 every day" becomes a daily-habit chip, never a task. "Maybe learn guitar" becomes an idea, because thinking isn't committing.

### 📊 Looking back
- **Weekly and monthly reviews:** the numbers are counted in code. On Mondays and on the 1st, the AI writes one paragraph from those numbers only.
- **Patterns** (code only): your mood on days you did a habit versus days you didn't, mood after enough sleep, habits that go together, and what keeps coming up.
- **Timeline:** goals set and reached, milestones, trips, people, wins, memories and decisions, month by month.
- **You wrote about this before:** a journal page links to earlier pages about the same things.

### 💭 Learnings that quote you
Each night Alfred picks a few phrases you actually wrote and asks one short question about each. Code checks every quote word for word, so a quote can't be made up, can't drop a "not", and can't be pulled from inside a word ("happy" from "unhappy"). Self-help phrases such as "journey" or "you've got this" are filtered out. The morning briefing is built in code and never lists what you missed.

### 🔎 Ask Alfred
Search everything instantly, or ask *"what did I say about the gym?"*. Answers come only from your own records, with links back to them.

### 📚 Everything else
- **Tasks:** Today, Upcoming, Anytime and Done; repeating tasks, steps, time estimates (Today warns when you've planned more than your hours), and a "from before" pile with Today / Tomorrow / Someday / Drop.
- **Journal:** a timeline with filters.
- **Notes:** ideas, memories, insights, decisions (with a date to look back), a bucket list, learning and links.
- **Inbox:** every capture exactly as said.
- **Settings:** Face ID / Touch ID, timezone, AI model, export.
- **Backups:** a JSON backup every week, kept for 8 weeks.

---

## How a capture flows

```mermaid
flowchart LR
    A[🎙️ You speak or type] --> B[(Device outbox<br/>IndexedDB)]
    B -->|online| C[POST /api/captures]
    C --> D[(D1: capture + journal page<br/>saved at once, mechanical tidy)]
    C -.->|in the background| E{AI allowance?}
    E -->|sort| F[Llama 3.3 70B<br/>what you noticed]
    E -->|tidy| G[Gemma 4 26B<br/>proposes small edits]
    G --> H[Edit guard in code<br/>keeps only safe edits]
    H --> D
    F --> I[Alfred noticed<br/>one-tap chips]
    I -->|you tap| J[(Tasks · habits · goals · notes)]
```

---

## Privacy and data

- **Single user.** Everything lives in your own Cloudflare account: D1 for data, KV for small state, Workers AI for the models. Nothing goes to any other service.
- **Sign-in:** a passcode (PBKDF2), plus passkeys (Face ID or Touch ID) for one-glance unlock. Sessions are signed cookies, and you can sign out everywhere with one tap.
- Your exact words (`raw_input`) are **written once and never changed**.
- Pages are never cached by the service worker. Logs never store what you wrote.
- **Export everything** from Settings as one JSON file. Passkeys and passcode hashes are never included.

---

## The AI allowance

Alfred runs on the Workers AI **free allowance** of 10,000 neurons a day, reset at 08:00 Singapore time. The same Cloudflare account also runs Trail, so Alfred limits itself to half.

| Used | What happens |
|---|---|
| Under 70% | Everything works |
| 70% | Tidying, Ask and nightly learnings pause. Pages keep their code-only tidy |
| 100% | Sorting and transcription pause too. New entries are still saved instantly and are sorted the next morning |

Rough costs:

| Action | Approximate cost |
|---|---|
| Sorting an entry, on Llama 3.3 70B | about 150–200 neurons |
| Tidying an entry, on Gemma 4 26B | about 4–10 neurons |
| One minute of voice, on Whisper | about 47 neurons |

Every AI call has a timeout, and background work finishes within about 25 seconds. Settings shows today's usage.

---

## Getting started

### Requirements
- Node 22 or later
- A Cloudflare account, signed in with `npx wrangler login`. Workers AI always runs remotely, even in local dev.

### Run locally
```bash
npm install
cp .dev.vars.example .dev.vars      # set SESSION_SECRET and SETUP_CODE
npm run db:migrate:local
npm run cf:dev                       # http://localhost:8787
```

### Test
```bash
npm test          # 211 tests (Vitest; better-sqlite3 with FTS5 stands in for D1)
npm run check     # svelte-check, 0 errors
```

With `DEV_TOOLS=1` in `.dev.vars`, `GET /api/dev/golden` runs the **golden cleanup set** of 22 entries against the real tidy model. It was the launch check for AI tidying.

**Last run, 2026-11-30, Gemma 4 26B: pass.**
- Zero changes in meaning across all 22 entries.
- Every expected fix was made.
- The guard caught the trap swaps "loose" → "lose" and "Their" → "There".

### Deploy

1. Check you're on the right Cloudflare account:
   ```bash
   npx wrangler whoami
   ```
2. Create the database and KV namespace, then put both IDs in `wrangler.jsonc`:
   ```bash
   npx wrangler d1 create alfred
   npx wrangler kv namespace create alfred
   ```
3. Set the two secrets:
   ```bash
   npx wrangler secret put SESSION_SECRET   # a long random value
   npx wrangler secret put SETUP_CODE       # a code only you know, used once
   ```
4. Apply the schema:
   ```bash
   npx wrangler d1 migrations apply alfred --remote
   ```
5. Build and deploy:
   ```bash
   npm run build && npx wrangler deploy     # creates alfred.trail.gripe
   ```

Then open the site, enter the setup code and choose a passcode. Add Face ID in Settings, then on iPhone choose Share → **Add to Home Screen**.

> **Note:** the Workers Free plan allows 10 D1 databases per account.

---

## Project structure

```
src/
├── lib/
│   ├── server/          # everything that runs on the Worker
│   │   ├── captures.ts  #   save → sort → tidy, idempotent on client_id
│   │   ├── clean.ts     #   mechanical tidy + the AI edit guard
│   │   ├── extract.ts   #   "Alfred noticed": prompt, context, strict validation
│   │   ├── file.ts      #   atomic, claim-first filing of chosen chips
│   │   ├── rituals.ts   #   intention, follow-ups, welcome back, week in words
│   │   ├── reflect.ts   #   nightly learnings (quote-checked) + code-built briefing
│   │   ├── ask.ts       #   search + answers from your own records
│   │   ├── ai.ts        #   Workers AI wrapper: timeouts, deadlines, usage
│   │   ├── usage.ts     #   the daily allowance guard
│   │   ├── cron.ts      #   the hourly job (03:00 reflection, Sunday backup)
│   │   └── records/     #   tasks, goals, habits (weekly), journal, notes
│   ├── client/          # outbox (IndexedDB), chunked recorder, API calls
│   ├── components/      # capture sheet, entry page, chips, rituals
│   └── prompts.ts       # the hand-written prompt library
├── routes/              # Today, Tasks, Habits, Journal, Goals, Notes, Inbox, Ask, Settings + /api
└── service-worker.ts    # app shell only; never caches your pages
migrations/              # D1 schema
worker/index.ts          # Worker entry: SvelteKit + scheduled()
docs/                    # design, plan and the senate's binding decisions
```

---

## How it was decided

Alfred's features weren't guessed. They were argued over by a **senate**: four committees, each with one member arguing for a proposal and one arguing against, covering:

- your words stay yours
- consistency without guilt
- a seamless, reflective feel
- budget and platform limits

Every claim was checked before a decision became binding. After the build, a **delta pass** checked the code against those decisions. It confirmed and fixed 12 real bugs, each with a test that failed before the fix, and logged one claim as false.

- 📜 Binding decisions: [`docs/senate/alfred-features-RATIFIED.md`](docs/senate/alfred-features-RATIFIED.md)
- 🧭 Design: [`docs/superpowers/specs/2026-11-30-alfred-cloudflare-design.md`](docs/superpowers/specs/2026-11-30-alfred-cloudflare-design.md)
- 🛠️ Build plan: [`docs/superpowers/plans/2026-11-30-alfred-cloudflare.md`](docs/superpowers/plans/2026-11-30-alfred-cloudflare.md)

---

## Roadmap

- [x] Journal-first capture, own-words tidy with a code guard, one-tap chips
- [x] Today page, rituals, weekly habits, welcome back, week in your own words
- [x] Nightly quote-checked learnings, Ask Alfred, backups, export
- [x] Live at alfred.trail.gripe
- [ ] Check on a real iPhone whether the mic asks for permission every time
- [ ] Measure CPU on the free plan with `wrangler tail`
- [ ] Capture when Alfred is opened with no signal (an offline capture page)
- [x] Second build: daily habits, measured goals, calendar, people, morning check-in, nudges, honest mode, push reminders, reviews, patterns, timeline
- [ ] Check push notifications on a real iPhone home-screen app

---

<sub>Earlier versions of Alfred, which filed everything into Notion (a FastAPI server, a Next.js app and a SwiftUI iPhone app), are in this repo's history before the Cloudflare rebuild.</sub>
