-- Alfred operational schema. Run once in the Supabase SQL editor.
-- Organised personal data lives in Notion; these tables hold only auth-linked
-- state, encrypted integration credentials and capture processing state.

create table if not exists public.notion_connections (
  user_id uuid primary key references auth.users (id) on delete cascade,
  access_token_enc text not null,
  refresh_token_enc text,
  workspace_id text not null,
  workspace_name text,
  bot_id text not null,
  root_page_id text,
  root_page_url text,
  data_sources jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.captures (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  source text not null check (source in ('voice', 'text')),
  raw_input text not null,               -- the original input is never modified
  timezone text not null default 'UTC',
  status text not null check (status in
    ('processing', 'needs_review', 'saving', 'saved', 'failed', 'discarded')),
  proposal jsonb,                         -- what Alfred understood
  answers jsonb not null default '[]'::jsonb,
  saved jsonb not null default '[]'::jsonb,  -- Notion pages created
  inbox_page_id text,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists captures_user_created_idx
  on public.captures (user_id, created_at desc);

create table if not exists public.oauth_states (
  state text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

-- Only the backend (connecting as the table owner) touches these tables.
-- RLS with no policies blocks the anon/authenticated roles from the public API.
alter table public.notion_connections enable row level security;
alter table public.captures enable row level security;
alter table public.oauth_states enable row level security;
