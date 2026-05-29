-- Supabase Postgres schema for Hentai Lens.
-- The canonical copy is supabase/schema.sql.
-- Run this SQL in Supabase Dashboard > SQL Editor before deploying.

create extension if not exists pgcrypto;

create table if not exists public.users (
  id uuid primary key default gen_random_uuid(),
  provider text not null default 'demo',
  provider_user_id text not null,
  username text,
  display_name text not null,
  avatar_url text,
  email text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider, provider_user_id)
);

create table if not exists public.sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table if not exists public.searches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.users(id) on delete set null,
  original_filename text,
  image_path text,
  mime_type text,
  file_size bigint,
  recommended_title text,
  recommended_description text,
  recommended_label text,
  recommended_url text,
  recommended_thumbnail_url text,
  created_at timestamptz not null default now()
);

create index if not exists idx_users_provider_user_id
on public.users(provider, provider_user_id);

create index if not exists idx_sessions_token_hash
on public.sessions(token_hash);

create index if not exists idx_sessions_expires_at
on public.sessions(expires_at);

create index if not exists idx_searches_user_id
on public.searches(user_id);

create index if not exists idx_searches_created_at
on public.searches(created_at desc);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists users_set_updated_at on public.users;

create trigger users_set_updated_at
before update on public.users
for each row
execute function public.set_updated_at();
