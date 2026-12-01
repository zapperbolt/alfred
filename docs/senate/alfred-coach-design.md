# Alfred as a personal life coach — revamp brief (2026-12-01)

## The owner's words (2026-12-01)
"I js still think the app just needs a whole revamp ... we are tryna build a personal life coach. I think we are far from the goal. js brainstorm, revamp the whole app to feel more like it."
Earlier the same day: "I don't feel compelled to use it ... there's nth to look forward to ... I don't think there's much I can see myself learning or improving. I need to gain momentum and focus." Earlier standing requirements (senate 2026-11-30, `docs/senate/alfred-features-RATIFIED.md`): entries stay ~95% the owner's own words (D1–D4), no guilt mechanics (D13, R7, R13), seamless, reflective, spiritual feel. Owner lacks consistency and discipline. Standing instruction: build and deploy without waiting for approval.

## Ground truth (current app, verified by orchestrator)
- SvelteKit on Cloudflare Workers, D1, KV, Workers AI only, free plan. Alfred's AI budget: 5,000 neurons/day (`src/lib/server/usage.ts:7`); at 70% "extra" uses pause (`usage.ts:48-51`). Models: llama-3.3-70b (`ai.ts:12`), gemma-4-26b for cleanup (`ai.ts:20`), whisper (`ai.ts:21`). Cron every 15 min (`wrangler.jsonc:21`).
- Tables: settings, passkeys, captures, goals (title/details/horizon/status/milestones, `migrations/0001_init.sql:44`), tasks, habits, habit_log, journal, notes, reflections (nightly learnings+briefing, `0001_init.sql:134`), goal_log, people, events, days (morning priorities/obstacle/energy, `0002_life.sql:88`), reviews (week/month stats + one AI paragraph, `0002_life.sql:97`), push.
- Surfaces: Today, Tasks, Journal, Progress, More → Habits, Goals, Calendar, Notes, People, Inbox, Settings; plus Ask, Reviews, Timeline. Evening check-in (7 fixed questions, `CheckinFlow.svelte`), Morning flow ("pick your three", `MorningFlow.svelte`), mic capture → mechanical clean → AI edit-only cleanup → chips "Alfred noticed" (`CaptureSheet.svelte:192`).
- AI never speaks to the owner directly except: reviews' one paragraph (`reviews.ts:130`), nightly learnings as verified quotes + a question (`reflect.ts`), Ask answers.

## Diagnosis (orchestrator's thesis — attack it)
Alfred is a careful *record keeper* with ~14 surfaces. A coach is a *relationship with a direction and a loop*. Missing:
1. **A voice that answers.** You talk; Alfred files chips. Nobody responds. (Rosebud: every entry gets a reflection + a "go deeper" follow-up; Rocky.ai: daily coaching conversation.)
2. **A direction.** Goals sit under More; habits and tasks don't roll up to anything the owner cares about. Nothing says *who you're becoming*.
3. **A loop.** Plan → do → look back → adjust. Pieces exist (morning three, evening check-in, reviews) but they don't connect or hand off to each other, and the weekly review never asks "so what will you change?".
4. **Noticing.** A coach notices: "Gym slipped three times this week, all on late nights." Patterns exist (`patterns.ts`) but are passive, buried on Progress.
5. **Too many places.** Notes, People, Calendar, Timeline, Inbox, Ask, Reviews dilute the core.

## Proposed revamp (to be argued)
A. **Coach home (Today).** Top: a short coach message for this moment (morning / day / evening), built from code templates + the owner's own quoted words; optional one AI sentence grounded on quotes. Below: today's focus, habits, your three. One primary action button that changes by time: "Plan my day" / "Check in" / "Talk to Alfred".
B. **Alfred talks back after every entry and check-in.** 1–3 sentences: reflect one thing in the owner's words (quote-verified, like `reflect.ts`), plus one follow-up question the owner can answer by voice ("go deeper"). The reply is visually separate from the entry and labelled Alfred; it never edits the entry. Budget ≈ 1 llama call ≈ 30–60 neurons.
C. **Direction: "Who I'm becoming".** 1–3 focus areas in the owner's words (e.g. "Someone who shows up to the gym"), each linking habits and goals. Shown on Today and Progress. Set in a short guided onboarding conversation (re-runnable).
D. **Weekly coaching session (Sunday/Monday).** Guided flow: look at the week (numbers + quotes) → "what got in the way?" → pick ≤3 commitments for next week, each optionally with an if-then plan ("When I get home late, I'll still do 10 push-ups"). Commitments show on Today all week and are reviewed next session.
E. **Coach notices.** Code-detected, at most one per day on Today: a habit slipping, a commitment untouched, a pattern (mood vs habit). Phrased as a question, never a scolding; dismissable.
F. **Information architecture.** Bottom tabs: Today · Journal · Coach (chat/ask/weekly) · Progress · More. Tasks fold into Today + a Plan view; Notes/People/Calendar/Timeline/Inbox stay but behind More.
H. **Day schedule (owner's idea, 2026-12-01, added mid-senate).** Owner's words: "have a day schedule that can be freely edited. way easier to use than google calendar. can easily change around. legend and categories. smart mover. tick lists to see if day is moving forward. can be a subsection of the calendar section, I click a day and it can show me the hours and what I have planned for each hour. this one I don't mind doing manually tho, altho it should be smart enough to change the plans based on the nightly reviews, etc."
   So: Calendar → tap a day → an hour-by-hour timeline of blocks. Blocks are freely added, dragged/resized, with categories (colour legend, e.g. Gym, Study, Work, Rest). Each block can be ticked done, and a progress line shows how the day is going. "Smart mover": when a block slips, push the rest of the day later (or move it to a free slot) in one tap. Mostly manual; Alfred suggests changes from the nightly check-in (e.g. "do differently: wake at 6 for gym" → proposes a 6:00 Gym block tomorrow), always as a suggestion the owner accepts. Existing `events` table (`migrations/0002_life.sql:53`) holds dated events (trips, exams, birthdays); a schedule block is a different thing (time range, category, done).
G. Keep: entry authenticity pipeline (D1–D4, D22), no streak cliffs, mic-first capture, desktop two-column.

## Non-goals
Paid AI, external APIs, multi-user, native app, rewriting the owner's entries, therapy/crisis features.

## Open questions
- Does a talking coach violate R9 ("AI-chosen prompts") / R11 (AI weekly review) — and should those be amended given the owner's explicit ask?
- Budget: how many coach replies per day fit in 5,000 neurons alongside transcription and sorting?
- How do we keep the coach from sounding like a generic AI (the owner hates AI-sounding text)?
- What gets cut or hidden so the app feels simpler, not bigger?
- Migration: new tables (focus areas, commitments, coach messages) vs reusing goals/tasks/reflections.
