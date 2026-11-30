# Senate brief: Alfred's features and the journalling feel

Date: 2026-11-30. Repo root: `C:\Users\Intern\Desktop\claude\alfred` (branch `cloudflare-rebuild`).

## Goal

Decide **which features Alfred should have, and how each one behaves**, before any code is written. Alfred is a single-user web app (an iPhone home-screen app plus Mac Safari) at `alfred.trail.gripe`. It runs on Cloudflare Workers, D1 and Workers AI.

The owner's own words for this senate:

> "think of the best features to implement and keep the procedure as simple and seamless as possible without removing the authenticity of the entries, the rawness and the general feel of journalling as a whole shouldn't be too changed. it still has to feel reflective and spiritual if u know what i mean. keep the diary entries as it is, only extract information u need, fix grammar, spelling, phrasing issues but keep the rawness of the entry or else im js reading ai entries. keep it 95% similar to the entry. the other features think about what i said about authenticity, seamlessness, rawness and usability when deciding what and how to do them. have as much useful features as possible that i would use and would benefit greatly from as someone who is lacking consistency and discipline in life"

The four tests for every feature are **authenticity, seamlessness, rawness and usability**. The owner is someone who **lacks consistency and discipline** and wants features that actually help with that.

## Verified ground truth

- The approved design is `docs/superpowers/specs/2026-11-30-alfred-cloudflare-design.md`, and the implementation plan is `docs/superpowers/plans/2026-11-30-alfred-cloudflare.md`. No app code exists yet; the branch has only these docs.
- **The current design conflicts with the owner's new requirement.** Every capture goes through one AI extraction that turns the input into items. A journal item's text is the AI's `title` and `details` (plan Task 5 `ProposedItem`; plan Task 7 mapping "journal → `journal`"). So **journal entries would be AI-written summaries, not the owner's words.** The raw input is kept in `captures.raw_input`, but the Journal screen would show AI text. This is the main thing the owner is objecting to.
- Every capture currently stops at a **review card** before anything is filed (spec "Capture flow" step 6). Nothing is saved to the journal until the owner taps File it.
- AI budget: Workers AI's free daily allowance is shared with the owner's other app, Trail. Alfred is capped at **50%** of it (spec "AI usage guard"). The free plan fails rather than bills when the allowance runs out. At the default model (llama-3.3-70b fp8-fast), the plan estimates about 20–30 sortings a day within the cap. That estimate is UNVERIFIED; plan Task 4 Step 1 checks it.
- Platform: an iOS home-screen web app on HTTPS. Web Push for home-screen apps exists on iOS 16.4+ (UNVERIFIED for this setup). The microphone needs a tap to start.
- The planned screens are Today (briefing, learnings, tasks, habits, important notes, On this day), Tasks, Habits (streaks, 12-week grid), Goals, Journal, Notes, Inbox, Ask, and Settings. A nightly reflection writes "learnings" and a "briefing".

## Proposed direction (for the committees to attack and defend)

### A. Journal-first capture
- A spoken or typed entry **is a journal entry by default**: the "page".
- The page is the owner's own words, with **light cleanup only**: spelling, grammar, filler words ("um", "like", repeated words from speech) and broken phrasing. The goal is about 95% similarity to the original.
- No summarising, no reordering, no adding sentences, no changing tone, no swapping words for "nicer" ones. Swearing, slang and emotion stay.
- A **fidelity guard in code** compares cleaned to raw, using word-level similarity, length ratio and added-word checks. If the cleanup drifts too far, Alfred keeps the raw text (or a minimal mechanical clean) instead.
- The raw original is always kept, and the owner can switch between "As said" and "Cleaned".
- **Extraction becomes a side effect**: "Alfred noticed: 2 tasks, 1 habit, 1 idea". The tasks, check-ins and ideas found are linked back to the entry, but the entry itself is untouched.
- Open question: should a capture that is *only* a task ("remind me to call mum") skip the journal entirely?

### B. Lower-friction review
- The journal page saves at once, without needing review.
- Only the *extracted items* wait for a light confirm, done as one-tap chips ("✓ Call mum — task, Fri") rather than a form.
- Open question: auto-file high-confidence items and let the owner undo?

### C. A consistency and discipline engine (candidates)
- **Morning intention**: one line on what matters today, or "one thing".
- **Evening check-in**: a short guided reflection with one prompt drawn from the day.
- Habit streaks with **forgiveness**: "never miss twice", or a weekly target instead of a daily one.
- A **"2-minute version"** of each habit.
- **Commitments follow-up**: Alfred remembers what you said you'd do ("I'll start running tomorrow") and asks later whether you did, without judgement.
- **Gentle reminders** via Web Push at times the owner picks (morning, evening, a habit time).
- A **weekly review** ritual (Sunday), and possibly a monthly letter to self.
- Mood and energy as a one-tap or inferred tag, with patterns ("you journal less on weeks you skip the gym").
- Wins and gratitude.
- "On this day".
- A reflection prompt library with a reflective or spiritual tone.

### D. Reflection that doesn't sound like AI
- Nightly learnings and the weekly review should **quote the owner's own words back** ("On Tuesday you said: '…'") and ask questions.
- They should not lecture, give generic self-help advice, or use AI prose.

### E. Feel
- A calm, quiet journalling surface with generous type and no gamified noise: no confetti, no points. Should streaks be visible at all, or soft?

## Non-goals (already decided)

- Notion, outside AI APIs, a native app, more than one user, importing old data.
- Changing the platform (Cloudflare Workers + D1 + Workers AI on the free plan, `alfred.trail.gripe`).

## Open questions for the senate

1. How exactly is "95% similar" defined and enforced, and can a mid-size open model on Workers AI do faithful light-touch cleanup? What is the fallback?
2. Should cleanup and extraction be **one AI call or two**? Consider budget against reliability.
3. Which consistency features genuinely help someone who lacks discipline, and which add guilt, noise or friction and should be cut?
4. Are reminders essential, and do they work on iOS home-screen web apps from a Worker, with no outside push service beyond the browser's own?
5. What does the review step become? What can be auto-filed safely?
6. What is the AI budget per day for all of this within Alfred's 50% cap, and what gets cut first?
7. What must the screens and flow feel like to stay "reflective and spiritual"?
