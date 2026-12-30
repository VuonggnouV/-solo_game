import { Injectable, inject } from '@angular/core';
import { RealtimeChannel } from '@supabase/supabase-js';
import { PlayerIdentity } from '../../../core/services/identity.service';
import { SupabaseService } from '../../../core/services/supabase.service';
import {
  BONUS_TIME_MS,
  ChessColor,
  ChessRoom,
  ColorPreference,
  DEFAULT_TIME_MS,
  INITIAL_CHESS_FEN,
  LastMove,
  PlayerRole,
  PresencePayload,
} from '../models/chess.models';

export interface RoomActionResult<T = ChessRoom> {
  ok: boolean;
  data?: T;
  role?: PlayerRole;
  error?: string;
}

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

@Injectable({
  providedIn: 'root',
})
export class ChessService {
  private readonly supabase = inject(SupabaseService);

  private generateRoomCode(): string {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += ROOM_CODE_ALPHABET[Math.floor(Math.random() * ROOM_CODE_ALPHABET.length)];
    }
    return code;
  }

  private formatError(message?: string, code?: string): string {
    if (code === '42501' || (message && message.toLowerCase().includes('permission denied'))) {
      return 'Bảng chess_rooms trên Supabase chưa cấp quyền cho anon (GRANT). Vui lòng chạy script cấp quyền SQL trên Supabase.';
    }
    return message || 'Đã xảy ra lỗi kết nối phòng cờ.';
  }

  computeRemainingTimes(room: ChessRoom, nowMs = Date.now()): { whiteMs: number; blackMs: number } {
    let whiteMs = Math.max(0, Number(room.white_time_ms ?? DEFAULT_TIME_MS));
    let blackMs = Math.max(0, Number(room.black_time_ms ?? DEFAULT_TIME_MS));

    if (room.status === 'playing' && room.last_move_at) {
      const parsedTs = Date.parse(room.last_move_at);
      if (!Number.isNaN(parsedTs)) {
        const elapsed = Math.max(0, nowMs - parsedTs);
        const activeTurn = room.fen.split(' ')[1];
        if (activeTurn === 'w') {
          whiteMs = Math.max(0, whiteMs - elapsed);
        } else if (activeTurn === 'b') {
          blackMs = Math.max(0, blackMs - elapsed);
        }
      }
    }

    return { whiteMs, blackMs };
  }

  resolveRole(room: ChessRoom, playerId: string): PlayerRole {
    if (room.white_id === playerId) return 'white';
    if (room.black_id === playerId) return 'black';
    return 'spectator';
  }

  async createRoom(
    player: PlayerIdentity,
    preference: ColorPreference
  ): Promise<RoomActionResult<string>> {
    // 1. Clean up old chess rooms via smart RPC
    try {
      await this.supabase.client.rpc('cleanup_old_chess_rooms');
    } catch {
      // Ignore cleanup RPC errors so room creation still proceeds
    }

    // 2. Anti-spam: remove any previous stale 'waiting' room created by this same player
    try {
      await this.supabase.client
        .from('chess_rooms')
        .delete()
        .eq('status', 'waiting')
        .or(`white_id.eq.${player.id},black_id.eq.${player.id}`);
    } catch {
      // Ignore if delete fails
    }

    // 3. Pick color
    const chosenColor: ChessColor =
      preference === 'random' ? (Math.random() < 0.5 ? 'white' : 'black') : preference;

    // 4. Try generating unique 6-char room code
    const nowIso = new Date().toISOString();
    for (let attempt = 0; attempt < 4; attempt++) {
      const roomCode = this.generateRoomCode();
      const payload = {
        room_code: roomCode,
        white_id: chosenColor === 'white' ? player.id : null,
        white_name: chosenColor === 'white' ? player.name : null,
        white_is_guest: chosenColor === 'white' ? player.isGuest : null,
        black_id: chosenColor === 'black' ? player.id : null,
        black_name: chosenColor === 'black' ? player.name : null,
        black_is_guest: chosenColor === 'black' ? player.isGuest : null,
        fen: INITIAL_CHESS_FEN,
        last_move: null,
        status: 'waiting' as const,
        winner: null,
        end_reason: null,
        white_time_ms: DEFAULT_TIME_MS,
        black_time_ms: DEFAULT_TIME_MS,
        last_move_at: null,
        draw_offer_by: null,
        rematch_white: false,
        rematch_black: false,
        updated_at: nowIso,
      };

      const { data, error } = await this.supabase.client
        .from('chess_rooms')
        .insert(payload)
        .select('room_code')
        .single();

      if (!error && data) {
        return { ok: true, data: String(data.room_code) };
      }

      if (error?.code === '23505') {
        continue; // duplicate code, retry
      }

      return { ok: false, error: this.formatError(error?.message, error?.code) };
    }

    return { ok: false, error: 'Không thể tạo mã phòng. Vui lòng thử lại!' };
  }

  async getRoom(rawCode: string): Promise<RoomActionResult<ChessRoom>> {
    const code = rawCode.trim().toUpperCase();
    const { data, error } = await this.supabase.client
      .from('chess_rooms')
      .select('*')
      .eq('room_code', code)
      .maybeSingle();

    if (error) {
      return { ok: false, error: this.formatError(error.message, error.code) };
    }
    if (!data) {
      return { ok: false, error: `Không tìm thấy phòng "${code}". Kiểm tra lại mã phòng nhé!` };
    }
    return { ok: true, data: data as ChessRoom };
  }

  async joinRoom(rawCode: string, player: PlayerIdentity): Promise<RoomActionResult<ChessRoom>> {
    const fetched = await this.getRoom(rawCode);
    if (!fetched.ok || !fetched.data) {
      return fetched;
    }

    const room = fetched.data;
    const code = room.room_code;

    // Already seated?
    if (room.white_id === player.id) {
      return { ok: true, data: room, role: 'white' };
    }
    if (room.black_id === player.id) {
      return { ok: true, data: room, role: 'black' };
    }

    // One seat open? Claim it atomically
    const nowIso = new Date().toISOString();

    if (!room.white_id && room.status === 'waiting') {
      const { data: updated, error } = await this.supabase.client
        .from('chess_rooms')
        .update({
          white_id: player.id,
          white_name: player.name,
          white_is_guest: player.isGuest,
          status: 'playing',
          last_move_at: nowIso,
        })
        .eq('room_code', code)
        .is('white_id', null)
        .select('*')
        .maybeSingle();

      if (error) {
        return { ok: false, error: this.formatError(error.message, error.code) };
      }
      if (updated) {
        return { ok: true, data: updated as ChessRoom, role: 'white' };
      }
    }

    if (!room.black_id && room.status === 'waiting') {
      const { data: updated, error } = await this.supabase.client
        .from('chess_rooms')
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

      if (error) {
        return { ok: false, error: this.formatError(error.message, error.code) };
      }
      if (updated) {
        return { ok: true, data: updated as ChessRoom, role: 'black' };
      }
    }

    // Re-fetch in case another player just took the last seat
    const latest = await this.getRoom(code);
    if (latest.ok && latest.data) {
      return {
        ok: true,
        data: latest.data,
        role: this.resolveRole(latest.data, player.id),
      };
    }

    return { ok: true, data: room, role: 'spectator' };
  }

  async commitMove(params: {
    room: ChessRoom;
    nextFen: string;
    lastMove: LastMove;
    status: 'playing' | 'finished';
    winner: ChessColor | 'draw' | null;
    endReason: string | null;
    nowMs?: number;
  }): Promise<RoomActionResult<ChessRoom>> {
    const { room, nextFen, lastMove, status, winner, endReason, nowMs = Date.now() } = params;
    const { whiteMs, blackMs } = this.computeRemainingTimes(room, nowMs);
    const nowIso = new Date().toISOString();

    const { data, error } = await this.supabase.client
      .from('chess_rooms')
      .update({
        fen: nextFen,
        last_move: lastMove,
        white_time_ms: whiteMs,
        black_time_ms: blackMs,
        last_move_at: nowIso,
        updated_at: nowIso,
        status,
        winner,
        end_reason: endReason,
        draw_offer_by: null,
      })
      .eq('room_code', room.room_code)
      .eq('status', 'playing')
      .eq('fen', room.fen)
      .select('*')
      .maybeSingle();

    if (error) {
      return { ok: false, error: this.formatError(error.message, error.code) };
    }
    if (!data) {
      return {
        ok: false,
        error: 'Trạng thái bàn cờ vừa thay đổi, đang đồng bộ lại...',
      };
    }
    return { ok: true, data: data as ChessRoom };
  }

  async addTimeToOpponent(room: ChessRoom, myRole: ChessColor): Promise<RoomActionResult<ChessRoom>> {
    const targetField = myRole === 'white' ? 'black_time_ms' : 'white_time_ms';
    const currentMs =
      myRole === 'white'
        ? Number(room.black_time_ms ?? DEFAULT_TIME_MS)
        : Number(room.white_time_ms ?? DEFAULT_TIME_MS);

    const { data, error } = await this.supabase.client
      .from('chess_rooms')
      .update({
        [targetField]: currentMs + BONUS_TIME_MS,
        updated_at: new Date().toISOString(),
      })
      .eq('room_code', room.room_code)
      .eq('status', 'playing')
      .select('*')
      .maybeSingle();

    if (error) {
      return { ok: false, error: this.formatError(error.message, error.code) };
    }
    return { ok: true, data: (data as ChessRoom) ?? room };
  }

  async resign(
    room: ChessRoom,
    myRole: ChessColor,
    nowMs = Date.now()
  ): Promise<RoomActionResult<ChessRoom>> {
    const winner: ChessColor = myRole === 'white' ? 'black' : 'white';
    const { whiteMs, blackMs } = this.computeRemainingTimes(room, nowMs);

    const { data, error } = await this.supabase.client
      .from('chess_rooms')
      .update({
        status: 'finished',
        winner,
        end_reason: 'resign',
        draw_offer_by: null,
        white_time_ms: whiteMs,
        black_time_ms: blackMs,
        updated_at: new Date().toISOString(),
      })
      .eq('room_code', room.room_code)
      .eq('status', 'playing')
      .select('*')
      .maybeSingle();

    if (error) {
      return { ok: false, error: this.formatError(error.message, error.code) };
    }
    return { ok: true, data: (data as ChessRoom) ?? room };
  }

  async offerDraw(room: ChessRoom, myRole: ChessColor): Promise<RoomActionResult<ChessRoom>> {
    const { data, error } = await this.supabase.client
      .from('chess_rooms')
      .update({ draw_offer_by: myRole, updated_at: new Date().toISOString() })
      .eq('room_code', room.room_code)
      .eq('status', 'playing')
      .select('*')
      .maybeSingle();

    if (error) {
      return { ok: false, error: this.formatError(error.message, error.code) };
    }
    return { ok: true, data: (data as ChessRoom) ?? room };
  }

  async respondDraw(
    room: ChessRoom,
    accept: boolean,
    nowMs = Date.now()
  ): Promise<RoomActionResult<ChessRoom>> {
    const { whiteMs, blackMs } = this.computeRemainingTimes(room, nowMs);
    const patch = accept
      ? {
          status: 'finished' as const,
          winner: 'draw' as const,
          end_reason: 'draw_agreement',
          draw_offer_by: null,
          white_time_ms: whiteMs,
          black_time_ms: blackMs,
          updated_at: new Date().toISOString(),
        }
      : {
          draw_offer_by: null,
          updated_at: new Date().toISOString(),
        };

    const { data, error } = await this.supabase.client
      .from('chess_rooms')
      .update(patch)
      .eq('room_code', room.room_code)
      .eq('status', 'playing')
      .select('*')
      .maybeSingle();

    if (error) {
      return { ok: false, error: this.formatError(error.message, error.code) };
    }
    return { ok: true, data: (data as ChessRoom) ?? room };
  }

  async claimTimeout(
    room: ChessRoom,
    timedOutColor: ChessColor,
    opponentHasSufficientMaterial = true,
    nowMs = Date.now()
  ): Promise<RoomActionResult<ChessRoom>> {
    const opponentColor: ChessColor = timedOutColor === 'white' ? 'black' : 'white';
    const winner: ChessColor | 'draw' = opponentHasSufficientMaterial ? opponentColor : 'draw';
    const endReason = opponentHasSufficientMaterial ? 'timeout' : 'timeout_insufficient_material';
    const { whiteMs, blackMs } = this.computeRemainingTimes(room, nowMs);

    const { data, error } = await this.supabase.client
      .from('chess_rooms')
      .update({
        status: 'finished',
        winner,
        end_reason: endReason,
        draw_offer_by: null,
        white_time_ms: timedOutColor === 'white' ? 0 : whiteMs,
        black_time_ms: timedOutColor === 'black' ? 0 : blackMs,
        updated_at: new Date().toISOString(),
      })
      .eq('room_code', room.room_code)
      .eq('status', 'playing')
      .select('*')
      .maybeSingle();

    if (error) {
      return { ok: false, error: this.formatError(error.message, error.code) };
    }
    return { ok: true, data: (data as ChessRoom) ?? room };
  }

  async claimDisconnectWin(
    room: ChessRoom,
    myRole: ChessColor,
    nowMs = Date.now()
  ): Promise<RoomActionResult<ChessRoom>> {
    const { whiteMs, blackMs } = this.computeRemainingTimes(room, nowMs);

    const { data, error } = await this.supabase.client
      .from('chess_rooms')
      .update({
        status: 'finished',
        winner: myRole,
        end_reason: 'opponent_left',
        draw_offer_by: null,
        white_time_ms: whiteMs,
        black_time_ms: blackMs,
        updated_at: new Date().toISOString(),
      })
      .eq('room_code', room.room_code)
      .eq('status', 'playing')
      .select('*')
      .maybeSingle();

    if (error) {
      return { ok: false, error: this.formatError(error.message, error.code) };
    }
    return { ok: true, data: (data as ChessRoom) ?? room };
  }

  async requestRematch(room: ChessRoom, myRole: ChessColor): Promise<RoomActionResult<ChessRoom>> {
    const otherReady = myRole === 'white' ? Boolean(room.rematch_black) : Boolean(room.rematch_white);

    if (otherReady) {
      // Both players agreed -> reset board, reset clocks, and SWAP White <-> Black!
      const nowIso = new Date().toISOString();
      const { data, error } = await this.supabase.client
        .from('chess_rooms')
        .update({
          white_id: room.black_id,
          white_name: room.black_name,
          white_is_guest: room.black_is_guest ?? null,
          black_id: room.white_id,
          black_name: room.white_name,
          black_is_guest: room.white_is_guest ?? null,
          fen: INITIAL_CHESS_FEN,
          last_move: null,
          status: 'playing',
          winner: null,
          end_reason: null,
          white_time_ms: DEFAULT_TIME_MS,
          black_time_ms: DEFAULT_TIME_MS,
          last_move_at: nowIso,
          draw_offer_by: null,
          rematch_white: false,
          rematch_black: false,
        })
        .eq('room_code', room.room_code)
        .eq('status', 'finished')
        .select('*')
        .maybeSingle();

      if (error) {
        return { ok: false, error: this.formatError(error.message, error.code) };
      }
      return { ok: true, data: (data as ChessRoom) ?? room };
    }

    const field = myRole === 'white' ? 'rematch_white' : 'rematch_black';
    const { data, error } = await this.supabase.client
      .from('chess_rooms')
      .update({ [field]: true })
      .eq('room_code', room.room_code)
      .eq('status', 'finished')
      .select('*')
      .maybeSingle();

    if (error) {
      return { ok: false, error: this.formatError(error.message, error.code) };
    }
    return { ok: true, data: (data as ChessRoom) ?? room };
  }

  subscribeToRoom(
    roomCode: string,
    player: PlayerIdentity,
    role: PlayerRole,
    callbacks: {
      onRoomChange: (room: ChessRoom) => void;
      onPresenceSync: (presences: PresencePayload[]) => void;
      onEmojiBroadcast: (payload: { emoji: string; senderName: string }) => void;
      onSubscribed?: () => void;
    }
  ): RealtimeChannel {
    const code = roomCode.toUpperCase();
    const channel = this.supabase.client.channel(`chess-room:${code}`, {
      config: {
        presence: {
          key: player.id,
        },
        broadcast: {
          self: true,
        },
      },
    });

    channel
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'chess_rooms',
          filter: `room_code=eq.${code}`,
        },
        (payload) => {
          if (payload.new && typeof payload.new === 'object' && 'room_code' in payload.new) {
            callbacks.onRoomChange(payload.new as ChessRoom);
          }
        }
      )
      .on('broadcast', { event: 'room_sync' }, (payload) => {
        const data = payload['payload'] as { room?: ChessRoom } | undefined;
        if (data?.room && data.room.room_code === code) {
          callbacks.onRoomChange(data.room);
        }
      })
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState<PresencePayload>();
        const flat: PresencePayload[] = [];
        for (const entries of Object.values(state)) {
          for (const entry of entries) {
            flat.push(entry);
          }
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
          } satisfies PresencePayload);
          callbacks.onSubscribed?.();
        }
      });

    return channel;
  }

  async broadcastRoomState(channel: RealtimeChannel | null, room: ChessRoom): Promise<void> {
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
        .from('chess_rooms')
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
