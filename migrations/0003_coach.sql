-- Alfred as a coach (senate 2026-12-01, docs/senate/alfred-coach-RATIFIED.md).
-- Additive only: new tables and nullable columns, safe on live D1.

-- D4: Alfred's reply to an entry, kept apart from the entry and the Inbox.
CREATE TABLE coach_replies (
	capture_id TEXT PRIMARY KEY REFERENCES captures (id) ON DELETE CASCADE,
	status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'shown', 'silent')),
	quote TEXT,
	question TEXT,
	answer_capture_id TEXT REFERENCES captures (id) ON DELETE SET NULL,
	created_at TEXT NOT NULL
);
CREATE INDEX coach_replies_created ON coach_replies (created_at);

-- D7: an entry that answers one of Alfred's questions.
ALTER TABLE captures ADD COLUMN reply_to TEXT;

-- D13: who you're becoming, in your words, on a goal.
ALTER TABLE goals ADD COLUMN identity TEXT;

-- D14: weekly commitments are held tasks with a week, not a due date.
ALTER TABLE tasks ADD COLUMN if_then TEXT;
ALTER TABLE tasks ADD COLUMN week_of TEXT;

-- D16: the day schedule. Minutes from local midnight.
CREATE TABLE blocks (
	id TEXT PRIMARY KEY,
	date TEXT NOT NULL,
	start_min INTEGER NOT NULL CHECK (start_min >= 0 AND start_min < 1440),
	end_min INTEGER NOT NULL CHECK (end_min <= 1440),
	title TEXT NOT NULL,
	category TEXT NOT NULL DEFAULT 'other',
	done_at TEXT,
	habit_id TEXT REFERENCES habits (id) ON DELETE SET NULL,
	task_id TEXT REFERENCES tasks (id) ON DELETE SET NULL,
	source TEXT NOT NULL DEFAULT 'owner' CHECK (source IN ('owner', 'suggested')),
	created_at TEXT NOT NULL,
	CHECK (end_min > start_min)
);
CREATE INDEX blocks_date ON blocks (date, start_min);
