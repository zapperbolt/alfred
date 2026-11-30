# Evening check-in, morning overview and UI pass — design (short)

Date: 2026-11-30. Status: approved by the owner in conversation.

## Intent
The owner wants reflection guided, not left to a single prompt they might skip. In the evening, Alfred asks a few questions one at a time. In the morning, it gives an overview of the day. Every screen also gets a layout pass: the owner reported "asymmetrical stuff, uneven boxes, uneven lines".

## Approaches (the owner left the how to Claude)
1. **One question per screen, full-screen, then a review of the whole page. CHOSEN.** It is calm and suits voice, and it never looks like a form.
2. All the questions on one scrolling page. Rejected: it reads as a checklist form, which is the burden the senate warned about.
3. Conversational AI follow-ups. Rejected: AI-written questions (R9), budget, and "not AI" feel.

## Evening check-in
**When it appears.**
- It opens itself the first time Alfred is opened after 18:00 local time, at most once a day.
- If dismissed, a card on Today reads "Evening check-in · 2 min" until 03:59. It never opens itself again that day.

**The questions** are hand-written and fixed (no AI), asked in this order:
- (only if a morning intention exists) "Did the one thing happen?" Yes / Partly / Not today, which reuses `answerOneThing`.
- How did today go?
- What went well?
- What didn't get done, or didn't go to plan?
- What would you do differently tomorrow?
- What are you grateful for?
- Anything else on your mind? (optional)

**After the questions**
- A mood tap, 1–5, which is optional.
- "One thing for tomorrow", one line, optional. It is saved as the *next day's* intention.
- A review screen showing the whole page, then **Save**.

**How each question works**
- Each can be answered by voice (the existing recorder, transcribed into that question's text box, which can be edited) or by typing.
- Skip moves on. Back is allowed.
- The draft is saved to the device as it goes, so nothing is lost if the app closes.

**What gets saved**
- **One capture.** `raw_input` is the questions and answers, exactly as given: "How did today go?\n<answer>\n\nWhat went well?\n…". Unanswered questions are left out. The journal page is built from it as usual (mechanical clean, then AI tidy). Questions show as small headings on the page.
- The journal page is tagged `checkin`. Its type comes from extraction, as now. Mood goes on that page.
- Extraction runs on the whole page, so "do differently" can become task chips. Nothing is auto-filed.
- One check-in per day. Opening it again after saving shows "Done for today" and a link to the page.

## Morning overview (before 12:00)
A "Your day" section at the top of Today, built in code with no AI:
- **One thing today.** Pre-filled from last night's "one thing for tomorrow" and editable. If there is none, the existing input is shown.
- **Today's tasks.** Overdue, due today and doing, with the welcome-back rules unchanged.
- **Habits still to do this week**: "Gym · 1 more this week", or "Done for the week ✓".
- **Held follow-up**, if any, as now.
- **From last night**, a quote of the "do differently" answer: *Last night you said: "…"*.
- It never lists misses or uses red.

## UI pass (every screen)
**Layout and spacing**
- Spacing uses a 4/8 px scale. Sections share one `Section` component (title, optional action, body) and one list-row style.
- Cards are used consistently: one card per section on Today, and plain lists elsewhere.
- Headings use one weight per level.

**Tap targets**
- Remove the global `min-height: 44px` on every button, link and input. It turned circles and squares into ovals.
- Give real controls 44 px hit areas through padding and dedicated components instead:
  - `Check`: a round task checkbox
  - `Box`: a square step box
  - `Chip`: a pill toggle
  - `IconButton`: a round icon button

**Controls**
- **Filters.** `Segmented` is a single-line, equal-width segmented control with no scrollbar, used on Tasks, Journal and Notes. Journal's type filters become a compact second row of chips that scrolls horizontally with the scrollbar hidden.
- **Dates.** `DatePicker` offers quick chips (Today / Tomorrow / Weekend / Pick) instead of the raw date input. Journal shows the month as "‹ November 2026 ›" arrows.

**Navigation and the mic button**
- Navigation gets proper icons: sun (Today), check (Tasks), circle-dots (Habits), book (Journal), grid (More).
- Every page gets bottom padding so the floating mic button never covers content. On the check-in screen, the mic button is hidden.

**States and copy**
- Every list gets an empty state.
- "Save chosen" appears only once a chip is chosen. "Not now" is a quiet text button beside it.
- Consistent page header (title plus optional subtitle) and back links.

## Senate amendment (owner decision, 2026-11-30)
- **D14 is amended.** The evening ritual becomes the guided check-in above: several hand-written questions, one at a time, every one skippable, saved as one page in the owner's words.
- **R10 is lifted in part.** A multi-question evening flow is allowed. Required answers and AI-written questions stay rejected.
- **D12 is unchanged in spirit.** The morning overview is a section on the Today page and contains no misses.

## Non-goals
- Push reminders (still Phase 2).
- Changing the AI, cleanup or filing rules.
- A calendar.
