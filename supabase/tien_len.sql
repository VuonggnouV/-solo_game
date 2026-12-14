-- ============================================================================
-- PlayBox — Tiến Lên Miền Nam (Standalone Idempotent SQL)
-- Chạy độc lập trên Supabase SQL Editor, không ảnh hưởng các game khác.
-- ============================================================================
-- 3c. Tiến Lên Miền Nam (Anti-Cheat: Public Room State + Locked Hands + RPCs)
-- ============================================================================
create table if not exists public.tien_len_rooms (
  room_code text primary key,
  host_id text not null,
  status text not null default 'waiting',
  game_state jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.tien_len_hands (
  room_code text not null references public.tien_len_rooms(room_code) on delete cascade,
  seat_index smallint not null,
  player_id text not null,
  seat_secret text not null,
  cards jsonb not null default '[]'::jsonb,
  primary key (room_code, seat_index)
);

-- Bật Realtime cho tien_len_rooms (KHÔNG bật cho tien_len_hands)
alter table public.tien_len_rooms replica identity full;
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'tien_len_rooms'
  ) then
    alter publication supabase_realtime add table public.tien_len_rooms;
  end if;
end $$;

-- Bảo mật: tien_len_rooms chỉ cho SELECT trực tiếp (mọi thay đổi đi qua RPC security definer)
-- tien_len_hands khóa hoàn toàn quyền đọc/ghi từ anon & authenticated
alter table public.tien_len_rooms enable row level security;
drop policy if exists "allow_select_tien_len_rooms" on public.tien_len_rooms;
create policy "allow_select_tien_len_rooms" on public.tien_len_rooms
  for select to anon, authenticated using (true);

revoke all on table public.tien_len_rooms from anon, authenticated;
grant select on table public.tien_len_rooms to anon, authenticated;

alter table public.tien_len_hands enable row level security;
revoke all on table public.tien_len_hands from anon, authenticated;

-- Dọn phòng Tiến Lên cũ
create or replace function public.cleanup_old_tien_len_rooms()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.tien_len_rooms
  where (status = 'waiting'  and updated_at < now() - interval '15 minutes')
     or (status = 'finished' and updated_at < now() - interval '30 minutes')
     or (status = 'playing'  and updated_at < now() - interval '2 hours');
end;
$$;

-- Helper: Sắp xếp và loại trùng mảng lá bài (0..51)
create or replace function public.tl_normalize_cards(p_cards int[])
returns int[]
language sql
immutable
as $$
  select coalesce(array_agg(distinct c order by c), '{}'::int[])
  from unnest(coalesce(p_cards, '{}'::int[])) as c
  where c between 0 and 51;
$$;

-- Helper: Phân tích tổ hợp bài Tiến Lên Miền Nam
-- Card encoding: 0..51 => rank = card / 4 (0=3..11=A, 12=2), suit = card % 4 (0=♠,1=♣,2=♦,3=♥)
create or replace function public.tl_analyze_combo(p_raw_cards int[])
returns jsonb
language plpgsql
immutable
as $$
declare
  v_cards int[];
  v_len int;
  v_ranks int[];
  v_i int;
  v_ok boolean;
begin
  v_cards := public.tl_normalize_cards(p_raw_cards);
  v_len := coalesce(array_length(v_cards, 1), 0);

  if v_len = 0 or v_len <> coalesce(array_length(p_raw_cards, 1), 0) then
    return jsonb_build_object('valid', false);
  end if;

  select array_agg((c / 4) order by c) into v_ranks from unnest(v_cards) as c;

  -- Rác (1 lá)
  if v_len = 1 then
    return jsonb_build_object(
      'valid', true, 'type', 'single', 'length', 1,
      'highCard', v_cards[1], 'highRank', v_ranks[1]
    );
  end if;

  -- Đôi (2 lá cùng rank)
  if v_len = 2 and v_ranks[1] = v_ranks[2] then
    return jsonb_build_object(
      'valid', true, 'type', 'pair', 'length', 2,
      'highCard', v_cards[2], 'highRank', v_ranks[2]
    );
  end if;

  -- Sám cô (3 lá cùng rank)
  if v_len = 3 and v_ranks[1] = v_ranks[2] and v_ranks[2] = v_ranks[3] then
    return jsonb_build_object(
      'valid', true, 'type', 'triple', 'length', 3,
      'highCard', v_cards[3], 'highRank', v_ranks[3]
    );
  end if;

  -- Tứ quý (4 lá cùng rank)
  if v_len = 4 and v_ranks[1] = v_ranks[2] and v_ranks[2] = v_ranks[3] and v_ranks[3] = v_ranks[4] then
    return jsonb_build_object(
      'valid', true, 'type', 'four_of_a_kind', 'length', 4,
      'highCard', v_cards[4], 'highRank', v_ranks[4]
    );
  end if;

  -- Sảnh (>= 3 lá liên tiếp, không chứa 2)
  if v_len >= 3 and v_ranks[v_len] < 12 then
    v_ok := true;
    for v_i in 2..v_len loop
      if v_ranks[v_i] <> v_ranks[v_i - 1] + 1 then
        v_ok := false;
        exit;
      end if;
    end loop;
    if v_ok then
      return jsonb_build_object(
        'valid', true, 'type', 'straight', 'length', v_len,
        'highCard', v_cards[v_len], 'highRank', v_ranks[v_len]
      );
    end if;
  end if;

  -- 3 đôi thông (6 lá) hoặc 4 đôi thông (8 lá), không chứa 2
  if (v_len = 6 or v_len = 8) and v_ranks[v_len] < 12 then
    v_ok := true;
    for v_i in 1..(v_len / 2) loop
      if v_ranks[v_i * 2 - 1] <> v_ranks[v_i * 2] then
        v_ok := false;
        exit;
      end if;
      if v_i > 1 and v_ranks[v_i * 2 - 1] <> v_ranks[(v_i - 1) * 2 - 1] + 1 then
        v_ok := false;
        exit;
      end if;
    end loop;
    if v_ok then
      return jsonb_build_object(
        'valid', true,
        'type', case when v_len = 6 then 'three_pair_straight' else 'four_pair_straight' end,
        'length', v_len,
        'highCard', v_cards[v_len], 'highRank', v_ranks[v_len]
      );
    end if;
  end if;

  return jsonb_build_object('valid', false);
end;
$$;

-- Helper: Kiểm tra tổ hợp p_play có chặn được p_table theo luật TLMN không
create or replace function public.tl_can_beat(p_play jsonb, p_table jsonb)
returns boolean
language plpgsql
immutable
as $$
declare
  v_pt text;
  v_tt text;
  v_ph int;
  v_th int;
  v_tr int;
begin
  if coalesce((p_play->>'valid')::boolean, false) = false then
    return false;
  end if;

  if p_table is null or p_table = 'null'::jsonb then
    return true;
  end if;

  v_pt := p_play->>'type';
  v_tt := p_table->>'type';
  v_ph := (p_play->>'highCard')::int;
  v_th := (p_table->>'highCard')::int;
  v_tr := (p_table->>'highRank')::int;

  -- Cùng loại (và cùng độ dài với sảnh)
  if v_pt = v_tt then
    if v_pt = 'straight' and (p_play->>'length')::int <> (p_table->>'length')::int then
      return false;
    end if;
    return v_ph > v_th;
  end if;

  -- Chặt 1 cây Heo (2)
  if v_tt = 'single' and v_tr = 12 then
    return v_pt in ('three_pair_straight', 'four_of_a_kind', 'four_pair_straight');
  end if;

  -- Chặt đôi Heo (2)
  if v_tt = 'pair' and v_tr = 12 then
    return v_pt in ('four_of_a_kind', 'four_pair_straight');
  end if;

  -- Chặt 3 đôi thông
  if v_tt = 'three_pair_straight' then
    return v_pt in ('four_of_a_kind', 'four_pair_straight');
  end if;

  -- Chặt Tứ quý
  if v_tt = 'four_of_a_kind' then
    return v_pt = 'four_pair_straight';
  end if;

  return false;
end;
$$;

-- Helper: Tính điểm phạt của 1 bộ bị chặt (Heo / Hàng)
create or replace function public.tl_chop_penalty_points(p_combo jsonb)
returns int
language plpgsql
immutable
as $$
declare
  v_type text := p_combo->>'type';
  v_rank int := (p_combo->>'highRank')::int;
  v_high int := (p_combo->>'highCard')::int;
  v_cards jsonb := p_combo->'cards';
  v_pts int := 0;
  v_c int;
begin
  if v_type = 'single' and v_rank = 12 then
    -- 2♠(48), 2♣(49) = Heo đen (10); 2♦(50), 2♥(51) = Heo đỏ (20)
    return case when (v_high % 4) >= 2 then 20 else 10 end;
  elsif v_type = 'pair' and v_rank = 12 then
    for v_c in select (value)::int from jsonb_array_elements_text(v_cards) loop
      v_pts := v_pts + case when (v_c % 4) >= 2 then 20 else 10 end;
    end loop;
    return v_pts;
  elsif v_type = 'three_pair_straight' then
    return 20;
  elsif v_type = 'four_of_a_kind' then
    return 30;
  elsif v_type = 'four_pair_straight' then
    return 40;
  end if;
  return 0;
end;
$$;

-- Helper: Kiểm tra Tới Trắng
create or replace function public.tl_check_instant_win(p_cards int[], p_is_first_round boolean)
returns text
language plpgsql
immutable
as $$
declare
  v_counts int[] := array_fill(0, array[13]);
  v_c int;
  v_r int;
  v_pairs int := 0;
  v_consec_pairs int := 0;
  v_max_consec_pairs int := 0;
  v_has_all_12 boolean := true;
begin
  if coalesce(array_length(p_cards, 1), 0) < 13 then
    return null;
  end if;

  foreach v_c in array p_cards loop
    v_r := (v_c / 4) + 1; -- 1..13 (1=3 .. 12=A, 13=2)
    v_counts[v_r] := v_counts[v_r] + 1;
  end loop;

  -- Tứ quý 2
  if v_counts[13] = 4 then
    return 'Tứ quý 2';
  end if;

  -- Sảnh rồng (3 -> A)
  for v_r in 1..12 loop
    if v_counts[v_r] = 0 then
      v_has_all_12 := false;
    end if;
    v_pairs := v_pairs + (v_counts[v_r] / 2);
    if v_counts[v_r] >= 2 then
      v_consec_pairs := v_consec_pairs + 1;
      if v_consec_pairs > v_max_consec_pairs then
        v_max_consec_pairs := v_consec_pairs;
      end if;
    else
      v_consec_pairs := 0;
    end if;
  end loop;
  v_pairs := v_pairs + (v_counts[13] / 2);

  if v_has_all_12 then
    return 'Sảnh rồng (3→A)';
  end if;

  if v_max_consec_pairs >= 5 then
    return '5 đôi thông';
  end if;

  if v_pairs >= 6 then
    return '6 đôi';
  end if;

  -- Ván đầu tiên: Tứ quý 3 hoặc 3 đôi thông có 3♠
  if p_is_first_round then
    if v_counts[1] = 4 then
      return 'Tứ quý 3';
    end if;
    if (0 = any(p_cards)) and v_counts[1] >= 2 and v_counts[2] >= 2 and v_counts[3] >= 2 then
      return '3 đôi thông có 3♠';
    end if;
  end if;

  return null;
end;
$$;

-- Helper: Tính điểm thối cuối ván cho 1 tay bài
create or replace function public.tl_calc_dead_wood(p_cards int[])
returns jsonb
language plpgsql
immutable
as $$
declare
  v_counts int[] := array_fill(0, array[13]);
  v_c int;
  v_r int;
  v_pts int := 0;
  v_notes text[] := '{}'::text[];
  v_consec int := 0;
  v_max_consec int := 0;
begin
  if coalesce(array_length(p_cards, 1), 0) = 0 then
    return jsonb_build_object('points', 0, 'notes', '[]'::jsonb);
  end if;

  foreach v_c in array p_cards loop
    v_r := (v_c / 4) + 1;
    v_counts[v_r] := v_counts[v_r] + 1;
    if v_r = 13 then
      if (v_c % 4) >= 2 then
        v_pts := v_pts + 20;
        v_notes := array_append(v_notes, 'Thối Heo đỏ (-20)');
      else
        v_pts := v_pts + 10;
        v_notes := array_append(v_notes, 'Thối Heo đen (-10)');
      end if;
    end if;
  end loop;

  -- Tứ quý (không tính 2 vì đã tính Heo)
  for v_r in 1..12 loop
    if v_counts[v_r] = 4 then
      v_pts := v_pts + 30;
      v_notes := array_append(v_notes, 'Thối Tứ quý (-30)');
    end if;
    if v_counts[v_r] >= 2 then
      v_consec := v_consec + 1;
      if v_consec > v_max_consec then
        v_max_consec := v_consec;
      end if;
    else
      v_consec := 0;
    end if;
  end loop;

  if v_max_consec >= 4 then
    v_pts := v_pts + 40;
    v_notes := array_append(v_notes, 'Thối 4 đôi thông (-40)');
  elsif v_max_consec = 3 then
    v_pts := v_pts + 20;
    v_notes := array_append(v_notes, 'Thối 3 đôi thông (-20)');
  end if;

  if array_length(p_cards, 1) = 13 then
    v_pts := v_pts + 20;
    v_notes := array_append(v_notes, 'Cóng 13 lá (-20)');
  end if;

  return jsonb_build_object('points', v_pts, 'notes', to_jsonb(v_notes));
end;
$$;

-- Helper: Bot AI chọn tổ hợp đánh (trả về NULL nếu Bỏ lượt)
create or replace function public.tl_bot_choose_cards(
  p_hand int[],
  p_table jsonb,
  p_must_3s boolean
)
returns int[]
language plpgsql
immutable
as $$
declare
  v_hand int[] := public.tl_normalize_cards(p_hand);
  v_len int := coalesce(array_length(v_hand, 1), 0);
  v_r int;
  v_r2 int;
  v_c int;
  v_group int[];
  v_cand int[];
  v_best_straight int[] := '{}'::int[];
  v_run int[];
  v_t_type text;
  v_t_len int;
  v_t_high int;
  v_t_rank int;
  v_k int;
  v_pair_run int[];
  v_pair_cnt int;
  v_sub int[];
begin
  if v_len = 0 then
    return null;
  end if;

  -- Nếu đang nắm cái (vòng mới)
  if p_table is null or p_table = 'null'::jsonb then
    if p_must_3s then
      -- Ưu tiên sảnh dài nhất bắt đầu từ 3♠ (lá 0)
      v_run := array[0];
      for v_r in 1..11 loop
        select min(c) into v_c from unnest(v_hand) as c where (c / 4) = v_r;
        if v_c is not null then
          v_run := array_append(v_run, v_c);
        else
          exit;
        end if;
      end loop;
      if array_length(v_run, 1) >= 3 then
        return v_run;
      end if;

      -- Đôi hoặc sám có 3♠
      select array_agg(c order by c) into v_group from unnest(v_hand) as c where (c / 4) = 0;
      if coalesce(array_length(v_group, 1), 0) >= 2 then
        return v_group;
      end if;
      return array[0];
    end if;

    -- Đánh tự do: thử đánh hết bài nếu cả tay là 1 tổ hợp hợp lệ
    if (public.tl_analyze_combo(v_hand)->>'valid')::boolean then
      return v_hand;
    end if;

    -- Tìm sảnh dài nhất (rank 0..11)
    for v_r in 0..9 loop
      select min(c) into v_c from unnest(v_hand) as c where (c / 4) = v_r;
      if v_c is null then continue; end if;
      v_run := array[v_c];
      for v_r2 in (v_r + 1)..11 loop
        select min(c) into v_c from unnest(v_hand) as c where (c / 4) = v_r2;
        if v_c is not null then
          v_run := array_append(v_run, v_c);
        else
          exit;
        end if;
      end loop;
      if coalesce(array_length(v_run, 1), 0) >= 3
         and coalesce(array_length(v_run, 1), 0) > coalesce(array_length(v_best_straight, 1), 0) then
        v_best_straight := v_run;
      end if;
    end loop;
    if coalesce(array_length(v_best_straight, 1), 0) >= 3 then
      return v_best_straight;
    end if;

    -- Tìm sám cô nhỏ nhất (không phải 2)
    for v_r in 0..11 loop
      select array_agg(c order by c) into v_group from unnest(v_hand) as c where (c / 4) = v_r;
      if coalesce(array_length(v_group, 1), 0) = 3 then
        return v_group;
      end if;
    end loop;

    -- Tìm đôi nhỏ nhất (không phải 2)
    for v_r in 0..11 loop
      select array_agg(c order by c) into v_group from unnest(v_hand) as c where (c / 4) = v_r;
      if coalesce(array_length(v_group, 1), 0) = 2 then
        return v_group;
      end if;
    end loop;

    -- Đánh lá nhỏ nhất
    return array[v_hand[1]];
  end if;

  -- Chặn bài trên bàn
  v_t_type := p_table->>'type';
  v_t_len := (p_table->>'length')::int;
  v_t_high := (p_table->>'highCard')::int;
  v_t_rank := (p_table->>'highRank')::int;

  if v_t_type = 'single' then
    -- Tìm lá lẻ nhỏ nhất lớn hơn v_t_high
    select min(c) into v_c from unnest(v_hand) as c where c > v_t_high;
    if v_c is not null then
      return array[v_c];
    end if;
  elsif v_t_type = 'pair' then
    for v_r in v_t_rank..12 loop
      select array_agg(c order by c) into v_group from unnest(v_hand) as c where (c / 4) = v_r;
      if coalesce(array_length(v_group, 1), 0) >= 2 then
        -- Nếu cùng rank, lấy lá lớn nhất kèm 1 lá nhỏ hơn sao cho highCard > v_t_high
        if v_r = v_t_rank then
          if v_group[array_length(v_group, 1)] > v_t_high then
            return array[v_group[1], v_group[array_length(v_group, 1)]];
          end if;
        else
          return array[v_group[1], v_group[2]];
        end if;
      end if;
    end loop;
  elsif v_t_type = 'triple' then
    for v_r in (v_t_rank + 1)..12 loop
      select array_agg(c order by c) into v_group from unnest(v_hand) as c where (c / 4) = v_r;
      if coalesce(array_length(v_group, 1), 0) >= 3 then
        return array[v_group[1], v_group[2], v_group[3]];
      end if;
    end loop;
  elsif v_t_type = 'straight' then
    for v_r in 0..(12 - v_t_len) loop
      if (v_r + v_t_len - 1) < v_t_rank then continue; end if;
      v_run := '{}'::int[];
      for v_k in 0..(v_t_len - 1) loop
        if v_k = v_t_len - 1 and (v_r + v_k) = v_t_rank then
          select min(c) into v_c from unnest(v_hand) as c where (c / 4) = (v_r + v_k) and c > v_t_high;
        else
          select min(c) into v_c from unnest(v_hand) as c where (c / 4) = (v_r + v_k);
        end if;
        if v_c is null then
          v_run := '{}'::int[];
          exit;
        end if;
        v_run := array_append(v_run, v_c);
      end loop;
      if coalesce(array_length(v_run, 1), 0) = v_t_len then
        return v_run;
      end if;
    end loop;
  end if;

  -- Thử chặt bằng Hàng (3 đôi thông / Tứ quý / 4 đôi thông) nếu bàn là Heo hoặc Hàng
  if (v_t_type in ('single', 'pair') and v_t_rank = 12)
     or v_t_type in ('three_pair_straight', 'four_of_a_kind', 'four_pair_straight') then

    -- 3 đôi thông (chặt 1 cây 2 hoặc 3 đôi thông nhỏ hơn)
    if (v_t_type = 'single' and v_t_rank = 12) or v_t_type = 'three_pair_straight' then
      for v_r in 0..9 loop
        v_pair_run := '{}'::int[];
        v_pair_cnt := 0;
        for v_k in 0..2 loop
          select array_agg(c order by c) into v_sub from unnest(v_hand) as c where (c / 4) = (v_r + v_k);
          if coalesce(array_length(v_sub, 1), 0) >= 2 then
            v_pair_run := v_pair_run || array[v_sub[1], v_sub[2]];
            v_pair_cnt := v_pair_cnt + 1;
          else
            exit;
          end if;
        end loop;
        if v_pair_cnt = 3 and public.tl_can_beat(public.tl_analyze_combo(v_pair_run), p_table) then
          return v_pair_run;
        end if;
      end loop;
    end if;

    -- Tứ quý
    for v_r in 0..12 loop
      select array_agg(c order by c) into v_group from unnest(v_hand) as c where (c / 4) = v_r;
      if coalesce(array_length(v_group, 1), 0) = 4
         and public.tl_can_beat(public.tl_analyze_combo(v_group), p_table) then
        return v_group;
      end if;
    end loop;

    -- 4 đôi thông
    for v_r in 0..8 loop
      v_pair_run := '{}'::int[];
      v_pair_cnt := 0;
      for v_k in 0..3 loop
        select array_agg(c order by c) into v_sub from unnest(v_hand) as c where (c / 4) = (v_r + v_k);
        if coalesce(array_length(v_sub, 1), 0) >= 2 then
          v_pair_run := v_pair_run || array[v_sub[1], v_sub[2]];
          v_pair_cnt := v_pair_cnt + 1;
        else
          exit;
        end if;
      end loop;
      if v_pair_cnt = 4 and public.tl_can_beat(public.tl_analyze_combo(v_pair_run), p_table) then
        return v_pair_run;
      end if;
    end loop;
  end if;

  return null;
end;
$$;

-- Helper nội bộ: Kết thúc ván, tính điểm Nhất-Nhì-Ba-Bét + Thối/Cóng và mở bài cuối ván
create or replace function public.tl_finalize_round(p_room_code text, p_state jsonb, p_reason text default 'normal')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_seats jsonb := p_state->'seats';
  v_finish_order jsonb := coalesce(p_state->'finishOrder', '[]'::jsonb);
  v_active_count int := 0;
  v_i int;
  v_seat jsonb;
  v_s_idx int;
  v_rank_scores int[];
  v_first_seat int;
  v_revealed jsonb := '{}'::jsonb;
  v_hand_cards int[];
  v_dead jsonb;
  v_dead_pts int;
  v_total_bonus_for_first int := 0;
  v_new_seats jsonb := '[]'::jsonb;
  v_rank int;
  v_delta int;
  v_notes jsonb;
begin
  -- Đếm số ghế có người chơi & bổ sung người chưa về vào cuối finishOrder
  for v_i in 0..3 loop
    v_seat := v_seats->v_i;
    if v_seat->>'playerId' is not null then
      v_active_count := v_active_count + 1;
      if (v_seat->>'finishRank') is null then
        v_finish_order := v_finish_order || to_jsonb(v_i);
      end if;
    end if;
  end loop;

  if v_active_count = 4 then
    v_rank_scores := array[20, 10, -10, -20];
  elsif v_active_count = 3 then
    v_rank_scores := array[20, 0, -20];
  else
    v_rank_scores := array[20, -20];
  end if;

  v_first_seat := (v_finish_order->>0)::int;

  -- Đọc toàn bộ bài còn lại từ tien_len_hands để lộ cuối ván & tính thối/cóng
  for v_i in 0..3 loop
    v_seat := v_seats->v_i;
    if v_seat->>'playerId' is null then
      v_new_seats := v_new_seats || jsonb_build_array(v_seat);
      continue;
    end if;

    select coalesce(array_agg((value)::int order by (value)::int), '{}'::int[])
    into v_hand_cards
    from public.tien_len_hands h,
         lateral jsonb_array_elements_text(h.cards)
    where h.room_code = p_room_code and h.seat_index = v_i;

    v_revealed := jsonb_set(v_revealed, array[v_i::text], to_jsonb(coalesce(v_hand_cards, '{}'::int[])));

    -- Tìm thứ hạng (1-based)
    v_rank := null;
    for v_s_idx in 0..(jsonb_array_length(v_finish_order) - 1) loop
      if (v_finish_order->>v_s_idx)::int = v_i then
        v_rank := v_s_idx + 1;
        exit;
      end if;
    end loop;

    v_delta := coalesce((v_seat->>'roundChopDelta')::int, 0);
    v_notes := coalesce(v_seat->'penaltyNotes', '[]'::jsonb);

    if p_reason = 'instant_win' then
      if v_i = v_first_seat then
        v_delta := v_delta + 40 * (v_active_count - 1);
      else
        v_delta := v_delta - 40;
      end if;
    else
      v_delta := v_delta + v_rank_scores[v_rank];
      -- Tính thối/cóng cho người còn bài (người Bét)
      if coalesce(array_length(v_hand_cards, 1), 0) > 0 then
        v_dead := public.tl_calc_dead_wood(v_hand_cards);
        v_dead_pts := (v_dead->>'points')::int;
        if v_dead_pts > 0 then
          v_delta := v_delta - v_dead_pts;
          v_total_bonus_for_first := v_total_bonus_for_first + v_dead_pts;
          v_notes := v_notes || (v_dead->'notes');
        end if;
      end if;
    end if;

    v_seat := v_seat
      || jsonb_build_object(
        'finishRank', v_rank,
        'lastDelta', v_delta,
        'score', coalesce((v_seat->>'score')::int, 0) + v_delta,
        'penaltyNotes', v_notes
      );
    v_new_seats := v_new_seats || jsonb_build_array(v_seat);
  end loop;

  -- Cộng tiền thưởng thối/cóng cho người về Nhất
  if v_total_bonus_for_first > 0 and v_first_seat is not null then
    v_seat := v_new_seats->v_first_seat;
    v_seat := v_seat || jsonb_build_object(
      'lastDelta', (v_seat->>'lastDelta')::int + v_total_bonus_for_first,
      'score', (v_seat->>'score')::int + v_total_bonus_for_first,
      'penaltyNotes', coalesce(v_seat->'penaltyNotes', '[]'::jsonb)
        || to_jsonb('Ăn thối/cóng (+' || v_total_bonus_for_first || ')')
    );
    v_new_seats := jsonb_set(v_new_seats, array[v_first_seat::text], v_seat);
  end if;

  return p_state || jsonb_build_object(
    'seats', v_new_seats,
    'finishOrder', v_finish_order,
    'revealedHands', v_revealed,
    'lastWinnerSeat', v_first_seat,
    'turnSeat', null,
    'tablePlay', null,
    'chopChain', '[]'::jsonb
  );
end;
$$;

-- Helper nội bộ: Xử lý thực thi nước đi cho 1 ghế (dùng chung cho người chơi & Bot)
create or replace function public.tl_apply_move_internal(
  p_room_code text,
  p_seat_index int,
  p_cards int[],
  p_is_pass boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_room public.tien_len_rooms%rowtype;
  v_state jsonb;
  v_seats jsonb;
  v_seat jsonb;
  v_hand int[];
  v_new_hand int[];
  v_cards int[];
  v_combo jsonb;
  v_table jsonb;
  v_must_3s boolean;
  v_chop_chain jsonb;
  v_action_log jsonb;
  v_finish_order jsonb;
  v_next_seat int;
  v_i int;
  v_idx int;
  v_active_unpassed int := 0;
  v_unfinished_count int := 0;
  v_last_played_seat int;
  v_chop_pts int;
  v_prev_seat int;
  v_prev_name text;
  v_cur_name text;
  v_event_text text;
  v_banner jsonb := null;
  v_status text := 'playing';
begin
  select * into v_room from public.tien_len_rooms where room_code = p_room_code for update;
  if not found or v_room.status <> 'playing' then
    return jsonb_build_object('ok', false, 'error', 'Ván đấu không ở trạng thái đang chơi.');
  end if;

  v_state := v_room.game_state;
  if (v_state->>'turnSeat')::int <> p_seat_index then
    return jsonb_build_object('ok', false, 'error', 'Chưa đến lượt của bạn.');
  end if;

  v_seats := v_state->'seats';
  v_seat := v_seats->p_seat_index;
  v_cur_name := v_seat->>'name';
  v_table := v_state->'tablePlay';
  if v_table = 'null'::jsonb then v_table := null; end if;
  v_must_3s := coalesce((v_state->>'mustInclude3S')::boolean, false);
  v_chop_chain := coalesce(v_state->'chopChain', '[]'::jsonb);
  v_action_log := coalesce(v_state->'actionLog', '[]'::jsonb);
  v_finish_order := coalesce(v_state->'finishOrder', '[]'::jsonb);
  v_last_played_seat := (v_state->>'lastPlayedSeat')::int;

  if p_is_pass then
    if v_table is null then
      return jsonb_build_object('ok', false, 'error', 'Bạn đang nắm cái, không thể bỏ lượt.');
    end if;

    v_seat := v_seat || jsonb_build_object('hasPassed', true);
    v_seats := jsonb_set(v_seats, array[p_seat_index::text], v_seat);
    v_action_log := (v_action_log || jsonb_build_array(v_cur_name || ' bỏ lượt'));

    -- Kiểm tra xem còn ai chưa bỏ lượt (và chưa về) ngoài lastPlayedSeat không
    v_next_seat := null;
    for v_i in 1..4 loop
      v_idx := (p_seat_index + v_i) % 4;
      if (v_seats->v_idx->>'playerId') is not null
         and (v_seats->v_idx->>'finishRank') is null
         and coalesce((v_seats->v_idx->>'hasPassed')::boolean, false) = false then
        v_active_unpassed := v_active_unpassed + 1;
        if v_next_seat is null then
          v_next_seat := v_idx;
        end if;
      end if;
    end loop;

    -- Trường hợp vòng kết thúc:
    -- 1) lastPlayedSeat chưa về và chỉ còn duy nhất mình họ chưa bỏ lượt
    -- 2) lastPlayedSeat đã về và tất cả người còn lại đều đã bỏ lượt -> Hưởng sái!
    if (v_active_unpassed = 1 and v_next_seat = v_last_played_seat) or v_active_unpassed = 0 then
      -- Reset hasPassed cho tất cả ghế
      for v_i in 0..3 loop
        v_seats := jsonb_set(v_seats, array[v_i::text, 'hasPassed'], 'false'::jsonb);
      end loop;

      -- Nếu lastPlayedSeat đã về => Hưởng sái cho người chưa về kế tiếp sau lastPlayedSeat
      if (v_seats->v_last_played_seat->>'finishRank') is not null then
        v_next_seat := null;
        for v_i in 1..4 loop
          v_idx := (v_last_played_seat + v_i) % 4;
          if (v_seats->v_idx->>'playerId') is not null
             and (v_seats->v_idx->>'finishRank') is null then
            v_next_seat := v_idx;
            exit;
          end if;
        end loop;
        v_action_log := v_action_log || jsonb_build_array((v_seats->v_next_seat->>'name') || ' hưởng sái — mở vòng mới!');
      else
        v_next_seat := v_last_played_seat;
      end if;

      v_table := null;
      v_chop_chain := '[]'::jsonb;
    end if;

  else
    -- ĐÁNH BÀI
    v_cards := public.tl_normalize_cards(p_cards);
    if coalesce(array_length(v_cards, 1), 0) = 0 then
      return jsonb_build_object('ok', false, 'error', 'Hãy chọn ít nhất 1 lá bài.');
    end if;

    -- Đọc bài thật của ghế từ tien_len_hands
    select coalesce(array_agg((value)::int order by (value)::int), '{}'::int[])
    into v_hand
    from public.tien_len_hands h,
         lateral jsonb_array_elements_text(h.cards)
    where h.room_code = p_room_code and h.seat_index = p_seat_index;

    -- Kiểm tra tất cả lá đánh có trong tay bài không
    if not (v_cards <@ v_hand) then
      return jsonb_build_object('ok', false, 'error', 'Bài không hợp lệ hoặc không có trên tay bạn.');
    end if;

    if v_must_3s and not (0 = any(v_cards)) then
      return jsonb_build_object('ok', false, 'error', 'Lượt đầu ván 1 bắt buộc phải đánh tổ hợp chứa 3♠.');
    end if;

    v_combo := public.tl_analyze_combo(v_cards);
    if not public.tl_can_beat(v_combo, v_table) then
      return jsonb_build_object('ok', false, 'error', 'Tổ hợp bài không hợp lệ hoặc nhỏ hơn bài trên bàn.');
    end if;

    -- Trừ bài khỏi tien_len_hands
    select coalesce(array_agg(c order by c), '{}'::int[])
    into v_new_hand
    from unnest(v_hand) as c
    where not (c = any(v_cards));

    update public.tien_len_hands
    set cards = to_jsonb(v_new_hand)
    where room_code = p_room_code and seat_index = p_seat_index;

    -- Kiểm tra sự kiện CHẶT HEO / CHẶT HÀNG / CHẶT CHỒNG
    if v_table is not null then
      v_chop_pts := public.tl_chop_penalty_points(v_table);
      if v_chop_pts > 0 and (v_combo->>'type') in ('three_pair_straight', 'four_of_a_kind', 'four_pair_straight') then
        v_prev_seat := (v_table->>'seatIndex')::int;
        v_prev_name := v_seats->v_prev_seat->>'name';

        -- Cộng dồn chuỗi chặt chồng (nếu có)
        if jsonb_array_length(v_chop_chain) > 0 then
          -- Hoàn lại điểm chặt trước đó cho người bị chặt đè
          declare
            v_prev_entry jsonb := v_chop_chain->(jsonb_array_length(v_chop_chain) - 1);
            v_old_victim int := (v_prev_entry->>'victimSeat')::int;
            v_old_chopper int := (v_prev_entry->>'chopperSeat')::int;
            v_old_pts int := (v_prev_entry->>'points')::int;
          begin
            v_seats := jsonb_set(v_seats, array[v_old_victim::text, 'roundChopDelta'],
              to_jsonb(coalesce((v_seats->v_old_victim->>'roundChopDelta')::int, 0) + v_old_pts));
            v_seats := jsonb_set(v_seats, array[v_old_chopper::text, 'roundChopDelta'],
              to_jsonb(coalesce((v_seats->v_old_chopper->>'roundChopDelta')::int, 0) - v_old_pts));
            v_chop_pts := v_chop_pts + v_old_pts;
          end;
        end if;

        v_seats := jsonb_set(v_seats, array[v_prev_seat::text, 'roundChopDelta'],
          to_jsonb(coalesce((v_seats->v_prev_seat->>'roundChopDelta')::int, 0) - v_chop_pts));
        v_seats := jsonb_set(v_seats, array[p_seat_index::text, 'roundChopDelta'],
          to_jsonb(coalesce((v_seats->p_seat_index->>'roundChopDelta')::int, 0) + v_chop_pts));

        v_chop_chain := v_chop_chain || jsonb_build_array(jsonb_build_object(
          'chopperSeat', p_seat_index, 'victimSeat', v_prev_seat, 'points', v_chop_pts
        ));

        v_event_text := v_cur_name || ' CHẶT ' || v_prev_name || ' (+' || v_chop_pts || ' điểm)!';
        v_action_log := v_action_log || jsonb_build_array(v_event_text);
        v_banner := jsonb_build_object(
          'type', 'chop',
          'title', case when jsonb_array_length(v_chop_chain) > 1 then 'CHẶT CHỒNG!' else 'CHẶT HEO / HÀNG!' end,
          'subtitle', v_event_text,
          'at', extract(epoch from now()) * 1000
        );
      end if;
    end if;

    -- Cập nhật bài trên bàn
    v_table := v_combo || jsonb_build_object('seatIndex', p_seat_index, 'cards', to_jsonb(v_cards));
    v_last_played_seat := p_seat_index;
    v_must_3s := false;

    v_seat := v_seats->p_seat_index || jsonb_build_object('cardCount', coalesce(array_length(v_new_hand, 1), 0));

    -- Nếu vừa đánh hết bài
    if coalesce(array_length(v_new_hand, 1), 0) = 0 then
      v_finish_order := v_finish_order || to_jsonb(p_seat_index);
      v_seat := v_seat || jsonb_build_object('finishRank', jsonb_array_length(v_finish_order));
      v_action_log := v_action_log || jsonb_build_array(
        v_cur_name || ' về hạng #' || jsonb_array_length(v_finish_order) || '!'
      );
      if jsonb_array_length(v_finish_order) = 1 then
        v_banner := jsonb_build_object(
          'type', 'win',
          'title', v_cur_name || ' VỀ NHẤT!',
          'subtitle', 'Ván đấu tiếp tục phân định Nhì – Ba – Bét',
          'at', extract(epoch from now()) * 1000
        );
      end if;
    end if;

    v_seats := jsonb_set(v_seats, array[p_seat_index::text], v_seat);

    -- Đếm số người còn lại chưa về
    for v_i in 0..3 loop
      if (v_seats->v_i->>'playerId') is not null and (v_seats->v_i->>'finishRank') is null then
        v_unfinished_count := v_unfinished_count + 1;
      end if;
    end loop;

    if v_unfinished_count <= 1 then
      v_state := v_state || jsonb_build_object(
        'seats', v_seats,
        'finishOrder', v_finish_order,
        'actionLog', (select coalesce(jsonb_agg(x), '[]'::jsonb) from (
          select value as x from jsonb_array_elements(v_action_log) with ordinality t(value, ord)
          order by ord desc limit 10
        ) sub)
      );
      v_state := public.tl_finalize_round(p_room_code, v_state, 'normal');
      update public.tien_len_rooms
      set status = 'finished', game_state = v_state, updated_at = now()
      where room_code = p_room_code;
      return jsonb_build_object('ok', true, 'finished', true);
    end if;

    -- Tìm người đi tiếp theo (chưa về & chưa bỏ lượt)
    v_next_seat := null;
    for v_i in 1..4 loop
      v_idx := (p_seat_index + v_i) % 4;
      if (v_seats->v_idx->>'playerId') is not null
         and (v_seats->v_idx->>'finishRank') is null
         and coalesce((v_seats->v_idx->>'hasPassed')::boolean, false) = false then
        v_next_seat := v_idx;
        exit;
      end if;
    end loop;

    -- Nếu không còn ai chưa bỏ lượt (VD vừa về nhất khi tất cả đối thủ đã bỏ lượt trước đó)
    if v_next_seat is null or v_next_seat = p_seat_index then
      for v_i in 0..3 loop
        v_seats := jsonb_set(v_seats, array[v_i::text, 'hasPassed'], 'false'::jsonb);
      end loop;
      if (v_seats->p_seat_index->>'finishRank') is not null then
        for v_i in 1..4 loop
          v_idx := (p_seat_index + v_i) % 4;
          if (v_seats->v_idx->>'playerId') is not null and (v_seats->v_idx->>'finishRank') is null then
            v_next_seat := v_idx;
            exit;
          end if;
        end loop;
      else
        v_next_seat := p_seat_index;
      end if;
      v_table := null;
      v_chop_chain := '[]'::jsonb;
    end if;
  end if;

  -- Giữ tối đa 10 log gần nhất (theo thứ tự cũ -> mới)
  select coalesce(jsonb_agg(x order by ord), '[]'::jsonb)
  into v_action_log
  from (
    select value as x, ord
    from jsonb_array_elements(v_action_log) with ordinality t(value, ord)
    order by ord desc
    limit 10
  ) sub;

  v_state := v_state || jsonb_build_object(
    'seats', v_seats,
    'turnSeat', v_next_seat,
    'turnStartedAt', extract(epoch from now()) * 1000,
    'tablePlay', coalesce(v_table, 'null'::jsonb),
    'lastPlayedSeat', v_last_played_seat,
    'mustInclude3S', v_must_3s,
    'chopChain', v_chop_chain,
    'finishOrder', v_finish_order,
    'actionLog', v_action_log,
    'banner', coalesce(v_banner, v_state->'banner')
  );

  update public.tien_len_rooms
  set status = v_status, game_state = v_state, updated_at = now()
  where room_code = p_room_code;

  return jsonb_build_object('ok', true, 'finished', false);
end;
$$;

-- RPC 1: Tạo phòng Tiến Lên mới
create or replace function public.tl_create_room(
  p_player_id text,
  p_player_name text,
  p_is_guest boolean default true,
  p_turn_seconds int default 25,
  p_enable_instant_win boolean default true,
  p_fill_bots boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_code text;
  v_secret text := replace(gen_random_uuid()::text, '-', '');
  v_seats jsonb;
  v_state jsonb;
  v_i int;
  v_bot_names text[] := array['Bot Tí', 'Bot Sửu', 'Bot Dần'];
  v_turn_sec int := greatest(10, least(60, coalesce(p_turn_seconds, 25)));
begin
  perform public.cleanup_old_tien_len_rooms();

  -- Sinh mã phòng 6 ký tự không trùng
  loop
    v_code := '';
    for v_i in 1..6 loop
      v_code := v_code || substr(v_alphabet, 1 + floor(random() * length(v_alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from public.tien_len_rooms where room_code = v_code);
  end loop;

  v_seats := jsonb_build_array(
    jsonb_build_object(
      'seatIndex', 0, 'playerId', p_player_id, 'name', left(trim(p_player_name), 40),
      'isGuest', p_is_guest, 'isBot', false, 'cardCount', 0, 'hasPassed', false,
      'finishRank', null, 'score', 0, 'lastDelta', 0, 'roundChopDelta', 0, 'penaltyNotes', '[]'::jsonb
    ),
    jsonb_build_object(
      'seatIndex', 1, 'playerId', case when p_fill_bots then 'bot-1-' || v_code else null end,
      'name', case when p_fill_bots then v_bot_names[1] else null end,
      'isGuest', false, 'isBot', p_fill_bots, 'cardCount', 0, 'hasPassed', false,
      'finishRank', null, 'score', 0, 'lastDelta', 0, 'roundChopDelta', 0, 'penaltyNotes', '[]'::jsonb
    ),
    jsonb_build_object(
      'seatIndex', 2, 'playerId', case when p_fill_bots then 'bot-2-' || v_code else null end,
      'name', case when p_fill_bots then v_bot_names[2] else null end,
      'isGuest', false, 'isBot', p_fill_bots, 'cardCount', 0, 'hasPassed', false,
      'finishRank', null, 'score', 0, 'lastDelta', 0, 'roundChopDelta', 0, 'penaltyNotes', '[]'::jsonb
    ),
    jsonb_build_object(
      'seatIndex', 3, 'playerId', case when p_fill_bots then 'bot-3-' || v_code else null end,
      'name', case when p_fill_bots then v_bot_names[3] else null end,
      'isGuest', false, 'isBot', p_fill_bots, 'cardCount', 0, 'hasPassed', false,
      'finishRank', null, 'score', 0, 'lastDelta', 0, 'roundChopDelta', 0, 'penaltyNotes', '[]'::jsonb
    )
  );

  v_state := jsonb_build_object(
    'roundNumber', 0,
    'config', jsonb_build_object('turnSeconds', v_turn_sec, 'enableInstantWin', p_enable_instant_win),
    'seats', v_seats,
    'turnSeat', null,
    'turnStartedAt', null,
    'tablePlay', null,
    'lastPlayedSeat', null,
    'mustInclude3S', false,
    'chopChain', '[]'::jsonb,
    'finishOrder', '[]'::jsonb,
    'lastWinnerSeat', null,
    'revealedHands', '{}'::jsonb,
    'actionLog', jsonb_build_array(left(trim(p_player_name), 40) || ' đã tạo phòng.'),
    'banner', null
  );

  insert into public.tien_len_rooms (room_code, host_id, status, game_state, updated_at)
  values (v_code, p_player_id, 'waiting', v_state, now());

  insert into public.tien_len_hands (room_code, seat_index, player_id, seat_secret, cards)
  values (v_code, 0, p_player_id, v_secret, '[]'::jsonb);

  if p_fill_bots then
    for v_i in 1..3 loop
      insert into public.tien_len_hands (room_code, seat_index, player_id, seat_secret, cards)
      values (v_code, v_i, 'bot-' || v_i || '-' || v_code, replace(gen_random_uuid()::text, '-', ''), '[]'::jsonb);
    end loop;
  end if;

  return jsonb_build_object('ok', true, 'roomCode', v_code, 'seatIndex', 0, 'seatSecret', v_secret);
end;
$$;

-- RPC 2: Ngồi vào ghế (hoặc reconnect ghế cũ)
create or replace function public.tl_join_seat(
  p_room_code text,
  p_player_id text,
  p_player_name text,
  p_is_guest boolean default true,
  p_seat_index int default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text := upper(trim(p_room_code));
  v_room public.tien_len_rooms%rowtype;
  v_seats jsonb;
  v_i int;
  v_target int := null;
  v_secret text;
  v_seat jsonb;
begin
  select * into v_room from public.tien_len_rooms where room_code = v_code for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Không tìm thấy phòng ' || v_code || '.');
  end if;

  v_seats := v_room.game_state->'seats';

  -- Kiểm tra nếu người chơi đã có ghế sẵn (reconnect / F5)
  for v_i in 0..3 loop
    if v_seats->v_i->>'playerId' = p_player_id then
      select seat_secret into v_secret
      from public.tien_len_hands
      where room_code = v_code and seat_index = v_i;
      -- Nếu trước đó bị chuyển sang Bot do thoát giữa chừng, khôi phục quyền người chơi
      v_seats := jsonb_set(v_seats, array[v_i::text, 'isBot'], 'false'::jsonb);
      update public.tien_len_rooms
      set game_state = jsonb_set(game_state, '{seats}', v_seats), updated_at = now()
      where room_code = v_code;
      return jsonb_build_object('ok', true, 'seatIndex', v_i, 'seatSecret', v_secret, 'reconnected', true);
    end if;
  end loop;

  if v_room.status <> 'waiting' then
    return jsonb_build_object('ok', false, 'error', 'Phòng đang chơi — bạn có thể xem với tư cách Khán giả.');
  end if;

  -- Chọn ghế trống
  if p_seat_index is not null and p_seat_index between 0 and 3 then
    if v_seats->p_seat_index->>'playerId' is null then
      v_target := p_seat_index;
    end if;
  else
    for v_i in 0..3 loop
      if v_seats->v_i->>'playerId' is null then
        v_target := v_i;
        exit;
      end if;
    end loop;
  end if;

  if v_target is null then
    return jsonb_build_object('ok', false, 'error', 'Bàn đã đủ 4 người chơi.');
  end if;

  v_secret := replace(gen_random_uuid()::text, '-', '');
  v_seat := jsonb_build_object(
    'seatIndex', v_target, 'playerId', p_player_id, 'name', left(trim(p_player_name), 40),
    'isGuest', p_is_guest, 'isBot', false, 'cardCount', 0, 'hasPassed', false,
    'finishRank', null, 'score', 0, 'lastDelta', 0, 'roundChopDelta', 0, 'penaltyNotes', '[]'::jsonb
  );

  v_seats := jsonb_set(v_seats, array[v_target::text], v_seat);

  insert into public.tien_len_hands (room_code, seat_index, player_id, seat_secret, cards)
  values (v_code, v_target, p_player_id, v_secret, '[]'::jsonb)
  on conflict (room_code, seat_index) do update
  set player_id = excluded.player_id, seat_secret = excluded.seat_secret, cards = '[]'::jsonb;

  update public.tien_len_rooms
  set game_state = jsonb_set(
        jsonb_set(game_state, '{seats}', v_seats),
        '{actionLog}',
        coalesce(game_state->'actionLog', '[]'::jsonb) || jsonb_build_array(left(trim(p_player_name), 40) || ' đã vào bàn.')
      ),
      updated_at = now()
  where room_code = v_code;

  return jsonb_build_object('ok', true, 'seatIndex', v_target, 'seatSecret', v_secret, 'reconnected', false);
end;
$$;

-- RPC 3: Host thêm / gỡ Bot ở ghế trống
create or replace function public.tl_manage_bot(
  p_room_code text,
  p_host_id text,
  p_seat_index int,
  p_action text -- 'add' | 'remove'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text := upper(trim(p_room_code));
  v_room public.tien_len_rooms%rowtype;
  v_seats jsonb;
  v_bot_names text[] := array['Bot Tí', 'Bot Sửu', 'Bot Dần', 'Bot Mão'];
  v_seat jsonb;
begin
  select * into v_room from public.tien_len_rooms where room_code = v_code for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Phòng không tồn tại.');
  end if;
  if v_room.host_id <> p_host_id then
    return jsonb_build_object('ok', false, 'error', 'Chỉ chủ phòng mới được thêm/gỡ Bot.');
  end if;
  if v_room.status = 'playing' then
    return jsonb_build_object('ok', false, 'error', 'Không thể thay đổi Bot khi ván đang diễn ra.');
  end if;
  if p_seat_index not between 0 and 3 then
    return jsonb_build_object('ok', false, 'error', 'Ghế không hợp lệ.');
  end if;

  v_seats := v_room.game_state->'seats';

  if p_action = 'add' then
    if v_seats->p_seat_index->>'playerId' is not null then
      return jsonb_build_object('ok', false, 'error', 'Ghế này đã có người ngồi.');
    end if;
    v_seat := jsonb_build_object(
      'seatIndex', p_seat_index,
      'playerId', 'bot-' || p_seat_index || '-' || v_code,
      'name', v_bot_names[p_seat_index + 1],
      'isGuest', false, 'isBot', true, 'cardCount', 0, 'hasPassed', false,
      'finishRank', null, 'score', 0, 'lastDelta', 0, 'roundChopDelta', 0, 'penaltyNotes', '[]'::jsonb
    );
    v_seats := jsonb_set(v_seats, array[p_seat_index::text], v_seat);
    insert into public.tien_len_hands (room_code, seat_index, player_id, seat_secret, cards)
    values (v_code, p_seat_index, 'bot-' || p_seat_index || '-' || v_code, replace(gen_random_uuid()::text, '-', ''), '[]'::jsonb)
    on conflict (room_code, seat_index) do update
    set player_id = excluded.player_id, seat_secret = excluded.seat_secret, cards = '[]'::jsonb;
  else
    if coalesce((v_seats->p_seat_index->>'isBot')::boolean, false) = false then
      return jsonb_build_object('ok', false, 'error', 'Ghế này không phải Bot.');
    end if;
    v_seat := jsonb_build_object(
      'seatIndex', p_seat_index, 'playerId', null, 'name', null,
      'isGuest', false, 'isBot', false, 'cardCount', 0, 'hasPassed', false,
      'finishRank', null, 'score', 0, 'lastDelta', 0, 'roundChopDelta', 0, 'penaltyNotes', '[]'::jsonb
    );
    v_seats := jsonb_set(v_seats, array[p_seat_index::text], v_seat);
    delete from public.tien_len_hands where room_code = v_code and seat_index = p_seat_index;
  end if;

  update public.tien_len_rooms
  set game_state = jsonb_set(game_state, '{seats}', v_seats), updated_at = now()
  where room_code = v_code;

  return jsonb_build_object('ok', true);
end;
$$;

-- RPC 4: Rời ghế (nếu đang chơi thì chuyển ghế sang Bot tự đánh thay)
create or replace function public.tl_leave_seat(
  p_room_code text,
  p_player_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text := upper(trim(p_room_code));
  v_room public.tien_len_rooms%rowtype;
  v_seats jsonb;
  v_i int;
  v_seat_idx int := null;
  v_new_host text := null;
begin
  select * into v_room from public.tien_len_rooms where room_code = v_code for update;
  if not found then
    return jsonb_build_object('ok', true);
  end if;

  v_seats := v_room.game_state->'seats';
  for v_i in 0..3 loop
    if v_seats->v_i->>'playerId' = p_player_id then
      v_seat_idx := v_i;
      exit;
    end if;
  end loop;

  if v_seat_idx is null then
    return jsonb_build_object('ok', true);
  end if;

  if v_room.status = 'playing' then
    -- Chuyển sang Bot đánh thay để không phá ván của người khác
    v_seats := jsonb_set(v_seats, array[v_seat_idx::text, 'isBot'], 'true'::jsonb);
    v_seats := jsonb_set(v_seats, array[v_seat_idx::text, 'name'],
      to_jsonb((v_seats->v_seat_idx->>'name') || ' (Auto)'));
  else
    v_seats := jsonb_set(v_seats, array[v_seat_idx::text], jsonb_build_object(
      'seatIndex', v_seat_idx, 'playerId', null, 'name', null,
      'isGuest', false, 'isBot', false, 'cardCount', 0, 'hasPassed', false,
      'finishRank', null, 'score', 0, 'lastDelta', 0, 'roundChopDelta', 0, 'penaltyNotes', '[]'::jsonb
    ));
    delete from public.tien_len_hands where room_code = v_code and seat_index = v_seat_idx;
  end if;

  -- Chuyển Host nếu Host rời phòng (hoặc xóa phòng nếu không còn người thật nào)
  for v_i in 0..3 loop
    if (v_seats->v_i->>'playerId') is not null
       and coalesce((v_seats->v_i->>'isBot')::boolean, false) = false then
      v_new_host := v_seats->v_i->>'playerId';
      exit;
    end if;
  end loop;

  if v_new_host is null then
    delete from public.tien_len_rooms where room_code = v_code;
    return jsonb_build_object('ok', true, 'roomDeleted', true);
  end if;

  update public.tien_len_rooms
  set host_id = case when host_id = p_player_id then v_new_host else host_id end,
      game_state = jsonb_set(game_state, '{seats}', v_seats),
      updated_at = now()
  where room_code = v_code;

  return jsonb_build_object('ok', true, 'roomDeleted', false);
end;
$$;

-- RPC 5: Bắt đầu ván mới (Trộn bài phía server + kiểm tra Tới trắng)
create or replace function public.tl_start_round(
  p_room_code text,
  p_host_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text := upper(trim(p_room_code));
  v_room public.tien_len_rooms%rowtype;
  v_state jsonb;
  v_seats jsonb;
  v_active_seats int[] := '{}'::int[];
  v_deck int[];
  v_i int;
  v_s_idx int;
  v_hand int[];
  v_round_num int;
  v_enable_instant boolean;
  v_instant_label text;
  v_instant_seat int := null;
  v_instant_name text;
  v_start_seat int := null;
  v_min_card int := 999;
  v_last_winner int;
  v_must_3s boolean := false;
begin
  select * into v_room from public.tien_len_rooms where room_code = v_code for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Không tìm thấy phòng.');
  end if;
  if v_room.host_id <> p_host_id then
    return jsonb_build_object('ok', false, 'error', 'Chỉ chủ phòng mới có thể bắt đầu ván mới.');
  end if;
  if v_room.status = 'playing' then
    return jsonb_build_object('ok', false, 'error', 'Ván đấu đang diễn ra.');
  end if;

  v_state := v_room.game_state;
  v_seats := v_state->'seats';

  for v_i in 0..3 loop
    if v_seats->v_i->>'playerId' is not null then
      v_active_seats := array_append(v_active_seats, v_i);
    end if;
  end loop;

  if coalesce(array_length(v_active_seats, 1), 0) < 2 then
    return jsonb_build_object('ok', false, 'error', 'Cần ít nhất 2 người chơi (hoặc thêm Bot) để bắt đầu.');
  end if;

  v_round_num := coalesce((v_state->>'roundNumber')::int, 0) + 1;
  v_enable_instant := coalesce((v_state->'config'->>'enableInstantWin')::boolean, true);
  v_last_winner := (v_state->>'lastWinnerSeat')::int;

  -- Xào 52 lá ngẫu nhiên phía server
  select array_agg(c order by random()) into v_deck from generate_series(0, 51) as c;

  -- Chia 13 lá cho từng ghế đang có người/bot
  for v_i in 1..array_length(v_active_seats, 1) loop
    v_s_idx := v_active_seats[v_i];
    select array_agg(c order by c)
    into v_hand
    from unnest(v_deck[((v_i - 1) * 13 + 1):(v_i * 13)]) as c;

    update public.tien_len_hands
    set cards = to_jsonb(v_hand)
    where room_code = v_code and seat_index = v_s_idx;

    v_seats := jsonb_set(v_seats, array[v_s_idx::text], (v_seats->v_s_idx) || jsonb_build_object(
      'cardCount', 13,
      'hasPassed', false,
      'finishRank', null,
      'lastDelta', 0,
      'roundChopDelta', 0,
      'penaltyNotes', '[]'::jsonb
    ));

    -- Tìm người có lá nhỏ nhất (ván 1 ưu tiên 3♠ = 0)
    if v_hand[1] < v_min_card then
      v_min_card := v_hand[1];
      v_start_seat := v_s_idx;
    end if;

    -- Kiểm tra Tới Trắng
    if v_enable_instant and v_instant_seat is null then
      v_instant_label := public.tl_check_instant_win(v_hand, v_round_num = 1);
      if v_instant_label is not null then
        v_instant_seat := v_s_idx;
        v_instant_name := v_seats->v_s_idx->>'name';
      end if;
    end if;
  end loop;

  -- Nếu có Tới Trắng => kết thúc ván ngay lập tức
  if v_instant_seat is not null then
    v_state := v_state || jsonb_build_object(
      'roundNumber', v_round_num,
      'seats', v_seats,
      'finishOrder', jsonb_build_array(v_instant_seat),
      'banner', jsonb_build_object(
        'type', 'instant_win',
        'title', 'TỚI TRẮNG!',
        'subtitle', v_instant_name || ' tới trắng (' || v_instant_label || ')!',
        'at', extract(epoch from now()) * 1000
      ),
      'actionLog', jsonb_build_array(v_instant_name || ' TỚI TRẮNG: ' || v_instant_label || '!')
    );
    v_state := public.tl_finalize_round(v_code, v_state, 'instant_win');
    update public.tien_len_rooms
    set status = 'finished', game_state = v_state, updated_at = now()
    where room_code = v_code;
    return jsonb_build_object('ok', true, 'instantWin', true);
  end if;

  -- Xác định người đi trước
  if v_round_num = 1 then
    v_must_3s := (v_min_card = 0);
  elsif v_last_winner is not null and (v_seats->v_last_winner->>'playerId') is not null then
    v_start_seat := v_last_winner;
    v_must_3s := false;
  else
    v_must_3s := false;
  end if;

  v_state := v_state || jsonb_build_object(
    'roundNumber', v_round_num,
    'seats', v_seats,
    'turnSeat', v_start_seat,
    'turnStartedAt', extract(epoch from now()) * 1000,
    'tablePlay', null,
    'lastPlayedSeat', null,
    'mustInclude3S', v_must_3s,
    'chopChain', '[]'::jsonb,
    'finishOrder', '[]'::jsonb,
    'revealedHands', '{}'::jsonb,
    'banner', null,
    'actionLog', jsonb_build_array(
      'Ván #' || v_round_num || ' bắt đầu! ' || (v_seats->v_start_seat->>'name') ||
      case when v_must_3s then ' đi trước (có 3♠).' else ' đi trước.' end
    )
  );

  update public.tien_len_rooms
  set status = 'playing', game_state = v_state, updated_at = now()
  where room_code = v_code;

  return jsonb_build_object('ok', true, 'instantWin', false);
end;
$$;

-- RPC 6: Lấy bài cá nhân của chính mình (yêu cầu đúng seat_secret)
create or replace function public.tl_get_my_hand(
  p_room_code text,
  p_player_id text,
  p_seat_secret text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text := upper(trim(p_room_code));
  v_hand public.tien_len_hands%rowtype;
begin
  select * into v_hand
  from public.tien_len_hands
  where room_code = v_code
    and player_id = p_player_id
    and seat_secret = p_seat_secret
  limit 1;

  if not found then
    return jsonb_build_object('ok', false, 'cards', '[]'::jsonb, 'seatIndex', null);
  end if;

  return jsonb_build_object('ok', true, 'cards', v_hand.cards, 'seatIndex', v_hand.seat_index);
end;
$$;

-- RPC 7: Người chơi đánh bài
create or replace function public.tl_play_cards(
  p_room_code text,
  p_player_id text,
  p_seat_secret text,
  p_cards int[]
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text := upper(trim(p_room_code));
  v_seat_index int;
begin
  select seat_index into v_seat_index
  from public.tien_len_hands
  where room_code = v_code and player_id = p_player_id and seat_secret = p_seat_secret;

  if v_seat_index is null then
    return jsonb_build_object('ok', false, 'error', 'Phiên ghế không hợp lệ. Vui lòng tải lại phòng.');
  end if;

  return public.tl_apply_move_internal(v_code, v_seat_index, p_cards, false);
end;
$$;

-- RPC 8: Người chơi bỏ lượt
create or replace function public.tl_pass_turn(
  p_room_code text,
  p_player_id text,
  p_seat_secret text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text := upper(trim(p_room_code));
  v_seat_index int;
begin
  select seat_index into v_seat_index
  from public.tien_len_hands
  where room_code = v_code and player_id = p_player_id and seat_secret = p_seat_secret;

  if v_seat_index is null then
    return jsonb_build_object('ok', false, 'error', 'Phiên ghế không hợp lệ.');
  end if;

  return public.tl_apply_move_internal(v_code, v_seat_index, null, true);
end;
$$;

-- RPC 9: Bước đi của Bot AI hoặc xử lý hết giờ lượt (Idempotent + FOR UPDATE lock)
create or replace function public.tl_step_bot_or_timeout(
  p_room_code text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text := upper(trim(p_room_code));
  v_room public.tien_len_rooms%rowtype;
  v_state jsonb;
  v_turn_seat int;
  v_seat jsonb;
  v_is_bot boolean;
  v_turn_started_ms double precision;
  v_turn_sec int;
  v_now_ms double precision := extract(epoch from now()) * 1000;
  v_hand int[];
  v_table jsonb;
  v_must_3s boolean;
  v_chosen int[];
begin
  select * into v_room from public.tien_len_rooms where room_code = v_code for update;
  if not found or v_room.status <> 'playing' then
    return jsonb_build_object('ok', true, 'acted', false);
  end if;

  v_state := v_room.game_state;
  v_turn_seat := (v_state->>'turnSeat')::int;
  if v_turn_seat is null then
    return jsonb_build_object('ok', true, 'acted', false);
  end if;

  v_seat := v_state->'seats'->v_turn_seat;
  v_is_bot := coalesce((v_seat->>'isBot')::boolean, false);
  v_turn_started_ms := coalesce((v_state->>'turnStartedAt')::double precision, 0);
  v_turn_sec := coalesce((v_state->'config'->>'turnSeconds')::int, 25);
  v_table := v_state->'tablePlay';
  if v_table = 'null'::jsonb then v_table := null; end if;
  v_must_3s := coalesce((v_state->>'mustInclude3S')::boolean, false);

  -- Nếu là Bot: chờ tối thiểu 750ms để người chơi kịp nhìn diễn biến
  if v_is_bot then
    if (v_now_ms - v_turn_started_ms) < 750 then
      return jsonb_build_object('ok', true, 'acted', false);
    end if;

    select coalesce(array_agg((value)::int order by (value)::int), '{}'::int[])
    into v_hand
    from public.tien_len_hands h,
         lateral jsonb_array_elements_text(h.cards)
    where h.room_code = v_code and h.seat_index = v_turn_seat;

    v_chosen := public.tl_bot_choose_cards(v_hand, v_table, v_must_3s);
    if v_chosen is null then
      return public.tl_apply_move_internal(v_code, v_turn_seat, null, true);
    else
      return public.tl_apply_move_internal(v_code, v_turn_seat, v_chosen, false);
    end if;
  end if;

  -- Nếu là người chơi thật: chỉ tự xử lý khi quá hạn turnSeconds + 1.5s grace
  if (v_now_ms - v_turn_started_ms) < (v_turn_sec * 1000 + 1500) then
    return jsonb_build_object('ok', true, 'acted', false);
  end if;

  if v_table is not null then
    return public.tl_apply_move_internal(v_code, v_turn_seat, null, true);
  else
    select coalesce(array_agg((value)::int order by (value)::int), '{}'::int[])
    into v_hand
    from public.tien_len_hands h,
         lateral jsonb_array_elements_text(h.cards)
    where h.room_code = v_code and h.seat_index = v_turn_seat;

    if coalesce(array_length(v_hand, 1), 0) = 0 then
      return jsonb_build_object('ok', true, 'acted', false);
    end if;

    return public.tl_apply_move_internal(v_code, v_turn_seat, array[v_hand[1]], false);
  end if;
end;
$$;

grant execute on function public.cleanup_old_tien_len_rooms() to anon, authenticated;
grant execute on function public.tl_create_room(text, text, boolean, int, boolean, boolean) to anon, authenticated;
grant execute on function public.tl_join_seat(text, text, text, boolean, int) to anon, authenticated;
grant execute on function public.tl_manage_bot(text, text, int, text) to anon, authenticated;
grant execute on function public.tl_leave_seat(text, text) to anon, authenticated;
grant execute on function public.tl_start_round(text, text) to anon, authenticated;
grant execute on function public.tl_get_my_hand(text, text, text) to anon, authenticated;
grant execute on function public.tl_play_cards(text, text, text, int[]) to anon, authenticated;
grant execute on function public.tl_pass_turn(text, text, text) to anon, authenticated;
grant execute on function public.tl_step_bot_or_timeout(text) to anon, authenticated;

-- 7. Ép Supabase API nạp lại schema & quyền mới ngay lập tức
notify pgrst, 'reload schema';
