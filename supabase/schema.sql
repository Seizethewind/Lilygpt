-- Lilygpt Persistent Memory & Multi-History Schema (Supabase Postgres + pgvector)
-- Run once in your Supabase Dashboard -> SQL Editor.

create extension if not exists vector;

create table if not exists public.sessions (
  id text primary key,
  user_id text not null,
  title text not null,
  message_count integer not null default 0,
  last_routed_via text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_sessions_user_updated
  on public.sessions (user_id, updated_at desc);

create table if not exists public.messages (
  id text primary key,
  session_id text not null references public.sessions(id) on delete cascade,
  user_id text not null,
  role text not null check (role in ('user', 'assistant')),
  content text not null default '',
  local_draft text,
  routed_via text,
  routing_reason text,
  trace_steps jsonb not null default '[]'::jsonb,
  sources jsonb not null default '[]'::jsonb,
  verification_verdict text,
  attempts_used integer,
  created_at timestamptz not null default now()
);

create index if not exists idx_messages_session_created
  on public.messages (user_id, session_id, created_at asc);

create table if not exists public.task_runs (
  id text primary key,
  user_id text not null,
  session_id text,
  message_id text,
  prompt_summary text not null,
  outcome text not null check (outcome in ('succeeded', 'failed')),
  verification_verdict text not null check (verification_verdict in ('verified', 'corrected', 'failed', 'error', 'skipped')),
  attempts_used integer not null default 1,
  max_attempts integer not null default 1,
  provider text not null default 'local',
  model_used text,
  tool_names text[] not null default '{}',
  issues text[] not null default '{}',
  error_detail text,
  lesson text,
  duration_ms integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_task_runs_user_created
  on public.task_runs (user_id, created_at desc);

create table if not exists public.research_entries (
  id text primary key,
  user_id text not null,
  session_id text,
  query text not null,
  summary text not null,
  provider text not null default 'gemini',
  sources jsonb not null default '[]'::jsonb,
  embedding vector(768),
  created_at timestamptz not null default now()
);

create index if not exists idx_research_user_created
  on public.research_entries (user_id, created_at desc);

create index if not exists idx_research_embedding
  on public.research_entries using hnsw (embedding vector_cosine_ops);

create table if not exists public.url_history (
  id text primary key,
  user_id text not null,
  normalized_url text not null,
  display_url text not null,
  title text not null,
  domain text not null,
  source_type text not null check (source_type in ('web_search', 'user_prompt', 'tool_fetch')),
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  cite_count integer not null default 1,
  unique (user_id, normalized_url)
);

create index if not exists idx_url_history_user_last_seen
  on public.url_history (user_id, last_seen_at desc);

create table if not exists public.memories (
  id text primary key,
  user_id text not null,
  source_run_id text,
  memory_type text not null check (memory_type in ('error_avoidance', 'verified_lesson', 'research_fact', 'preference')),
  prompt text not null,
  content text not null,
  lesson text,
  tool_name text,
  keywords text[] not null default '{}',
  was_correction boolean not null default false,
  hit_count integer not null default 0,
  embedding vector(768),
  created_at timestamptz not null default now()
);

create index if not exists idx_memories_user_created
  on public.memories (user_id, created_at desc);

create index if not exists idx_memories_embedding
  on public.memories using hnsw (embedding vector_cosine_ops);

alter table public.sessions enable row level security;
alter table public.messages enable row level security;
alter table public.task_runs enable row level security;
alter table public.research_entries enable row level security;
alter table public.url_history enable row level security;
alter table public.memories enable row level security;

create or replace function public.upsert_url_history(
  p_id text,
  p_user_id text,
  p_normalized_url text,
  p_display_url text,
  p_title text,
  p_domain text,
  p_source_type text
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.url_history (
    id, user_id, normalized_url, display_url, title, domain, source_type, first_seen_at, last_seen_at, cite_count
  ) values (
    p_id, p_user_id, p_normalized_url, p_display_url, p_title, p_domain, p_source_type, now(), now(), 1
  )
  on conflict (user_id, normalized_url) do update set
    last_seen_at = now(),
    cite_count = public.url_history.cite_count + 1,
    title = case when length(trim(excluded.title)) > 0 then excluded.title else public.url_history.title end;
end;
$$;

create or replace function public.bump_memory_hits(
  p_user_id text,
  p_ids text[]
) returns void
language sql
security definer
set search_path = public
as $$
  update public.memories
  set hit_count = hit_count + 1
  where user_id = p_user_id and id = any(p_ids);
$$;

create or replace function public.match_lily_memories_and_research(
  p_user_id text,
  p_query text,
  p_embedding vector(768) default null,
  p_limit integer default 6
) returns table (
  id text,
  source_kind text,
  memory_type text,
  prompt text,
  content text,
  lesson text,
  tool_name text,
  score double precision,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  with candidates as (
    select
      m.id,
      'memory'::text as source_kind,
      m.memory_type,
      m.prompt,
      m.content,
      m.lesson,
      m.tool_name,
      (
        case when p_embedding is not null and m.embedding is not null
          then (1.0 - (m.embedding <=> p_embedding)) * 0.72
          else 0.0
        end
        + case when length(trim(p_query)) > 0 and (
            m.prompt ilike '%' || trim(p_query) || '%'
            or m.content ilike '%' || trim(p_query) || '%'
            or coalesce(m.lesson, '') ilike '%' || trim(p_query) || '%'
          ) then 0.35
          else 0.0
        end
        + least(0.18, coalesce(array_length(
            array(select k from unnest(m.keywords) k where p_query ilike '%' || k || '%'), 1
          ), 0) * 0.06)
        + case when m.memory_type = 'error_avoidance' then 0.05 else 0.0 end
      )::double precision as score,
      m.created_at
    from public.memories m
    where m.user_id = p_user_id

    union all

    select
      r.id,
      'research'::text as source_kind,
      'research_fact'::text as memory_type,
      r.query as prompt,
      r.summary as content,
      null::text as lesson,
      r.provider as tool_name,
      (
        case when p_embedding is not null and r.embedding is not null
          then (1.0 - (r.embedding <=> p_embedding)) * 0.72
          else 0.0
        end
        + case when length(trim(p_query)) > 0 and (
            r.query ilike '%' || trim(p_query) || '%'
            or r.summary ilike '%' || trim(p_query) || '%'
          ) then 0.35
          else 0.0
        end
      )::double precision as score,
      r.created_at
    from public.research_entries r
    where r.user_id = p_user_id
  )
  select id, source_kind, memory_type, prompt, content, lesson, tool_name, score, created_at
  from candidates
  where score > 0.08 or length(trim(p_query)) = 0
  order by score desc, created_at desc
  limit greatest(1, least(coalesce(p_limit, 6), 15));
$$;
