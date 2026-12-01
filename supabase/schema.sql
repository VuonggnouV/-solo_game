-- ============================================================================
-- PlayBox Mini-Game Hub — Supabase Schema & Anon Permissions Reference
-- Chạy file này trong Supabase SQL Editor nếu gặp lỗi "permission denied (42501)"
-- hoặc cần đồng bộ cột của bảng accounts / chess_rooms.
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

-- 2. Bảng chess_rooms
create table if not exists public.chess_rooms (
  id uuid primary key default gen_random_uuid(),
  room_code text unique not null,
  white_id text,
  white_name text,
  black_id text,
  black_name text,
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
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Đảm bảo các cột bổ sung đều tồn tại nếu bảng đã tạo trước đó
alter table public.chess_rooms add column if not exists end_reason text;
alter table public.chess_rooms add column if not exists draw_offer_by text;
alter table public.chess_rooms add column if not exists rematch_white boolean not null default false;
alter table public.chess_rooms add column if not exists rematch_black boolean not null default false;
alter table public.chess_rooms add column if not exists white_time_ms integer not null default 600000;
alter table public.chess_rooms add column if not exists black_time_ms integer not null default 600000;
alter table public.chess_rooms add column if not exists last_move_at timestamptz;

-- 3. RPC dọn phòng Cờ Vua quá 1 giờ
create or replace function public.cleanup_old_chess_rooms()
returns void
language plpgsql
security definer
as $$
begin
  delete from public.chess_rooms
  where created_at < now() - interval '1 hour';
end;
$$;

-- 4. Bật Realtime cho chess_rooms (bỏ qua nếu đã có trong publication)
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'chess_rooms'
  ) then
    alter publication supabase_realtime add table public.chess_rooms;
  end if;
end $$;

-- 5. Cấp quyền cho role anon (publishable key)
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on table public.accounts to anon, authenticated;
grant select, insert, update, delete on table public.chess_rooms to anon, authenticated;
grant execute on function public.cleanup_old_chess_rooms() to anon, authenticated;

-- Nếu bật RLS trên bảng, đảm bảo có policy cho phép truy cập:
alter table public.accounts disable row level security;
alter table public.chess_rooms disable row level security;
