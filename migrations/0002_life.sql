-- Alfred, second build (2026-11-30): daily habits, measured goals, events,
-- people, reminders, morning check-in, reviews. Everything new is additive;
-- only `notes` is rebuilt, to widen its type list.

-- Habits: how often (every day, set days, or N a week), when in the day, and an
-- optional number (hours slept, glasses of water).
ALTER TABLE habits ADD COLUMN schedule TEXT NOT NULL DEFAULT 'weekly' CHECK (schedule IN ('daily', 'days', 'weekly'));
ALTER TABLE habits ADD COLUMN days TEXT NOT NULL DEFAULT '[]';
ALTER TABLE habits ADD COLUMN time_of_day TEXT NOT NULL DEFAULT 'anytime' CHECK (time_of_day IN ('morning', 'anytime', 'evening'));
ALTER TABLE habits ADD COLUMN unit TEXT;
ALTER TABLE habits ADD COLUMN target_value REAL;
ALTER TABLE habits ADD COLUMN sort INTEGER NOT NULL DEFAULT 0;
UPDATE habits SET schedule = 'daily' WHERE target_per_week = 7;
ALTER TABLE habit_log ADD COLUMN value REAL;

-- Goals: why it matters, and an optional measure (start → target, in a unit).
ALTER TABLE goals ADD COLUMN why TEXT NOT NULL DEFAULT '';
ALTER TABLE goals ADD COLUMN unit TEXT;
ALTER TABLE goals ADD COLUMN start_value REAL;
ALTER TABLE goals ADD COLUMN target_value REAL;
ALTER TABLE goals ADD COLUMN done_at TEXT;
CREATE TABLE goal_log (
	id TEXT PRIMARY KEY,
	goal_id TEXT NOT NULL REFERENCES goals (id) ON DELETE CASCADE,
	date TEXT NOT NULL,
	value REAL NOT NULL,
	note TEXT,
	created_at TEXT NOT NULL
);
CREATE INDEX goal_log_goal ON goal_log (goal_id, date);

-- Tasks: repeating, subtasks, a time estimate, and how often it was pushed back.
ALTER TABLE tasks ADD COLUMN repeat TEXT CHECK (repeat IN ('daily', 'weekdays', 'weekly', 'monthly'));
ALTER TABLE tasks ADD COLUMN subtasks TEXT NOT NULL DEFAULT '[]';
ALTER TABLE tasks ADD COLUMN estimate_min INTEGER;
ALTER TABLE tasks ADD COLUMN postponed INTEGER NOT NULL DEFAULT 0;

-- People worth remembering things about.
CREATE TABLE people (
	id TEXT PRIMARY KEY,
	name TEXT NOT NULL,
	relation TEXT NOT NULL DEFAULT '',
	birthday TEXT,
	notes TEXT NOT NULL DEFAULT '',
	gifts TEXT NOT NULL DEFAULT '',
	last_contact TEXT,
	contact_every_days INTEGER,
	source_capture_id TEXT REFERENCES captures (id) ON DELETE SET NULL,
	created_at TEXT NOT NULL
);

-- Things on a date: plans, deadlines, birthdays (yearly), trips, exams.
CREATE TABLE events (
	id TEXT PRIMARY KEY,
	title TEXT NOT NULL,
	details TEXT NOT NULL DEFAULT '',
	date TEXT NOT NULL,
	time TEXT,
	kind TEXT NOT NULL DEFAULT 'event' CHECK (kind IN ('event', 'deadline', 'birthday', 'anniversary', 'trip', 'exam')),
	yearly INTEGER NOT NULL DEFAULT 0,
	person_id TEXT REFERENCES people (id) ON DELETE SET NULL,
	source_capture_id TEXT REFERENCES captures (id) ON DELETE SET NULL,
	created_at TEXT NOT NULL
);
CREATE INDEX events_date ON events (date);

-- Notes gain decisions (with a date to look back), bucket list, learning and links.
CREATE TABLE notes_new (
	id TEXT PRIMARY KEY,
	title TEXT NOT NULL,
	details TEXT NOT NULL DEFAULT '',
	type TEXT NOT NULL DEFAULT 'note' CHECK (type IN ('idea', 'memory', 'insight', 'note', 'decision', 'bucket', 'learning', 'link')),
	tags TEXT NOT NULL DEFAULT '[]',
	pinned INTEGER NOT NULL DEFAULT 0,
	url TEXT,
	status TEXT CHECK (status IN ('want', 'doing', 'done')),
	revisit_date TEXT,
	outcome TEXT,
	source_capture_id TEXT REFERENCES captures (id) ON DELETE SET NULL,
	created_at TEXT NOT NULL
);
INSERT INTO notes_new (id, title, details, type, tags, pinned, source_capture_id, created_at)
	SELECT id, title, details, type, tags, pinned, source_capture_id, created_at FROM notes;
DROP TABLE notes;
ALTER TABLE notes_new RENAME TO notes;

-- The morning check-in: today's three, what could get in the way, energy.
CREATE TABLE days (
	date TEXT PRIMARY KEY,
	priorities TEXT NOT NULL DEFAULT '[]',
	obstacle TEXT NOT NULL DEFAULT '',
	energy INTEGER CHECK (energy BETWEEN 1 AND 5),
	created_at TEXT NOT NULL
);

-- Weekly and monthly reviews: numbers by code, one short paragraph by the AI.
CREATE TABLE reviews (
	period TEXT PRIMARY KEY,
	kind TEXT NOT NULL CHECK (kind IN ('week', 'month')),
	start_date TEXT NOT NULL,
	end_date TEXT NOT NULL,
	stats TEXT NOT NULL,
	paragraph TEXT NOT NULL DEFAULT '',
	model TEXT,
	created_at TEXT NOT NULL
);

-- Push notifications (home-screen app) and what has already been sent.
CREATE TABLE push_subscriptions (
	endpoint TEXT PRIMARY KEY,
	p256dh TEXT NOT NULL,
	auth TEXT NOT NULL,
	created_at TEXT NOT NULL
);
CREATE TABLE sent (
	key TEXT PRIMARY KEY,
	sent_at TEXT NOT NULL
);

ALTER TABLE settings ADD COLUMN honest INTEGER NOT NULL DEFAULT 0;
ALTER TABLE settings ADD COLUMN morning_hour INTEGER NOT NULL DEFAULT 7;
ALTER TABLE settings ADD COLUMN evening_hour INTEGER NOT NULL DEFAULT 21;
ALTER TABLE settings ADD COLUMN day_hours INTEGER NOT NULL DEFAULT 6;
ALTER TABLE settings ADD COLUMN vapid_public TEXT;
ALTER TABLE settings ADD COLUMN vapid_private TEXT;
