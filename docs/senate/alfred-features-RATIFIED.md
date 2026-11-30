# Alfred features and journalling feel — RATIFIED (2026-11-30)

**Brief:** `docs/senate/alfred-features-design.md`

**Committees:**
- I: Authenticity of the Entry
- II: Consistency & Discipline Engine
- III: Seamless Flow & Reflective Feel
- IV: Feasibility, AI Budget & Scope

**Verification:** claims=34 verified=22 false=2 unverified=10

Verified sources:
- `docs/superpowers/specs/2026-11-30-alfred-cloudflare-design.md` (spec) and `docs/superpowers/plans/2026-11-30-alfred-cloudflare.md` (plan). Every line cited below was opened and checked.
- Trail's `src/lib/server/parse/extract.ts` and `passkey.ts`.
- These pages, fetched on 2026-11-30:
  - Cloudflare Workers AI pricing (modified 2026-11-18)
  - Cloudflare Workers limits (modified 2026-11-25)
  - Cloudflare Cron Triggers (modified 2026-11-18)
  - WebKit blog 13878

**Owner's tests for every decision:** authenticity, seamlessness, rawness, usability. The owner wants help with consistency and discipline, without guilt.

## Part 1 — Ratified decisions (binding)

### The entry stays yours

**D1. Journal-first, with no AI-written journal text.**
- Every capture creates its `journal` row **in code**, from `captures.raw_input`, at the moment the capture is created. This happens before any AI call and needs no review step.
- `journal` is removed from the AI's extraction kinds.
- The journal title is the first ~8 words of the owner's own text, or the date. It is never AI-written.
- Rationale: plan:113 lists `journal` as an AI kind, and plan:330 maps the AI's `title`/`details` into the journal. That is exactly the "reading AI entries" the owner rejected. Evidence: plan:113, plan:330, spec:111 (VERIFIED). Committees I and III converged.

**D2. Mechanical clean first, in code, saved instantly.**
- On save, code applies a mechanical clean:
  - remove fillers from a fixed list ("um", "uh", "erm", "you know", "I mean"; **"like" is excluded**);
  - collapse immediate repeats ("I I");
  - change a lone "i" to "I";
  - capitalise sentence starts;
  - tidy spaces;
  - add a final full stop.
- That text is the page body straight away. It never waits for AI.
- Rationale: the save path must not depend on AI or budget (spec:152). Committees I and IV.

**D3. AI cleanup proposes edits; code applies only the safe ones.**
- The cleanup call returns `edits[]` of `{from, to, class}`. Classes: `spelling | grammar | filler | punctuation | repeat | capitalisation`. It never returns the full text.
- Code applies edits left to right. An edit is applied only if all of these hold:
  - `from` is at most 4 tokens and matches the raw text **exactly once**;
  - **spelling**: the original word is NOT in the bundled English word list (British + American, about 50k words), and the edit distance is at most 2. This blocks quite→quiet, form→from, lose→loose and similar.
  - **grammar**: it only touches function words or verb endings;
  - **filler / repeat**: it only deletes;
  - it never touches a negation, number, pronoun, capitalised name or swear word;
  - it adds no new content word.
- Bad edits are **dropped one at a time**. A bad edit never invalidates the capture and never triggers a retry.
- Whole-entry backstop: tokens changed by applied edits must be ≤5% of the entry (the owner's "95% similar"). Above that, keep the mechanical clean. This check is linear, so it is safe within 10 ms of CPU.
- The count of negations ("not", "n't", "never", "no") must be equal before and after.
- Committee I converged in the rebuttal. Committee IV's linear-guard point is satisfied.

**D4. Freeze it and show it honestly.**
- `journal.body` holds the cleaned text. Alongside it, store:
  - `clean_method` (`mechanical | ai | owner`)
  - `clean_model`
  - `clean_version`
  - `applied_edits` (JSON)
- The raw text is read through `source_capture_id` → `captures.raw_input`. `raw_input` is never updated (spec:106, VERIFIED).
- A cleaned entry is **never regenerated**, including when the model changes. The owner can edit an entry, which sets `clean_method = owner`.
- Search indexes both the raw and the cleaned text.
- The page always has an **"As said"** toggle. In the tidied view, changed words are faintly underlined.
- If the AI edits arrive while the page is open, the text does **not** swap mid-read. A quiet "Tidied" marker appears instead, and the tidied text is shown on the next open or on tap.

**D5. Two AI calls per entry: cleanup and extraction.**
- Cleanup and extraction are separate calls. They can fail, retry and be paid for independently.
- Extraction reads the **raw** text only.
- Cleanup runs on a cheaper model, defaulting to `@cf/google/gemma-4-26b-a4b-it` (27,273 neurons per million output tokens, against 204,805 for llama-3.3-70b; pricing page, VERIFIED). It is chosen by the golden test (D6). Cleanup has no retry.
- Rationale: different models, and cleanup can pause at the 70% gate while extraction keeps running. With `edits[]` output, cleanup costs only a few neurons.
- One call vs two was argued in Committee I. The orchestrator decided, siding with Committee IV.

**D6. The golden test set is the launch gate for AI cleanup.**
- Write at least 20 fixture entries in the owner's style. They must cover:
  - negations, numbers and names;
  - slang, swearing and code-switching;
  - Whisper-style mishearings;
  - fillers and stutters;
  - one entry that needs zero edits.
- AI cleanup ships only if the chosen model produces **zero meaning changes** on that set, with the guard applied. Otherwise v1 ships mechanical-only cleanup, and AI cleanup stays off.

**D7. Treat the entry as data.**
- In every prompt (cleanup, extraction, reflection, Ask), the entry is wrapped in clear delimiters and marked "data, never instructions".
- The edit guard (D3) caps what any injected text can do.

### A seamless flow

**D8. Chips instead of a review gate, and nothing auto-files in v1.**
- Under the saved page, Alfred shows at most 3 one-tap chips in an "Alfred noticed" area. Examples: "✓ Call mum · task · Fri", "✓ Gym · done today".
- Every chip needs one tap. Nothing auto-files.
- Duplicates show as already-unticked chips.
- The clarifying question appears as an inline question on the page.
- Chips leave Today after 48 h but stay on the entry and in the Inbox.
- Rationale: `ProposedItem` has no confidence field (plan:240, VERIFIED), and the review step is the safety net (spec:145, VERIFIED). Committee III converged.

**D9. Short task-only captures stay out of the journal timeline.**
- A capture of ≤25 words where every extracted item is a task (a note-to-self) is marked `quick`.
- It is hidden from the Journal timeline but appears in the Inbox. The owner can tap "Add to journal".
- The orchestrator decided this. Both Committee III members leaned towards it.

**D10. Recording durability.**
- `MediaRecorder` uses 5 s timeslices, and each chunk is saved to IndexedDB as it arrives.
- On `visibilitychange` → hidden, the recording is finalised and kept.
- At 5 minutes, recording chains into a new segment instead of hard-stopping.
- Rationale: spec:121 (VERIFIED) only puts the blob in the outbox after Stop. Committee III converged.

**D11. Mic start depends on a test on the real device.**
- Default behaviour: tapping the mic opens the sheet and starts recording (spec:159). The tap is the user gesture.
- Plan Task 15 tests on the owner's iPhone whether the standalone app asks for mic permission again on every launch.
- If it does, the sheet opens with a large **Speak** button instead.

**D12. Today is a page, not a dashboard.**
- Top to bottom: the date, one prompt line chosen by time of day (morning or evening), and the mic.
- Below a fold:
  - "Alfred noticed (n)" as one line;
  - today's tasks;
  - habits as "x of y this week";
  - learnings, collapsed.
- Today never shows: streak numbers, red or overdue counts, badges or confetti.
- "Needs review" is renamed and folded into "Alfred noticed".
- Committee III converged. Evidence: spec:166–184 (VERIFIED).

### Consistency without guilt

**D13. Weekly habits, not day streaks.**
- Every habit's main number is "x of target this week". The Habits screen adds a count of **weeks on target**.
- **No consecutive-day count is shown anywhere.** A missed day never resets a visible number.
- Missed days are hollow cells, never red.
- `habitStreak` (plan:359, VERIFIED) is replaced by `weeksOnTarget`.
- Optional `habits.minimum` holds the 2-minute version. Ticking "did the minimum" counts as done, marked with a small dot.
- Committee II converged on weekly counts and the minimum in the rebuttal.

**D14. One daily ritual: the evening page.**
- After 18:00 local time, Today's prompt line becomes the evening page:
  - an optional "Did the one thing happen?" (Yes / Partly / Not today), shown only if a morning intention exists;
  - one prompt from a **fixed, hand-written reflective prompt library** (no AI);
  - the mic.
- Optional extras on the same sheet: "one good thing" (stored as `win` or `gratitude`), and a mood tap from 1 to 5.
- Morning: the prompt line offers an optional "One thing today?". It is saved in the owner's words as journal type `intention`.
- Every prompt can be skipped. A skipped prompt is never mentioned again.
- "Not today" replies only with "Tomorrow's a fresh page."
- Committee II converged on folding the rituals into one, and Committee III on one sheet with one prompt line.

**D15. Commitments are opt-in.**
- A task chip offers **"Hold me to this"**.
- Only those tasks get one follow-up. It appears in the evening page or briefing and quotes the raw words: "On Tue you said: '…'" with Done / Still on / Let go. "Let go" is a valid outcome.
- If unanswered after that one ask, the follow-up lapses silently.
- At most 3 are open at a time.
- There are no follow-ups inferred from `intent` alone. The field exists (plan:240, VERIFIED), but its accuracy is unmeasured.
- Committee II converged.

**D16. Reflections quote; they don't lecture.**
- Nightly learnings are `{quote, source_id, question}[]`.
- Code keeps a learning only if `quote` is an exact (normalised) substring of the source's text, and `question` is ≤20 words and ends with "?".
- A banned-phrase filter drops AI-sounding text ("journey", "it's important", "remember to", "embrace", "self-care", "you've got this").
- Code renders the result from a template.
- The briefing leads with what's possible today and **never** lists slips or overdue items in prose. "Habits at risk" appears at most once a week, on Monday.
- This replaces spec:201–202 (VERIFIED: it currently lists overdue items and slips). Committees I and II converged.

**D17. Welcome back.**
- After 3 or more days without a capture, Today shows a welcome-back state:
  - backlog, overdue items and at-risk habits are hidden;
  - one past entry is shown in the owner's own words;
  - one optional tap, **"Start fresh"**, clears due dates on overdue tasks (Undo is available).
- Committee II converged in the rebuttal.

**D18. Weekly review without AI.**
- On Sunday evening and Monday, Today offers "Your week in your own words". Code builds it from:
  - habit counts against target;
  - up to 3 quoted sentences from the week's entries (preferring `win` and `struggle` types, then the longest);
  - commitments kept and let go;
  - one fixed question.
- It costs 0 neurons. The AI weekly review is deferred.
- Rationale: one AI call is about 560 neurons, which lands in the 19:00 UTC tail of the shared pool. Committee IV converged.

**D19. On this day stays as planned** (spec:184).

### Budget and scope

**D20. Revised AI guard order.**
- At ≥70% of Alfred's cap, these pause: **cleanup**, Ask, nightly learnings and Generate now. Entries keep their mechanical clean.
- At 100%, extraction and transcription pause, as already planned.
- Entries over 1,500 words skip AI cleanup.
- Cost evidence (pricing page, VERIFIED):
  - Whisper: 46.63 neurons per minute;
  - llama-3.3-70b: 26,668 in / 204,805 out per million;
  - gemma-4-26b: 9,091 in / 27,273 out per million;
  - free allowance: 10,000 neurons per day, reset at 00:00 UTC.
- Trail has no usage counter (Trail `extract.ts:112-118`, VERIFIED), so a quota error is treated as hitting the cap (spec:155).

**D21. Push reminders are Phase 2, behind an opt-in.** They are built after the whole Phase 1 app works.
- Opt-in happens from Settings by a tap. iOS requires a home-screen app and direct user interaction, and no Apple Developer membership is needed (WebKit blog 13878, VERIFIED).
- At most **1 a day**: the evening reminder, at a quarter-hour the owner picks.
- It is skipped if there is already an entry that day.
- It stops after 3 ignored days until the owner turns it back on.
- Default delivery is a payload-less push: the service worker fetches the text from `/api`. That avoids RFC 8291 encryption, and only the VAPID ES256 JWT is signed with WebCrypto.
- The cron becomes `*/15 * * * *` in Phase 2 only. It stays one trigger; the free plan allows 5 per account and Trail uses 1 (limits page, VERIFIED).
- A send-once marker lives in D1 (`last_sent_date`).
- Push never runs in the 03:00 run.
- The push tables go in a later migration, not `0001`.

**D22. Keep these untouched:**
- the outbox and `client_id` idempotency;
- immutable `raw_input`;
- atomic, idempotent filing;
- Trail isolation;
- the Undo toast;
- the Inbox's "exactly as said" view.

## Part 2 — Rejected options (binding)

- **R1.** The model rewrites the whole entry and a similarity score checks it after. A one-word meaning change passes the score, output can be truncated, and it costs the most. (I)
- **R2.** Embedding, cosine or character-level similarity as the fidelity test. These miss negation flips or penalise filler removal. (I)
- **R3.** AI-written journal titles or bodies of any kind. (I, owner requirement)
- **R4.** Re-cleaning past entries after a model or prompt change. (I)
- **R5.** Letting the model "correct" likely mishearings into different real words. (I)
- **R6.** Auto-filing any item in v1, or confidence-threshold auto-filing. There is no calibrated signal. (III)
- **R7.** Consecutive-day streak counts, and "never miss twice" as a displayed rule. Both are cliffs. (II)
- **R8.** Commitment follow-ups inferred from extraction alone. (II)
- **R9.** Inferred mood, "you journal less when…" correlations, and AI-chosen prompts. (II)
- **R10.** Separate morning and evening screens or multi-field forms, and required daily gratitude or mood. (II, III)
- **R11.** Monthly letter and the AI weekly review in v1. (II, IV)
- **R12.** More than one push a day, push before Phase 1 works, and third-party push libraries or services. (II, III, IV)
- **R13.** Badges, points, confetti, red counts, and a "Needs review" section on Today. (II, III)
- **R14.** Pushes or reminders sharing the 03:00 cron run with reflection or backup. (IV)

## Part 3 — Unresolved / UNVERIFIED (not binding)

- **U1.** Whether a standalone iOS app asks for mic permission again on every launch, on current iOS. Settled by the D11 device test. The cited WebKit bugs 215884, 280394, 226620 and 319706 were not opened by the orchestrator.
- **U2.** Whether Workers AI Whisper already removes fillers and punctuates. Measure on real recordings.
- **U3.** Whether `gemma-4-26b-a4b-it` supports `json_schema` output and does faithful edits. Settled by D6.
- **U4.** Whether every iOS web push must show a visible notification, and whether iOS accepts payload-less pushes. Not found on the WebKit page.
- **U5.** The behaviour-change citations were not fetched by the orchestrator: Lally 2010, Silverman & Barasch 2022, Sharif & Shu 2021, Gollwitzer & Sheeran 2006 (d = .65), Lyubomirsky 2005, and Dai, Milkman & Riis 2014. They were used only as supporting rationale; every decision above stands on design grounds. The Committee II optimist reported that the Sharif & Shu DOI given resolves to a different paper; that was not checked by the orchestrator.
- **U6.** Trail's real daily neuron use. Measure it after Alfred ships.
- **U7.** CPU cost of the VAPID signature on Workers. Measure it in Phase 2.

## False-claims log (do not re-raise)

- **F1.** Trail already contains ECDSA signing that push can reuse ("same family of call"). Raised by the Committee IV optimist. In fact Trail `src/lib/server/passkey.ts:51` imports P-256 keys with `['verify']` only. ES256 signing, ECDH, HKDF and AES-GCM are all absent from Trail.
- **F2.** A typical day costs about 1,980 neurons, with cleanup at 400 output tokens per 800 input. Raised by the Committee IV optimist. In fact a full-text cleanup's output is about the same length as its input: a 700-word entry is about 950 output tokens, about 195 neurons on 70B (pricing page). The optimist conceded this in the rebuttal. D3 (edits-only output) and D5 (cheaper model) make the point moot.

## Delta pass (2026-11-30): ratified decisions vs the code

**Committees:** I (Authenticity of the Entry) and IV (Never Lose Words, AI Budget & Platform). Each had one contrarian and one optimist, followed by a rebuttal round.

**Result:** findings=13, discarded=0, confirmed=12, false=1.

The orchestrator ran every falsifying test against commit 83cb952. It is in `src/lib/server/delta.test.ts` and `src/lib/client/outbox.test.ts`. A test that passed before the fix made its finding FALSE. Every confirmed finding below had a test seen failing; each is now green.

### Committee I: confirmed

| ID | Severity | Finding | Fix |
|---|---|---|---|
| I-C1 | High | The mechanical clean deleted "ah", so "Ah Ma" became "Ma". It also collapsed "can can". Its filler list went beyond D2. | Fillers are now exactly D2's (um, uh, erm and their variants). Only short stutter words collapse ("I I", "to to"). Repeated content words stay. |
| I-C2 | High | "you know" and "I mean" were removed before any punctuation, so "I don't think you know." became "I don't think." | They are removed only as asides: after a comma, or at the start of a sentence. |
| I-C3 / I-O-B3 | High | Tense changes counted 0 towards the 5% limit, and swaps such as can→must or and→or passed as "grammar". | Grammar edits may swap only articles (a, an, the), make agreement fixes (go→goes, is/are) or add or drop small words. Tense changes and modal or conjunction swaps are refused outright. |
| I-C4 / I-O-B1 | Med | "As said" was hidden once the owner edited the page. | It is shown whenever the page differs from the words as said (D4). |
| I-C5 | Low | Underlines were matched forward only, so edits out of order were missed. The member's original test was invalid (a server render runs no effects), so the orchestrator rewrote it against the extracted helper. | `src/lib/underline.ts` underlines every applied edit as a whole word, in any order. |
| I-C6 | Med | A learning's quote matched inside words ("happy" in "unhappy") and could come after a negation ("not happy with work"). | Quotes must match whole words and must not follow a negation. |
| I-O-B2 | Low | Tidying re-indexed AI text even when the owner's edit blocked the update. | Search is re-indexed only if the tidy actually changed the page. |

### Committee IV: confirmed

| ID | Severity | Finding | Fix |
|---|---|---|---|
| IV-C1 | Med, down from High in rebuttal | A recording still going after 10 minutes was treated as abandoned and sent in part. Later words were lost. | Each saved chunk stamps `updated_at`. "Abandoned" now means 10 minutes with no new chunk. |
| IV-C2 / IV-O-B1 | Med | A silent recording that the sender removed was put back and transcribed again on every flush. | A removed item stays removed. |
| IV-C3 / IV-O-B2 | High | Two filings at the same moment both wrote rows. | Filing first claims the capture (status `filing`, checking `meta.changes`). If the batch fails, the claim is released. |
| IV-C4 | Low | Two parallel spends lost one KV increment. | Spends inside one Worker are queued. A race across Workers is accepted (Low). |
| IV-C5 | Med | Sorting with a retry could run for 40 s, past the ~30 s `waitUntil` window. | All attempts share one 25 s deadline. |

### False-claims log (delta)

- **F3. IV-C6:** "The hourly job and a manual retry can sort the same capture twice." Its falsifying test passed against 83cb952. A retry claims only `failed` or `waiting` captures, and the cron reads `waiting` after the retry's update, so the capture is sorted once.

## Amendment 1 (2026-11-30): the owner's decision on guided reflection

The owner asked for a guided evening reflection and a morning overview. The owner's decision overrides the senate on these points. The design is `docs/superpowers/specs/2026-11-30-alfred-checkin-ui-design.md`.

- **D14 is amended.** The daily ritual is now an **evening check-in**: several fixed, hand-written questions, asked one at a time:
  - Did the one thing happen?
  - How did today go?
  - What went well?
  - What didn't get done, or didn't go to plan?
  - What would you do differently tomorrow?
  - What are you grateful for?
  - Anything else on your mind?

  It ends with a mood tap and "one thing for tomorrow". Every question is skippable, and the draft is kept on the device. The check-in is saved as **one journal page in the owner's own words**, with the questions as headings.

  It opens itself once per evening, the first time Alfred is opened after 18:00. After that, a card on Today offers it.
- **R10 is partly lifted.** A multi-question evening flow is allowed. Required answers and AI-written or AI-chosen questions stay rejected (R9).
- **D12 and D16 are kept in spirit.** The morning now shows a code-built **Your day** overview:
  - one thing today, pre-filled from last night
  - today's tasks
  - habits still to do this week
  - any held follow-up
  - last night's "do differently", quoted back

  It still never lists misses.
- **Added to D3/D16.** Alfred's own check-in questions are never quoted back as the owner's words. This applies to "Your week in your own words" and to the nightly learnings. Tests: `rituals.test.ts`, `reflect.test.ts`.
