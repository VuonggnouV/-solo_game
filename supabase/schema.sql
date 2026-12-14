-- ============================================================================
-- PlayBox Mini-Game Hub — Unified Supabase Schema & Permissions
-- An toàn để chạy lại nhiều lần (Idempotent), không làm mất dữ liệu cũ.
-- ============================================================================

-- 1. Bảng tài khoản người chơi (accounts)
create table if not exists public.accounts (
  id uuid primary key default gen_random_uuid(),
  username text unique not null,
  password_hash text not null,
  display_name text not null,
  created_at timestamptz not null default now()
);

-- 2. Bảng phòng Cờ Vua (chess_rooms)
create table if not exists public.chess_rooms (
  room_code text primary key,
  white_id text,
  white_name text,
  white_is_guest boolean default true,
  black_id text,
  black_name text,
  black_is_guest boolean default true,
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

alter table public.chess_rooms add column if not exists white_is_guest boolean default true;
alter table public.chess_rooms add column if not exists black_is_guest boolean default true;
alter table public.chess_rooms add column if not exists end_reason text;
alter table public.chess_rooms add column if not exists draw_offer_by text;
alter table public.chess_rooms add column if not exists rematch_white boolean not null default false;
alter table public.chess_rooms add column if not exists rematch_black boolean not null default false;
alter table public.chess_rooms add column if not exists white_time_ms integer not null default 600000;
alter table public.chess_rooms add column if not exists black_time_ms integer not null default 600000;
alter table public.chess_rooms add column if not exists last_move_at timestamptz;
alter table public.chess_rooms add column if not exists updated_at timestamptz not null default now();

-- 3. Bảng phòng Cờ Tướng (xiangqi_rooms)
create table if not exists public.xiangqi_rooms (
  room_code text primary key,
  red_id text,
  red_name text,
  red_is_guest boolean default true,
  black_id text,
  black_name text,
  black_is_guest boolean default true,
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

alter table public.xiangqi_rooms add column if not exists red_is_guest boolean default true;
alter table public.xiangqi_rooms add column if not exists black_is_guest boolean default true;
alter table public.xiangqi_rooms add column if not exists end_reason text;
alter table public.xiangqi_rooms add column if not exists draw_offer_by text;
alter table public.xiangqi_rooms add column if not exists rematch_red boolean not null default false;
alter table public.xiangqi_rooms add column if not exists rematch_black boolean not null default false;
alter table public.xiangqi_rooms add column if not exists red_time_ms integer not null default 600000;
alter table public.xiangqi_rooms add column if not exists black_time_ms integer not null default 600000;
alter table public.xiangqi_rooms add column if not exists last_move_at timestamptz;
alter table public.xiangqi_rooms add column if not exists updated_at timestamptz not null default now();

-- 3b. Bảng phòng Cờ Tỉ Phú (monopoly_rooms)
create table if not exists public.monopoly_rooms (
  room_code text primary key,
  host_id text,
  status text not null default 'waiting',
  game_state jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.monopoly_rooms add column if not exists host_id text;
alter table public.monopoly_rooms add column if not exists status text not null default 'waiting';
alter table public.monopoly_rooms add column if not exists game_state jsonb not null default '{}'::jsonb;
alter table public.monopoly_rooms add column if not exists updated_at timestamptz not null default now();

-- 4. Các hàm RPC dọn phòng thông minh theo trạng thái
--    • waiting  > 15 phút -> xóa
--    • finished > 30 phút -> xóa
--    • playing  > 2 giờ không có nước đi mới -> xóa
create or replace function public.cleanup_old_chess_rooms()
returns void
language plpgsql
security definer
as $$
begin
  delete from public.chess_rooms
  where (status = 'waiting'  and updated_at < now() - interval '15 minutes')
     or (status = 'finished' and updated_at < now() - interval '30 minutes')
     or (status = 'playing'  and coalesce(last_move_at, updated_at) < now() - interval '2 hours');
end;
$$;

create or replace function public.cleanup_old_xiangqi_rooms()
returns void
language plpgsql
security definer
as $$
begin
  delete from public.xiangqi_rooms
  where (status = 'waiting'  and updated_at < now() - interval '15 minutes')
     or (status = 'finished' and updated_at < now() - interval '30 minutes')
     or (status = 'playing'  and coalesce(last_move_at, updated_at) < now() - interval '2 hours');
end;
$$;

create or replace function public.cleanup_old_monopoly_rooms()
returns void
language plpgsql
security definer
as $$
begin
  delete from public.monopoly_rooms
  where (status = 'waiting'  and updated_at < now() - interval '15 minutes')
     or (status = 'finished' and updated_at < now() - interval '30 minutes')
     or (status = 'playing'  and updated_at < now() - interval '2 hours');
end;
$$;

-- 5. Bật Realtime đồng bộ đa thiết bị cho các bảng phòng
alter table public.chess_rooms replica identity full;
alter table public.xiangqi_rooms replica identity full;
alter table public.monopoly_rooms replica identity full;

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

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'monopoly_rooms'
  ) then
    alter publication supabase_realtime add table public.monopoly_rooms;
  end if;
end $$;

-- 6. Tắt RLS + tạo sẵn policy mở full quyền (phòng trường hợp RLS được bật lại trên Dashboard)
alter table public.accounts disable row level security;
alter table public.chess_rooms disable row level security;
alter table public.xiangqi_rooms disable row level security;
alter table public.monopoly_rooms disable row level security;

drop policy if exists "allow_all_accounts" on public.accounts;
create policy "allow_all_accounts" on public.accounts
  for all to anon, authenticated using (true) with check (true);

drop policy if exists "allow_all_chess_rooms" on public.chess_rooms;
create policy "allow_all_chess_rooms" on public.chess_rooms
  for all to anon, authenticated using (true) with check (true);

drop policy if exists "allow_all_xiangqi_rooms" on public.xiangqi_rooms;
create policy "allow_all_xiangqi_rooms" on public.xiangqi_rooms
  for all to anon, authenticated using (true) with check (true);

drop policy if exists "allow_all_monopoly_rooms" on public.monopoly_rooms;
create policy "allow_all_monopoly_rooms" on public.monopoly_rooms
  for all to anon, authenticated using (true) with check (true);

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on table public.accounts to anon, authenticated;
grant select, insert, update, delete on table public.chess_rooms to anon, authenticated;
grant select, insert, update, delete on table public.xiangqi_rooms to anon, authenticated;
grant select, insert, update, delete on table public.monopoly_rooms to anon, authenticated;
grant usage, select on all sequences in schema public to anon, authenticated;
grant execute on function public.cleanup_old_chess_rooms() to anon, authenticated;
grant execute on function public.cleanup_old_xiangqi_rooms() to anon, authenticated;
grant execute on function public.cleanup_old_monopoly_rooms() to anon, authenticated;


-- 6b. Bảng health giữ Supabase Free luôn hoạt động (chỉ 1 dòng id = 1)
create table if not exists public.health (
  id int primary key,
  last_ping timestamptz not null default now()
);

insert into public.health (id, last_ping) values (1, now())
on conflict (id) do nothing;

alter table public.health enable row level security;

drop policy if exists "allow_health_select" on public.health;
create policy "allow_health_select" on public.health
  for select to anon, authenticated using (id = 1);

drop policy if exists "allow_health_update" on public.health;
create policy "allow_health_update" on public.health
  for update to anon, authenticated using (id = 1) with check (id = 1);

revoke all on table public.health from anon, authenticated;
grant select, update (last_ping) on table public.health to anon, authenticated;

-- 7. Ép Supabase API nạp lại schema & quyền mới ngay lập tức
notify pgrst, 'reload schema';
