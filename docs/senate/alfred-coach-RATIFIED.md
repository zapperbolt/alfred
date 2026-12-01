# Alfred as a personal life coach — RATIFIED (2026-12-01)
Brief: `docs/senate/alfred-coach-design.md` · Committees: I Coach Voice & Authenticity · II Behaviour-Change Loop · III Experience & IA · IV Feasibility, Budget & Regression
Verification: claims=44 verified=37 false=3 unverified=4
Supersedes, where they conflict: `alfred-features-RATIFIED.md` R9 (narrowed), R11 (clarified), D12 (re-stated below). Everything else there stands (D1–D4 entry authenticity, D13 no streaks, D15 holds, D17 welcome back, D22 invariants).

## Part 1 — Ratified decisions (binding)

### Alfred answers (Committee I, IV)
**D1. A coach reply after an entry, built from a verified quote.** Shape `{quote, question}`, at most one, rendered by code as `You said "<quote>". <question>`. The model writes no other sentence. Validated with the `validateLearnings` path (`reflect.ts:31-48`, VERIFIED) plus: quote ≥4 words and ≤60% of the owner's words; question ≤20 words, exactly one "?". Committees I converged.
**D2. Silence is a valid reply.** No reply, and no fallback text, when: the entry has <25 of the owner's words; it is quick/intention/task-only (`reflect.ts:89` already excludes quick and intention, VERIFIED); it is an answer to a coach question; it contains distress words; AI is paused for the coach tier; the model fails; the quote or question fails validation; a near-identical question was asked in the last 14 days; 6 replies were already made today.
**D3. No advice, no praise, no therapy-speak.** One shared banned list (~40 phrases, extending `reflect.ts:10`) applied to quote and question, plus solution-shaped openers ("have you considered", "what if you", "could you", "try", "version of", "you should", "make sure"). When the quote is about a miss, the question asks about the circumstance, not the fix.
**D4. Replies live in their own table**, `coach_replies(capture_id UNIQUE, …)`, created only when the capture is new. Never in `journal.body`, `captures.raw_input` or the Inbox payload (D22; `api/captures/+server.ts:10` returns whole capture rows, VERIFIED). The capture row is claimed by an `INSERT OR IGNORE` before the model is called, so retries never double-bill.
**D5. Replies run in their own `waitUntil` with their own catch**, after `processCapture`, never inside its `Promise.all` (`captures.ts:179`: sort has no catch, VERIFIED).
**D6. A new AI use tier `coach` that pauses at 50% of Alfred's cap**, before `extra` (70%), so nightly learnings and Ask keep priority (`usage.ts:8,12,48-51`, VERIFIED).
**D7. "Answer" saves a new capture in the owner's words**, linked by `captures.reply_to`. Alfred's question is never written into any body: `checkinBlocks` only strips the fixed questions (`checkin-questions.ts:12-19`, VERIFIED), so a written-in question would be quoted back as the owner's. Answers never get a reply.
**D8. R9 is narrowed, not repealed:** an AI question is allowed only after the owner has written, only in the D1 shape. Opening questions of every flow stay fixed and hand-written.
**D9. R11 clarified:** the weekly paragraph stays, but the "honest" instruction to "name where they fell short … challenge them" (`reviews.ts:121`, VERIFIED) is removed. Both modes use the steady prompt.

### Today is a coach page (Committee III, II)
**D10. Today, top to bottom, at most 6 visible blocks:** (1) date header with a muted "Becoming: …" line when set; (2) the coach card: ring, one coach line, one primary action by mode (morning "Plan my day", evening "Check in", day: Now/Next from the schedule if any), and the "Alfred noticed n" line (kept per D12/D8); (3) at most one notice; (4) follow-up / weekly session when due; (5) habits; (6) your three, with a muted "Holding: …" line. Everything else goes in one collapsed "More today": to do today, from before, on today, from yesterday. Coming up, Important and On this day leave Today.
**D11. The coach line is code**: template plus the owner's own words — the latest coach question if unanswered, else last night's "do differently" (`checkin.ts:66-74`, VERIFIED), else the morning intention. Never an AI sentence generated on page load.
**D12. One noticing system.** `nudges()` stays the engine (`nudges.ts:17`, VERIFIED); Today shows 1, not 2 (`today.ts:91`, VERIFIED). A dismiss writes a `sent` key for the week. The three guilt lines (`nudges.ts:79,89,105`, VERIFIED) are rewritten as gentle questions; the "haven't written in N days" nudge is removed (clashes with welcome-back at the same 3-day mark, `today.ts:38`, VERIFIED).

### Direction and the weekly loop (Committee II)
**D13. "Who I'm becoming" is `goals.identity`** (nullable, the owner's words), max 3 shown, set inline on a goal. No new table, no onboarding flow; habits and tasks already link by `goal_id` (`0001_init.sql:64,86`, VERIFIED). Shown on Today's header and at the top of Progress.
**D14. Weekly commitments are held tasks** made from the week-in-words card: "Up to 3 for this week", each with an optional `if_then` (own column, not `details`). They get `due_date = NULL` and `week_of = <Monday>` so a lapse never turns them overdue (`lapseFollowUps` keeps `due_date`, `reflect.ts:118-123`; Today lists `due_date <= today`, `tasks.ts:42`; both VERIFIED). They are asked once, on the Sunday of their week, then lapse silently (D15). If 3 holds are already open, the step shows them with Keep / Let go first (`MAX_OPEN_HOLDS`, `file.ts:15`, VERIFIED).
**D15. The weekly session is available Sunday 18:00 through Tuesday**, code-only, never mentioning a missed week.

### The day schedule (owner's idea H; Committees II, III, IV)
**D16. A `blocks` table**: `date`, `start_min`, `end_min` (CHECK end > start), `title`, `category`, `done_at`, optional `habit_id` / `task_id`, `source` owner|suggested. Separate from `events` (its `kind` CHECK has no room and it has no end or done, `0002_life.sql:53-65`, VERIFIED). Blocks are never read by reminders, nudges or the timeline.
**D17. Calendar → tap a day → Hours.** An hour grid with a now line; timed events shown read-only; a legend of 6 fixed categories with colours. Tap an empty hour to add (title, category, start, length); tap a block to edit (start/end ±15 min steppers, delete); tick to mark done.
**D18. One tick source.** A block linked to a habit or task ticks that record (the existing writes, which momentum already counts, `momentum.ts:17-29`, VERIFIED); an unlinked block keeps its own `done_at`.
**D19. Smart mover = pure code.** "Push the rest" shifts every not-done owner block that starts at or after the chosen one by 15/30/60 minutes, in one `batch`, clamped to the end of the day, never touching events or `tasks.due_date` (moving a due date bumps `postponed` and triggers a nudge, `tasks.ts:152`, VERIFIED). Undo restores the old times.
**D20. Suggestions are the owner's words, accepted by a tap.** Tomorrow's hours show last night's "do differently" quote with "Add a block from this" until noon; the owner sets the time. Nothing is placed automatically. No AI planner.
**D21. Progress on a day counts up only:** "3 done", filled segments, no percentage, no "behind", nothing carried to tomorrow, empty days show nothing.
**D22. Today's day-mode action is Now/Next** from today's blocks, linking to `/calendar?day=`. The mic hides on the hours view.

### Build (Committee IV)
**D23. One additive migration `0003`**: new tables `blocks`, `coach_replies`; nullable columns `goals.identity`, `tasks.if_then`, `tasks.week_of`, `captures.reply_to`. No settings columns (the settings read is a fixed list, `db.ts:30-32`, VERIFIED). Applied to remote D1 **before** the deploy. `blocks` and `coach_replies` added to the backup list (`backup.ts:5`, VERIFIED).
**D24. Navigation stays five tabs** (Today, Tasks, Journal, Progress, More); the desktop sidebar is generated from one list and keeps Calendar and Settings. A nav test is added. No Coach tab yet.
**D25. Order:** migration → nudges (D12) → coach replies (D1–D9) → Today (D10–D11) → weekly loop (D13–D15) → schedule (D16–D22) → nav (D24). Full test suite after each step.

## Part 2 — Rejected (binding)
R1. Free AI prose from the coach, an "Alfred voice" persona, or an AI sentence generated on every Today load. (I, IV)
R2. A fallback question bank when the reply fails. It reads canned and brings back AI-chosen prompts by another door. (I)
R3. Writing Alfred's question into the entry or the answer's body. (I)
R4. Running the reply inside `processCapture`'s `Promise.all`, or storing it on `captures`/`journal`. (IV)
R5. A Coach tab now. It would be Ask plus a once-a-week session; revisit when it has daily content. (III)
R6. New `focus_areas` or `commitments` tables; onboarding conversations. (II)
R7. Weekly commitments with a due date; mid-week reminders about them; commitments outside the cap of 3. (II)
R8. Storing blocks in `events` or as tasks with times. (II, III, IV)
R9. Drag and resize in v1 (no pointer infrastructure exists beyond the mic, `MicButton.svelte:14`; touch targets on 15-min blocks are too small). Revisit after a device test. (III, IV)
R10. Auto-placed or AI-planned blocks; blocks rolling into tomorrow; a "% of day" or "behind" line. (II, III)
R11. A second noticing system next to `nudges`. (II)

## Part 3 — Unresolved / UNVERIFIED
U1. Real per-reply neuron cost and Trail's share of the pool. Log reply cost for a week.
U2. Free-plan wall-time for the `*/15` scheduled Worker.
U3. Whether long-press drag works in the installed iOS app (device test before R9 is reopened).
U4. Whether llama or gemma gives better coach questions (golden set later).

## False-claims log
F1. "The morning `obstacle` is never read back" — II contrarian. Actual: Today shows "Watch out for: …" (`src/routes/+page.svelte:251`).
F2. "The reply can be a third branch in `processCapture`'s `Promise.all`" — IV optimist (conceded). Actual: `sort` has no catch (`captures.ts:179`), so a failed reply would fail the capture.
F3. "A heavy day is ≈1,830 neurons" — IV optimist. Omitted Whisper for longer captures; six 3-minute recordings add ≈840 (`ai.ts:22`).

## Delta pass (2026-12-01): the code against the decisions
Committees: I Coach Voice & Authenticity, IV Feasibility, Schedule & Regression (1 contrarian + 1 optimist each). The two members of each committee converged on their shared findings, so the orchestrator ran every falsifying test instead of a rebuttal round.
findings=16 discarded=0 duplicates merged=3 confirmed=12 false=0 amended=1

Each confirmed finding has a test that failed before the fix and passes after it (`coach.test.ts` "delta pass findings", `records/blocks.test.ts` I/J/K, `commit.test.ts` "delta pass findings").

| # | Finding | Severity | Fix |
|---|---|---|---|
| A | Distress words missed "end my life", "don't want to be here", "no reason to live" | High | Wider list; silent before any AI |
| I | A block linked to a repeating task skipped `updateTask`, so the repeat chain broke | High | Ticks go through `updateTask` |
| B | A long list of tasks (over 25 words) still got a reflective reply | Med | Silent when every sorted item is a task |
| C | Fix-shaped questions ("what will you do differently next time?") passed | Med | Fix-shaped phrases rejected anywhere in the question |
| J | Day view said "Running behind?" (R10, D21) | Med | "Need more time? Move … later." |
| D | Banned phrases matched inside words ("try" in "country", "entry") | Low | Whole-word matching |
| F | Two replies written at once could pass the daily cap | Low | Pending replies count toward the cap |
| G | The "honest" weekly prompt was still a separate voice (D9) | Low | One steady prompt for both modes |
| H | Today showed Alfred's question before your words (D1 order) | Low | "You said …" first |
| K | Today showed "N of M done" for blocks (D21) | Low | "N done" |
| L | A weekly commitment could be asked about after its Sunday (D14) | Low | Asked only on its Sunday; lapses quietly after its week |
| F3 | "Still on" kept a weekly commitment held for ever, using a slot | Low | Ends with its week |
| M | The weekly session vanished at real midnight, while Today's evening runs to 04:00 | Low | Before 04:00 counts as the evening before |

**Amendment to D11** (finding E, I contrarian): D11's fallback order was transcribed wrongly from Committee II's converged decision (D-d: intention, then last night's "do differently"). The code and its existing test (`today.test.ts`) follow Committee II; D11 now reads: coach question → today's intention → last night's "do differently".
