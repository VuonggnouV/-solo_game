-- ============================================================================
-- PlayBox Mini-Game Hub — Supabase Schema & Anon Permissions
-- Chạy file này trong Supabase SQL Editor để tạo bảng xiangqi_rooms (Cờ Tướng),
-- bật Realtime và cấp quyền cho role anon.
-- ============================================================================

create extension if not exists pgcrypto;

-- 1. Bảng accounts
create table if not exists public.accounts (
  id uuid primary key default gen_random_uuid(),
  username text unique not null,
  password_hash text not null,
  display_name text not null,
  created_at timestamptz not null default now()
);

-- 2. Bảng chess_rooms (Cờ Vua)
create table if not exists public.chess_rooms (
  room_code text primary key,
  white_id text,
  white_name text,
  white_is_guest boolean,
  black_id text,
  black_name text,
  black_is_guest boolean,
  fen text not null default 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  last_move jsonb,
  status text not null default 'waiting',
  winner text,
  end_reason text,
  white_time_ms integer not null default 600000,
  black_time_ms integer not null default 600000,
  last_move_at timestamptz,
  draw_offer_by text,
  rematch_white boolean not null default false,
  rematch_black boolean not null default false,
  updated_at timestamptz not null default now()
);

alter table public.chess_rooms add column if not exists white_is_guest boolean;
alter table public.chess_rooms add column if not exists black_is_guest boolean;
alter table public.chess_rooms add column if not exists end_reason text;
alter table public.chess_rooms add column if not exists draw_offer_by text;
alter table public.chess_rooms add column if not exists rematch_white boolean not null default false;
alter table public.chess_rooms add column if not exists rematch_black boolean not null default false;
alter table public.chess_rooms add column if not exists white_time_ms integer not null default 600000;
alter table public.chess_rooms add column if not exists black_time_ms integer not null default 600000;
alter table public.chess_rooms add column if not exists last_move_at timestamptz;
alter table public.chess_rooms add column if not exists updated_at timestamptz not null default now();

-- 3. Bảng xiangqi_rooms (Cờ Tướng)
create table if not exists public.xiangqi_rooms (
  room_code text primary key,
  red_id text,
  red_name text,
  red_is_guest boolean,
  black_id text,
  black_name text,
  black_is_guest boolean,
  fen text not null default 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR r',
  last_move jsonb,
  status text not null default 'waiting',
  winner text,
  end_reason text,
  red_time_ms integer not null default 600000,
  black_time_ms integer not null default 600000,
  last_move_at timestamptz,
  draw_offer_by text,
  rematch_red boolean not null default false,
  rematch_black boolean not null default false,
  updated_at timestamptz not null default now()
);

-- 4. RPC dọn phòng quá 1 giờ
create or replace function public.cleanup_old_chess_rooms()
returns void
language plpgsql
security definer
as $$
begin
  delete from public.chess_rooms
  where updated_at < now() - interval '1 hour';
end;
$$;

create or replace function public.cleanup_old_xiangqi_rooms()
returns void
language plpgsql
security definer
as $$
begin
  delete from public.xiangqi_rooms
  where updated_at < now() - interval '1 hour';
end;
$$;

-- 5. Bật Realtime cho chess_rooms & xiangqi_rooms
alter table public.chess_rooms replica identity full;
alter table public.xiangqi_rooms replica identity full;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'chess_rooms'
  ) then
    alter publication supabase_realtime add table public.chess_rooms;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'xiangqi_rooms'
  ) then
    alter publication supabase_realtime add table public.xiangqi_rooms;
  end if;
end $$;

-- 6. Cấp quyền cho role anon (publishable key)
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on table public.accounts to anon, authenticated;
grant select, insert, update, delete on table public.chess_rooms to anon, authenticated;
grant select, insert, update, delete on table public.xiangqi_rooms to anon, authenticated;
grant execute on function public.cleanup_old_chess_rooms() to anon, authenticated;
grant execute on function public.cleanup_old_xiangqi_rooms() to anon, authenticated;

alter table public.accounts disable row level security;
alter table public.chess_rooms disable row level security;
alter table public.xiangqi_rooms disable row level security;
