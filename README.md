# Alfred

Open Alfred, speak your thoughts, and they get organised into Notion.

**The iPhone app (`ios/`) is the main app and needs no server.** It calls Claude and Notion directly with your own keys, stored in the iPhone's Keychain. Hosting, database and sign-in all cost nothing; the only cost is Claude usage (a fraction of a cent per capture on Haiku 5.5).

- **`ios/`**: native SwiftUI iPhone app. On-device speech recognition, Claude extraction, Notion setup and writes, captures kept on the phone.
- **`backend/`, `frontend/`, `supabase/`**: the earlier server-based version (FastAPI + Next.js PWA). Not needed for the iPhone app; kept for a possible multi-user or web version later.

Notion is the source of truth for your organised information.

## iPhone app setup

1. **Claude key:** console.anthropic.com → API keys. Paste it in Alfred → Settings. Choose Haiku 5.5 (cheapest) or Opus 5.5 (smartest).
2. **Notion:** notion.so/profile/integrations → New integration (Internal) → copy the secret. In Notion, open any page → ••• → Connections → add the integration. Paste the secret in Alfred → Settings → **Set up Alfred in Notion**.
3. Tap the mic and talk.

Build and install (from a Mac with Xcode and [XcodeGen](https://github.com/yonaskolb/XcodeGen)):

```bash
cd ios && xcodegen generate && open Alfred.xcodeproj
```

Pick your iPhone and press Run. With a free Apple ID, the install expires after 7 days; run it again to renew.

## How a capture flows (server version)

1. You speak or type. Voice is transcribed on the server (OpenAI `gpt-4o-transcribe`) when `OPENAI_API_KEY` is set. Otherwise the browser's own speech recognition does it.
2. The backend saves the raw input right away (it is never modified) and processes it in the background:
   - It fetches your open tasks, active goals and habits from Notion as context.
   - Claude (`claude-opus-5-5`, structured output) splits the input into tasks, goals, habits, habit check-ins, journal entries, ideas, memories or plain notes. It resolves dates in your timezone, flags duplicates and asks a question when something is ambiguous.
3. You review the summary: change types, titles, dates and priorities, untick items, or answer Alfred's question.
4. **Save to Notion** creates an Inbox entry (original input, Alfred's summary, what was filed where). Each record links back to that entry through its `Source` relation. If every item is unticked, the input is still saved as a note.

Failures never drop your words. A failed AI step offers a retry or "Save to Inbox as is". A failed Notion save can be retried without creating duplicates. A failed voice upload keeps the recording for a retry.

## Notion structure

On first connect, Alfred creates an **Alfred** page containing these databases:

| Database | Key properties |
|---|---|
| Inbox | Original Input, Alfred Summary, Input (Voice/Text), Status, Captured |
| Tasks | Description, Priority, Due, Status, Project, Goal ↔ Goals, Source |
| Journal | Date, Type, Tags, Source |
| Goals | Horizon, Status, Target Date, Progress, Milestones, Tasks/Habits backlinks |
| Habits | Frequency, Active, Goal ↔ Goals, Log backlinks |
| Habit Log | Date, Habit ↔ Habits, Notes (tracking history) |
| Ideas & Memories | Type (Idea/Memory/Insight), Details, Tags |

It uses Notion API version `2026-03-11` (data sources, Markdown page bodies).

## Run the server version locally

Requirements: Python 3.12+, Node 20+.

```bash
cd backend && python3 -m venv .venv && .venv/bin/pip install -r requirements-dev.txt
```

```bash
cd backend && cp .env.example .env
```

In `backend/.env`, set `TOKEN_ENCRYPTION_KEY`. To generate one:

```bash
backend/.venv/bin/python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
```

Also set `ANTHROPIC_API_KEY`. With `ENVIRONMENT=development` and no `DATABASE_URL`, the API uses an in-memory store and a fixed dev user, so no Supabase is needed to try it.

```bash
cd backend && .venv/bin/uvicorn app.main:app --reload --port 8000
```

```bash
cd frontend && cp .env.example .env.local && npm install && npm run dev
```

Open http://localhost:3000.

To test Notion locally, create a **public** integration at https://www.notion.so/profile/integrations. Add the redirect URI `http://localhost:8000/notion/callback`, then put its client ID and secret in `backend/.env`.

Tests:

```bash
cd backend && .venv/bin/python -m pytest
```

## Deploy (server version)

1. **Supabase**: create a project and run `supabase/schema.sql` in the SQL editor. Under Authentication → Email, edit the sign-in email template to include `{{ .Token }}`. Alfred signs in with a 6-digit code rather than a magic link, because links open in the browser instead of the installed app. Copy the project URL, the anon key, and the **transaction pooler** connection string (`DATABASE_URL`).
2. **Render** (API): create a Blueprint from `render.yaml` and fill in the env vars. `API_URL` is the Render URL; `FRONTEND_URL` is the Vercel URL.
3. **Notion**: add `https://<render-url>/notion/callback` as a redirect URI on the public integration.
4. **Vercel** (app): import the repo with root directory `frontend`. Set `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
5. On your phone, open the Vercel URL and choose **Add to Home Screen**.

## Configuration

| Variable | Where | Purpose |
|---|---|---|
| `ANTHROPIC_API_KEY` | backend | Claude extraction |
| `ALFRED_MODEL` / `ALFRED_EFFORT` | backend | Defaults `claude-opus-5-5` / `medium`; lower effort to make it faster |
| `OPENAI_API_KEY` | backend | Optional server transcription |
| `TOKEN_ENCRYPTION_KEY` | backend | Fernet key; Notion tokens are encrypted at rest |
| `NOTION_CLIENT_ID` / `NOTION_CLIENT_SECRET` | backend | Notion OAuth |
| `SUPABASE_URL` / `SUPABASE_ANON_KEY` / `DATABASE_URL` | backend | Auth verification, storage |

Claude requests enable server-side refusal fallbacks (`fallbacks: "default"`). If Claude declines an input, the request is retried on a fallback model instead of failing.

## Roadmap

- **Phase 1 (built):** PWA, voice and text capture, AI extraction, Notion OAuth, database setup and writes, review and correction, duplicate flagging against open tasks, goals and habits.
- **Phase 2:** deeper context (searching all databases, not just open items), updating existing records instead of only skipping duplicates, conversational memory ("what did I say about…").
- **Phase 3:** nightly reflection, morning briefing, conversational task management, and a dashboard page with linked views.
