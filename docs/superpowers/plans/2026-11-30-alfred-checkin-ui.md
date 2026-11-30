# Evening check-in, morning overview and UI pass — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use `- [ ]`.

**Goal:** Add a guided evening check-in (one question per screen) and a morning "Your day" overview, and give every screen an even, consistent layout.

**Architecture:**
- New server module `checkin.ts`, which reuses `createCapture`, `saveIntention` and `answerOneThing`.
- New `overview` fields in `loadToday`.
- A small set of UI primitives in `src/lib/components/ui/`, used by every page.
- The global 44 px `min-height` rule is replaced by component hit areas.

**Spec:** `docs/superpowers/specs/2026-11-30-alfred-checkin-ui-design.md`. It amends `docs/senate/alfred-features-RATIFIED.md` (D14, R10).

## Global Constraints
- The questions are hand-written and fixed. No AI writes or picks them.
- Every check-in answer is optional, and the draft is kept on the device until the check-in is saved.
- One check-in a day. It opens itself after 18:00 local time, at most once a day, and is never shown again after being dismissed.
- The morning overview never lists misses and never uses red.
- Copy is in British English. Hit areas are at least 44 px. Light and dark mode both work.
- Existing tests stay green.

## Review Focus
1. **A check-in saved twice** (double tap, or a resend from the device) creates one page. This uses the idempotent capture `client_id` (`checkin-<date>`).
2. **A check-in started at 23:50 and saved at 00:10** belongs to the evening it was started. The draft carries its date.
3. **All questions skipped** with only a mood tapped: there is no empty page. Mood is kept only if a page exists, and the save button reads "Done".
4. **"One thing for tomorrow"** becomes the next day's intention, not today's.
5. **A long voice answer** for one question uses the existing recorder and outbox, and is transcribed into that answer's box.

---

### Task 1: The check-in on the server
**Files:** `src/lib/checkin-questions.ts`, `src/lib/server/checkin.ts`, `src/routes/api/checkin/+server.ts`. Test: `src/lib/server/checkin.test.ts`.

**Produces:**
- `CHECKIN_QUESTIONS: { id: string; text: string; optional?: boolean }[]`, with ids `day`, `well`, `missed`, `differently`, `grateful` and `else`.
- `composeCheckin(answers: Record<string,string>): string`. Each answered question becomes `Question\nanswer`, joined by blank lines, in question order. Blank answers are left out.
- `checkinStatus(db, tz, now): Promise<'not_yet' | 'due' | 'done'>`. It returns `due` from 18:00 to 03:59 local time when no check-in page exists for that evening. The evening is the "date" of `loadToday`.
- `saveCheckin(db, input: { date: string; answers: Record<string,string>; mood?: number; tomorrow?: string; oneThing?: OneThing }, tz, now): Promise<{ captureId: string | null; created: boolean }>`. Behaviour:
  - It runs `createCapture` with `client_id` `checkin-<date>`, sets the page's `date` to the check-in date, and adds the tag `checkin`.
  - It sets mood when a page exists.
  - `tomorrow` becomes a type `intention` row dated date+1.
  - `oneThing` calls `answerOneThing(date)`.
  - If there are no answers, it creates no capture (mood is dropped) but still saves `tomorrow` and `oneThing`.
- `lastNightDifferently(db, today): Promise<{ text: string; journal_id: string } | null>`. This is the `differently` answer from yesterday's check-in page, parsed from its raw text.
- The API: `GET /api/checkin` returns `{ status, date, hasIntention }`. `POST` takes the `saveCheckin` input and starts `processCapture` in `waitUntil` when a capture is created.

- [ ] **Step 1: write failing tests.**
  - `composeCheckin` keeps the question order and leaves out blank answers.
  - `checkinStatus`:
    - 17:59 → `not_yet`
    - 18:00 → `due`
    - 01:00 the next day → `due`, for the evening before
    - after a save → `done`
  - A double save produces one capture and one page.
  - A check-in started 23:50 and saved 00:10 with `date` set to the evening is dated that evening.
  - All questions skipped with mood set: no capture is created, and `tomorrow` is still saved for date+1.
  - `tomorrow` produces an intention on date+1.
  - `lastNightDifferently` returns the answer text.
- [ ] **Step 2: run them and see them fail.**
- [ ] **Step 3: implement.**
- [ ] **Step 4: verify.** Run `npx vitest run`; everything should pass.
- [ ] **Step 5: commit.**

### Task 2: The morning overview
**Files:** `src/lib/server/today.ts`. Test: `src/lib/server/today.test.ts`.

**Produces:**
- `loadToday` returns `overview: { habitsToGo: { id; name; left: number }[]; fromLastNight: { text; journal_id } | null } | null`. It is non-null only in `morning` mode.
- `loadToday` also returns `checkin: 'not_yet' | 'due' | 'done'`.
- `habitsToGo` lists active habits where the target minus the days done this week is above 0. The value is that difference, capped at the days left in the week.

- [ ] **Step 1: write failing tests.**
  - At 08:00 the overview exists, a gym habit (target 3, done 1) shows `left: 2`, and `fromLastNight` quotes yesterday's `differently` answer.
  - At 13:00 the overview is null.
  - At 19:00 with no check-in, `checkin` is `due`.
- [ ] **Steps 2–5:** run and see them fail, implement, verify, commit.

### Task 3: UI primitives and the global CSS fix
**Files:**
- `src/app.css`: remove the global `min-height`, add a spacing scale and utility classes.
- `src/lib/components/ui/`:
  - `Check.svelte`, `Box.svelte`, `Chip.svelte`, `Segmented.svelte`, `IconButton.svelte`
  - `Section.svelte`, `PageHeader.svelte`, `EmptyState.svelte`
  - `DatePicker.svelte`, `MonthNav.svelte`, `Icon.svelte`
- `src/lib/dates.ts`

Test: `src/lib/dates.test.ts`.

**Produces:**
- `quickDates(today): { today; tomorrow; weekend }`. Weekend is the coming Saturday, or today if today is a Saturday or Sunday.
- `shiftMonth(month: 'YYYY-MM', n): string`.
- `monthLabel(month): string`, for example "November 2026".

- [ ] **Step 1: write failing tests** for `quickDates` (Mon 2026-11-30 → tomorrow 12-01, weekend 12-05; on a Sunday, weekend is that same day), `shiftMonth` (2026-12 +1 → 2027-01) and `monthLabel`.
- [ ] **Steps 2–5:** run and see them fail, implement the helpers and components, verify, commit.

### Task 4: The check-in screen and the auto-open
**Files:**
- `src/lib/components/CheckinFlow.svelte`: a full-screen flow with progress dots, the question, a textarea, a mic button, and Back / Skip / Next. It ends with mood and "one thing for tomorrow", then a review of the page and Save.
- `src/lib/client/checkin-draft.ts`: draft in `localStorage` under the key `checkin:<date>`, inside try/catch.
- `src/lib/client/checkin.svelte.ts`: open state.
- Changes to `src/routes/+layout.svelte` (auto-open logic) and `src/routes/+page.svelte` (Today card).

Test: `src/lib/client/checkin-draft.test.ts` (jsdom).

**Produces:**
- `loadDraft(date)`, `saveDraft(date, draft)`, `clearDraft(date)`.
- `shouldAutoOpen(status, date, storage): boolean`. It returns true only if the status is `due` and `checkin-auto:<date>` has not been set; calling it sets that key.

- [ ] **Step 1: write failing tests.**
  - The draft round-trips.
  - `shouldAutoOpen` is true once per date, false when the status is `done` or `not_yet`, and doesn't throw when storage throws.
- [ ] **Steps 2–5:** run and see them fail, implement, then verify with `npm run check` and the tests, and commit.

### Task 5: Restyle every page
**Files:** every page under `src/routes/` plus `CaptureSheet`, `NoticedChips`, `EntryPage`, `EveningSheet` (replaced by the check-in card), `WeekInWords`, `WelcomeBack`, `PromptLine` and the navigation in `+layout.svelte`.

- [ ] **Step 1: rebuild the pages with the Task 3 primitives.**
  - Today is a sequence of sections: the morning "Your day", or the evening check-in card, then tasks, habits, important notes and "On this day".
  - Tasks use `Segmented` and `DatePicker`.
  - Journal uses `Segmented`, filter chips and `MonthNav`.
  - Notes use `Segmented`.
  - Habits get even day circles.
  - Goals use `Box` for steps.
- [ ] **Step 2: verify.** Run `npm run check` (0 errors) and `npx vitest run` (all pass).
- [ ] **Step 3: check visually in the browser** at mobile (375 px) and desktop size, in light and dark mode: every circle is round, nothing overlaps the mic button, and filters fit on one line.
- [ ] **Step 4: commit.**

### Task 6: Senate amendment, README and deploy
- [ ] **Step 1: amend the ratified doc** with the D14/R10 amendment, and update the README feature sections.
- [ ] **Step 2: deploy.** Run `npm run build && npx wrangler deploy`, then check the live site answers.
- [ ] **Step 3: commit and push to main.**
