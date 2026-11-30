-- Alfred: one person's journal, tasks, goals, habits and notes.
-- IDs are text UUIDs. Timestamps are ISO UTC text. *_date columns are plain
-- YYYY-MM-DD dates in the owner's timezone.

CREATE TABLE settings (
	id INTEGER PRIMARY KEY CHECK (id = 1),
	timezone TEXT NOT NULL DEFAULT 'Asia/Singapore',
	passcode_hash TEXT,
	passcode_salt TEXT,
	ai_model TEXT,
	session_epoch INTEGER NOT NULL DEFAULT 1,
	last_backup_at TEXT,
	last_capture_at TEXT,
	created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE passkeys (
	id TEXT PRIMARY KEY,
	public_key TEXT NOT NULL,
	counter INTEGER NOT NULL DEFAULT 0,
	name TEXT NOT NULL,
	created_at TEXT NOT NULL
);

-- Every capture, exactly as said. raw_input is written once and never updated.
CREATE TABLE captures (
	id TEXT PRIMARY KEY,
	client_id TEXT NOT NULL UNIQUE,
	raw_input TEXT NOT NULL,
	source TEXT NOT NULL CHECK (source IN ('voice', 'text')),
	status TEXT NOT NULL CHECK (status IN ('processing', 'waiting', 'question', 'review', 'failed', 'filing', 'filed', 'discarded')),
	summary TEXT,
	question TEXT,
	answers TEXT NOT NULL DEFAULT '[]',
	proposal TEXT,
	filed_refs TEXT,
	error TEXT,
	created_at TEXT NOT NULL,
	processed_at TEXT,
	filed_at TEXT
);
CREATE INDEX captures_status ON captures (status, created_at);

CREATE TABLE goals (
	id TEXT PRIMARY KEY,
	title TEXT NOT NULL,
	details TEXT NOT NULL DEFAULT '',
	horizon TEXT CHECK (horizon IN ('short_term', 'long_term')),
	status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'done', 'dropped')),
	target_date TEXT,
	milestones TEXT NOT NULL DEFAULT '[]',
	source_capture_id TEXT REFERENCES captures (id) ON DELETE SET NULL,
	created_at TEXT NOT NULL
);

CREATE TABLE tasks (
	id TEXT PRIMARY KEY,
	title TEXT NOT NULL,
	details TEXT NOT NULL DEFAULT '',
	priority TEXT CHECK (priority IN ('high', 'medium', 'low')),
	due_date TEXT,
	status TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'doing', 'done')),
	project TEXT,
	goal_id TEXT REFERENCES goals (id) ON DELETE SET NULL,
	tags TEXT NOT NULL DEFAULT '[]',
	-- "Hold me to this": opt-in commitment follow-up (senate D15).
	hold INTEGER NOT NULL DEFAULT 0,
	follow_up TEXT CHECK (follow_up IN ('asked', 'done', 'still_on', 'let_go')),
	follow_up_at TEXT,
	source_capture_id TEXT REFERENCES captures (id) ON DELETE SET NULL,
	created_at TEXT NOT NULL,
	completed_at TEXT,
	sort INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX tasks_status_due ON tasks (status, due_date);

CREATE TABLE habits (
	id TEXT PRIMARY KEY,
	name TEXT NOT NULL,
	details TEXT NOT NULL DEFAULT '',
	frequency TEXT,
	target_per_week INTEGER NOT NULL DEFAULT 7 CHECK (target_per_week BETWEEN 1 AND 7),
	-- The 2-minute version (senate D13).
	minimum TEXT,
	active INTEGER NOT NULL DEFAULT 1,
	goal_id TEXT REFERENCES goals (id) ON DELETE SET NULL,
	source_capture_id TEXT REFERENCES captures (id) ON DELETE SET NULL,
	created_at TEXT NOT NULL
);

CREATE TABLE habit_log (
	id TEXT PRIMARY KEY,
	habit_id TEXT NOT NULL REFERENCES habits (id) ON DELETE CASCADE,
	date TEXT NOT NULL,
	note TEXT,
	minimum INTEGER NOT NULL DEFAULT 0,
	source_capture_id TEXT REFERENCES captures (id) ON DELETE SET NULL,
	created_at TEXT NOT NULL,
	UNIQUE (habit_id, date)
);
CREATE INDEX habit_log_date ON habit_log (date);

-- The journal: the owner's own words (senate D1-D4). body is the tidied text,
-- frozen once written; the words exactly as said live in captures.raw_input.
CREATE TABLE journal (
	id TEXT PRIMARY KEY,
	date TEXT NOT NULL,
	title TEXT NOT NULL,
	body TEXT NOT NULL,
	type TEXT NOT NULL DEFAULT 'reflection' CHECK (type IN ('reflection', 'event', 'gratitude', 'win', 'struggle', 'intention', 'other')),
	tags TEXT NOT NULL DEFAULT '[]',
	clean_method TEXT NOT NULL DEFAULT 'mechanical' CHECK (clean_method IN ('mechanical', 'ai', 'owner')),
	clean_model TEXT,
	clean_version INTEGER,
	applied_edits TEXT,
	quick INTEGER NOT NULL DEFAULT 0,
	mood INTEGER CHECK (mood BETWEEN 1 AND 5),
	source_capture_id TEXT REFERENCES captures (id) ON DELETE SET NULL,
	created_at TEXT NOT NULL
);
CREATE INDEX journal_date ON journal (date);

CREATE TABLE notes (
	id TEXT PRIMARY KEY,
	title TEXT NOT NULL,
	details TEXT NOT NULL DEFAULT '',
	type TEXT NOT NULL DEFAULT 'note' CHECK (type IN ('idea', 'memory', 'insight', 'note')),
	tags TEXT NOT NULL DEFAULT '[]',
	pinned INTEGER NOT NULL DEFAULT 0,
	source_capture_id TEXT REFERENCES captures (id) ON DELETE SET NULL,
	created_at TEXT NOT NULL
);

CREATE TABLE reflections (
	date TEXT PRIMARY KEY,
	learnings TEXT NOT NULL DEFAULT '',
	briefing TEXT NOT NULL DEFAULT '',
	model TEXT,
	generated_at TEXT NOT NULL
);

CREATE VIRTUAL TABLE search USING fts5 (
	kind UNINDEXED,
	ref_id UNINDEXED,
	title,
	body,
	date UNINDEXED,
	tokenize = 'porter unicode61'
);
