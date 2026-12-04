import { Injectable, inject } from '@angular/core';
import { RealtimeChannel } from '@supabase/supabase-js';
import { PlayerIdentity } from '../../../core/services/identity.service';
import { SupabaseService } from '../../../core/services/supabase.service';
import { INITIAL_XIANGQI_FEN, XiangqiSide } from '../engine/xiangqi.engine';
import {
  XIANGQI_BONUS_TIME_MS,
  XIANGQI_DEFAULT_TIME_MS,
  XiangqiColorPref,
  XiangqiLastMove,
  XiangqiPresencePayload,
  XiangqiRole,
  XiangqiRoom,
} from '../models/xiangqi.models';

export interface XiangqiActionResult<T = XiangqiRoom> {
  ok: boolean;
  data?: T;
  role?: XiangqiRole;
  error?: string;
}

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

@Injectable({
  providedIn: 'root',
})
export class XiangqiService {
  private readonly supabase = inject(SupabaseService);

  private generateRoomCode(): string {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += ROOM_CODE_ALPHABET[Math.floor(Math.random() * ROOM_CODE_ALPHABET.length)];
    }
    return code;
  }

  private formatError(message?: string, code?: string): string {
    if (code === 'PGRST205' || (message && message.includes('xiangqi_rooms'))) {
      return 'Bảng xiangqi_rooms chưa được tạo trên Supabase. Hãy chạy file supabase/schema.sql trong Supabase SQL Editor nhé!';
    }
    if (code === '42501' || (message && message.toLowerCase().includes('permission denied'))) {
      return 'Bảng xiangqi_rooms chưa cấp quyền cho anon (GRANT). Hãy chạy supabase/schema.sql trên Supabase.';
    }
    return message || 'Đã xảy ra lỗi kết nối phòng Cờ Tướng.';
  }

  computeRemainingTimes(room: XiangqiRoom, nowMs = Date.now()): { redMs: number; blackMs: number } {
    let redMs = Math.max(0, Number(room.red_time_ms ?? XIANGQI_DEFAULT_TIME_MS));
    let blackMs = Math.max(0, Number(room.black_time_ms ?? XIANGQI_DEFAULT_TIME_MS));

    if (room.status === 'playing' && room.last_move_at) {
      const parsedTs = Date.parse(room.last_move_at);
      if (!Number.isNaN(parsedTs)) {
        const elapsed = Math.max(0, nowMs - parsedTs);
        const activeTurn = room.fen.trim().split(/\s+/)[1];
        if (activeTurn === 'b') {
          blackMs = Math.max(0, blackMs - elapsed);
        } else {
          redMs = Math.max(0, redMs - elapsed);
        }
      }
    }

    return { redMs, blackMs };
  }

  resolveRole(room: XiangqiRoom, playerId: string): XiangqiRole {
    if (room.red_id === playerId) return 'red';
    if (room.black_id === playerId) return 'black';
    return 'spectator';
  }

  async createRoom(
    player: PlayerIdentity,
    preference: XiangqiColorPref
  ): Promise<XiangqiActionResult<string>> {
    try {
      await this.supabase.client.rpc('cleanup_old_xiangqi_rooms');
    } catch {
      // Ignore if cleanup RPC is not created yet
    }

    // Anti-spam: remove any previous stale 'waiting' room created by this same player
    try {
      await this.supabase.client
        .from('xiangqi_rooms')
        .delete()
        .eq('status', 'waiting')
        .or(`red_id.eq.${player.id},black_id.eq.${player.id}`);
    } catch {
      // Ignore
    }

    const chosenSide: XiangqiSide =
      preference === 'random' ? (Math.random() < 0.5 ? 'red' : 'black') : preference;

    const nowIso = new Date().toISOString();
    for (let attempt = 0; attempt < 4; attempt++) {
      const roomCode = this.generateRoomCode();
      const payload = {
        room_code: roomCode,
        red_id: chosenSide === 'red' ? player.id : null,
        red_name: chosenSide === 'red' ? player.name : null,
        red_is_guest: chosenSide === 'red' ? player.isGuest : null,
        black_id: chosenSide === 'black' ? player.id : null,
        black_name: chosenSide === 'black' ? player.name : null,
        black_is_guest: chosenSide === 'black' ? player.isGuest : null,
        fen: INITIAL_XIANGQI_FEN,
        last_move: null,
        status: 'waiting' as const,
        winner: null,
        end_reason: null,
        red_time_ms: XIANGQI_DEFAULT_TIME_MS,
        black_time_ms: XIANGQI_DEFAULT_TIME_MS,
        last_move_at: null,
        draw_offer_by: null,
        rematch_red: false,
        rematch_black: false,
        updated_at: nowIso,
      };

      const { data, error } = await this.supabase.client
        .from('xiangqi_rooms')
        .insert(payload)
        .select('room_code')
        .single();

      if (!error && data) {
        return { ok: true, data: String(data.room_code) };
      }
      if (error?.code === '23505') continue;
      return { ok: false, error: this.formatError(error?.message, error?.code) };
    }

    return { ok: false, error: 'Không thể tạo mã phòng. Vui lòng thử lại!' };
  }

  async getRoom(rawCode: string): Promise<XiangqiActionResult<XiangqiRoom>> {
    const code = rawCode.trim().toUpperCase();
    const { data, error } = await this.supabase.client
      .from('xiangqi_rooms')
      .select('*')
      .eq('room_code', code)
      .maybeSingle();

    if (error) {
      return { ok: false, error: this.formatError(error.message, error.code) };
    }
    if (!data) {
      return { ok: false, error: `Không tìm thấy phòng Cờ Tướng "${code}".` };
    }
    return { ok: true, data: data as XiangqiRoom };
  }

  async joinRoom(rawCode: string, player: PlayerIdentity): Promise<XiangqiActionResult<XiangqiRoom>> {
    const fetched = await this.getRoom(rawCode);
    if (!fetched.ok || !fetched.data) return fetched;

    const room = fetched.data;
    const code = room.room_code;

    if (room.red_id === player.id) return { ok: true, data: room, role: 'red' };
    if (room.black_id === player.id) return { ok: true, data: room, role: 'black' };

    const nowIso = new Date().toISOString();

    if (!room.red_id && room.status === 'waiting') {
      const { data: updated, error } = await this.supabase.client
        .from('xiangqi_rooms')
        .update({
          red_id: player.id,
          red_name: player.name,
          red_is_guest: player.isGuest,
          status: 'playing',
          last_move_at: nowIso,
        })
        .eq('room_code', code)
        .is('red_id', null)
        .select('*')
        .maybeSingle();

      if (error) return { ok: false, error: this.formatError(error.message, error.code) };
      if (updated) return { ok: true, data: updated as XiangqiRoom, role: 'red' };
    }

    if (!room.black_id && room.status === 'waiting') {
      const { data: updated, error } = await this.supabase.client
        .from('xiangqi_rooms')
        .update({
          black_id: player.id,
          black_name: player.name,
          black_is_guest: player.isGuest,
          status: 'playing',
          last_move_at: nowIso,
        })
        .eq('room_code', code)
        .is('black_id', null)
        .select('*')
        .maybeSingle();

      if (error) return { ok: false, error: this.formatError(error.message, error.code) };
      if (updated) return { ok: true, data: updated as XiangqiRoom, role: 'black' };
    }

    const latest = await this.getRoom(code);
    if (latest.ok && latest.data) {
      return { ok: true, data: latest.data, role: this.resolveRole(latest.data, player.id) };
    }
    return { ok: true, data: room, role: 'spectator' };
  }

  async commitMove(params: {
    room: XiangqiRoom;
    nextFen: string;
    lastMove: XiangqiLastMove;
    status: 'playing' | 'finished';
    winner: XiangqiSide | 'draw' | null;
    endReason: string | null;
  }): Promise<XiangqiActionResult<XiangqiRoom>> {
    const { room, nextFen, lastMove, status, winner, endReason } = params;
    const { redMs, blackMs } = this.computeRemainingTimes(room);
    const nowIso = new Date().toISOString();

    const { data, error } = await this.supabase.client
      .from('xiangqi_rooms')
      .update({
        fen: nextFen,
        last_move: lastMove,
        red_time_ms: redMs,
        black_time_ms: blackMs,
        last_move_at: nowIso,
        updated_at: nowIso,
        status,
        winner,
        end_reason: endReason,
        draw_offer_by: null,
      })
      .eq('room_code', room.room_code)
      .select('*')
      .single();

    if (error) return { ok: false, error: this.formatError(error.message, error.code) };
    return { ok: true, data: data as XiangqiRoom };
  }

  async addTimeToOpponent(
    room: XiangqiRoom,
    myRole: XiangqiSide
  ): Promise<XiangqiActionResult<XiangqiRoom>> {
    const targetField = myRole === 'red' ? 'black_time_ms' : 'red_time_ms';
    const currentMs =
      myRole === 'red'
        ? Number(room.black_time_ms ?? XIANGQI_DEFAULT_TIME_MS)
        : Number(room.red_time_ms ?? XIANGQI_DEFAULT_TIME_MS);

    const { data, error } = await this.supabase.client
      .from('xiangqi_rooms')
      .update({ [targetField]: currentMs + XIANGQI_BONUS_TIME_MS })
      .eq('room_code', room.room_code)
      .eq('status', 'playing')
      .select('*')
      .maybeSingle();

    if (error) return { ok: false, error: this.formatError(error.message, error.code) };
    return { ok: true, data: (data as XiangqiRoom) ?? room };
  }

  async resign(room: XiangqiRoom, myRole: XiangqiSide): Promise<XiangqiActionResult<XiangqiRoom>> {
    const winner: XiangqiSide = myRole === 'red' ? 'black' : 'red';
    const { redMs, blackMs } = this.computeRemainingTimes(room);

    const { data, error } = await this.supabase.client
      .from('xiangqi_rooms')
      .update({
        status: 'finished',
        winner,
        end_reason: 'resign',
        draw_offer_by: null,
        red_time_ms: redMs,
        black_time_ms: blackMs,
      })
      .eq('room_code', room.room_code)
      .eq('status', 'playing')
      .select('*')
      .maybeSingle();

    if (error) return { ok: false, error: this.formatError(error.message, error.code) };
    return { ok: true, data: (data as XiangqiRoom) ?? room };
  }

  async offerDraw(
    room: XiangqiRoom,
    myRole: XiangqiSide
  ): Promise<XiangqiActionResult<XiangqiRoom>> {
    const { data, error } = await this.supabase.client
      .from('xiangqi_rooms')
      .update({ draw_offer_by: myRole })
      .eq('room_code', room.room_code)
      .eq('status', 'playing')
      .select('*')
      .maybeSingle();

    if (error) return { ok: false, error: this.formatError(error.message, error.code) };
    return { ok: true, data: (data as XiangqiRoom) ?? room };
  }

  async respondDraw(
    room: XiangqiRoom,
    accept: boolean
  ): Promise<XiangqiActionResult<XiangqiRoom>> {
    const { redMs, blackMs } = this.computeRemainingTimes(room);
    const patch = accept
      ? {
          status: 'finished' as const,
          winner: 'draw' as const,
          end_reason: 'draw_agreement',
          draw_offer_by: null,
          red_time_ms: redMs,
          black_time_ms: blackMs,
        }
      : { draw_offer_by: null };

    const { data, error } = await this.supabase.client
      .from('xiangqi_rooms')
      .update(patch)
      .eq('room_code', room.room_code)
      .eq('status', 'playing')
      .select('*')
      .maybeSingle();

    if (error) return { ok: false, error: this.formatError(error.message, error.code) };
    return { ok: true, data: (data as XiangqiRoom) ?? room };
  }

  async claimTimeout(
    room: XiangqiRoom,
    timedOutSide: XiangqiSide
  ): Promise<XiangqiActionResult<XiangqiRoom>> {
    const winner: XiangqiSide = timedOutSide === 'red' ? 'black' : 'red';
    const { redMs, blackMs } = this.computeRemainingTimes(room);

    const { data, error } = await this.supabase.client
      .from('xiangqi_rooms')
      .update({
        status: 'finished',
        winner,
        end_reason: 'timeout',
        draw_offer_by: null,
        red_time_ms: timedOutSide === 'red' ? 0 : redMs,
        black_time_ms: timedOutSide === 'black' ? 0 : blackMs,
      })
      .eq('room_code', room.room_code)
      .eq('status', 'playing')
      .select('*')
      .maybeSingle();

    if (error) return { ok: false, error: this.formatError(error.message, error.code) };
    return { ok: true, data: (data as XiangqiRoom) ?? room };
  }

  async claimDisconnectWin(
    room: XiangqiRoom,
    myRole: XiangqiSide
  ): Promise<XiangqiActionResult<XiangqiRoom>> {
    const { redMs, blackMs } = this.computeRemainingTimes(room);

    const { data, error } = await this.supabase.client
      .from('xiangqi_rooms')
      .update({
        status: 'finished',
        winner: myRole,
        end_reason: 'opponent_left',
        draw_offer_by: null,
        red_time_ms: redMs,
        black_time_ms: blackMs,
      })
      .eq('room_code', room.room_code)
      .eq('status', 'playing')
      .select('*')
      .maybeSingle();

    if (error) return { ok: false, error: this.formatError(error.message, error.code) };
    return { ok: true, data: (data as XiangqiRoom) ?? room };
  }

  async requestRematch(
    room: XiangqiRoom,
    myRole: XiangqiSide
  ): Promise<XiangqiActionResult<XiangqiRoom>> {
    const otherReady = myRole === 'red' ? Boolean(room.rematch_black) : Boolean(room.rematch_red);

    if (otherReady) {
      const nowIso = new Date().toISOString();
      const { data, error } = await this.supabase.client
        .from('xiangqi_rooms')
        .update({
          red_id: room.black_id,
          red_name: room.black_name,
          red_is_guest: room.black_is_guest ?? null,
          black_id: room.red_id,
          black_name: room.red_name,
          black_is_guest: room.red_is_guest ?? null,
          fen: INITIAL_XIANGQI_FEN,
          last_move: null,
          status: 'playing',
          winner: null,
          end_reason: null,
          red_time_ms: XIANGQI_DEFAULT_TIME_MS,
          black_time_ms: XIANGQI_DEFAULT_TIME_MS,
          last_move_at: nowIso,
          draw_offer_by: null,
          rematch_red: false,
          rematch_black: false,
        })
        .eq('room_code', room.room_code)
        .eq('status', 'finished')
        .select('*')
        .maybeSingle();

      if (error) return { ok: false, error: this.formatError(error.message, error.code) };
      return { ok: true, data: (data as XiangqiRoom) ?? room };
    }

    const field = myRole === 'red' ? 'rematch_red' : 'rematch_black';
    const { data, error } = await this.supabase.client
      .from('xiangqi_rooms')
      .update({ [field]: true })
      .eq('room_code', room.room_code)
      .eq('status', 'finished')
      .select('*')
      .maybeSingle();

    if (error) return { ok: false, error: this.formatError(error.message, error.code) };
    return { ok: true, data: (data as XiangqiRoom) ?? room };
  }

  subscribeToRoom(
    roomCode: string,
    player: PlayerIdentity,
    role: XiangqiRole,
    callbacks: {
      onRoomChange: (room: XiangqiRoom) => void;
      onPresenceSync: (presences: XiangqiPresencePayload[]) => void;
      onEmojiBroadcast: (payload: { emoji: string; senderName: string }) => void;
      onSubscribed?: () => void;
    }
  ): RealtimeChannel {
    const code = roomCode.toUpperCase();
    const channel = this.supabase.client.channel(`xiangqi-room:${code}`, {
      config: {
        presence: { key: player.id },
        broadcast: { self: true },
      },
    });

    channel
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'xiangqi_rooms',
          filter: `room_code=eq.${code}`,
        },
        (payload) => {
          if (payload.new && typeof payload.new === 'object' && 'room_code' in payload.new) {
            callbacks.onRoomChange(payload.new as XiangqiRoom);
          }
        }
      )
      .on('broadcast', { event: 'room_sync' }, (payload) => {
        const data = payload['payload'] as { room?: XiangqiRoom } | undefined;
        if (data?.room && data.room.room_code === code) {
          callbacks.onRoomChange(data.room);
        }
      })
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState<XiangqiPresencePayload>();
        const flat: XiangqiPresencePayload[] = [];
        for (const entries of Object.values(state)) {
          for (const entry of entries) flat.push(entry);
        }
        callbacks.onPresenceSync(flat);
      })
      .on('broadcast', { event: 'emoji' }, (payload) => {
        const data = payload['payload'] as { emoji?: string; senderName?: string } | undefined;
        if (data?.emoji) {
          callbacks.onEmojiBroadcast({
            emoji: data.emoji,
            senderName: data.senderName ?? 'Ẩn danh',
          });
        }
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await channel.track({
            player_id: player.id,
            player_name: player.name,
            role,
            joined_at: new Date().toISOString(),
          } satisfies XiangqiPresencePayload);
          callbacks.onSubscribed?.();
        }
      });

    return channel;
  }

  async broadcastRoomState(channel: RealtimeChannel | null, room: XiangqiRoom): Promise<void> {
    if (!channel) return;
    await channel.send({
      type: 'broadcast',
      event: 'room_sync',
      payload: { room },
    });
  }

  async sendEmoji(channel: RealtimeChannel | null, emoji: string, senderName: string): Promise<void> {
    if (!channel) return;
    await channel.send({
      type: 'broadcast',
      event: 'emoji',
      payload: { emoji, senderName },
    });
  }

  async deleteRoom(roomCode: string): Promise<void> {
    try {
      await this.supabase.client
        .from('xiangqi_rooms')
        .delete()
        .eq('room_code', roomCode.toUpperCase());
    } catch {
      // ignore delete errors
    }
  }

  async removeChannel(channel: RealtimeChannel | null): Promise<void> {
    if (!channel) return;
    await this.supabase.client.removeChannel(channel);
  }
}
