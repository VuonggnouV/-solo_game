import { Injectable, inject } from '@angular/core';
import { RealtimeChannel } from '@supabase/supabase-js';
import { PlayerIdentity } from '../../../core/services/identity.service';
import { SupabaseService } from '../../../core/services/supabase.service';
import {
  CardId,
  TienLenPresence,
  TienLenReactionEvent,
  TienLenRoom,
} from '../models/tien-len.models';

export interface TienLenActionResult<T = unknown> {
  ok: boolean;
  data?: T;
  error?: string;
}

const SECRET_PREFIX = 'playbox_tl_secret_';

@Injectable({
  providedIn: 'root',
})
export class TienLenService {
  private readonly supabase = inject(SupabaseService);

  saveSeatSecret(roomCode: string, playerId: string, secret: string): void {
    try {
      sessionStorage.setItem(`${SECRET_PREFIX}${roomCode.toUpperCase()}_${playerId}`, secret);
    } catch {
      // ignore storage errors
    }
  }

  getSeatSecret(roomCode: string, playerId: string): string | null {
    try {
      return sessionStorage.getItem(`${SECRET_PREFIX}${roomCode.toUpperCase()}_${playerId}`);
    } catch {
      return null;
    }
  }

  clearSeatSecret(roomCode: string, playerId: string): void {
    try {
      sessionStorage.removeItem(`${SECRET_PREFIX}${roomCode.toUpperCase()}_${playerId}`);
    } catch {
      // ignore
    }
  }

  private formatError(message?: string, code?: string): string {
    if (message && message.toLowerCase().includes('failed to fetch')) {
      return 'Không thể kết nối tới Supabase (mạng/VPN/Proxy đang chặn hoặc vừa đổi mạng). Hãy thử tắt VPN, đổi DNS 1.1.1.1 hoặc F5 tải lại trang.';
    }
    if (
      code === 'PGRST202' ||
      code === 'PGRST205' ||
      (message && (message.includes('tien_len_rooms') || message.includes('tl_create_room')))
    ) {
      return 'Bảng & RPC Tiến Lên chưa được tạo trên Supabase. Hãy chạy file supabase/tien_len.sql trong Supabase SQL Editor nhé!';
    }
    return message || 'Đã xảy ra lỗi kết nối phòng Tiến Lên.';
  }

  async listOpenRooms(): Promise<TienLenRoom[]> {
    try {
      await this.supabase.client.rpc('cleanup_old_tien_len_rooms');
    } catch {
      // ignore if RPC not ready
    }

    const { data, error } = await this.supabase.client
      .from('tien_len_rooms')
      .select('room_code, host_id, status, game_state, updated_at')
      .in('status', ['waiting', 'playing'])
      .order('updated_at', { ascending: false })
      .limit(12);

    if (error || !Array.isArray(data)) return [];
    return data as TienLenRoom[];
  }

  async createRoom(
    player: PlayerIdentity,
    options: { turnSeconds?: number; enableInstantWin?: boolean; fillBots?: boolean } = {}
  ): Promise<TienLenActionResult<{ roomCode: string; seatIndex: number; seatSecret: string }>> {
    const { data, error } = await this.supabase.client.rpc('tl_create_room', {
      p_player_id: player.id,
      p_player_name: player.name,
      p_is_guest: player.isGuest,
      p_turn_seconds: options.turnSeconds ?? 25,
      p_enable_instant_win: options.enableInstantWin ?? true,
      p_fill_bots: options.fillBots ?? false,
    });

    if (error) {
      return { ok: false, error: this.formatError(error.message, error.code) };
    }

    const res = data as {
      ok?: boolean;
      error?: string;
      roomCode?: string;
      seatIndex?: number;
      seatSecret?: string;
    };

    if (!res?.ok || !res.roomCode || !res.seatSecret) {
      return { ok: false, error: res?.error || 'Không thể tạo phòng Tiến Lên.' };
    }

    this.saveSeatSecret(res.roomCode, player.id, res.seatSecret);
    return {
      ok: true,
      data: {
        roomCode: res.roomCode,
        seatIndex: res.seatIndex ?? 0,
        seatSecret: res.seatSecret,
      },
    };
  }

  async getRoom(roomCode: string): Promise<TienLenActionResult<TienLenRoom>> {
    const code = roomCode.trim().toUpperCase();
    const { data, error } = await this.supabase.client
      .from('tien_len_rooms')
      .select('room_code, host_id, status, game_state, updated_at')
      .eq('room_code', code)
      .maybeSingle();

    if (error) {
      return { ok: false, error: this.formatError(error.message, error.code) };
    }
    if (!data) {
      return { ok: false, error: `Không tìm thấy phòng ${code}.` };
    }
    return { ok: true, data: data as TienLenRoom };
  }

  async joinSeat(
    roomCode: string,
    player: PlayerIdentity,
    seatIndex?: number
  ): Promise<TienLenActionResult<{ seatIndex: number; seatSecret: string; reconnected: boolean }>> {
    const code = roomCode.trim().toUpperCase();
    const { data, error } = await this.supabase.client.rpc('tl_join_seat', {
      p_room_code: code,
      p_player_id: player.id,
      p_player_name: player.name,
      p_is_guest: player.isGuest,
      p_seat_index: seatIndex ?? null,
    });

    if (error) {
      return { ok: false, error: this.formatError(error.message, error.code) };
    }

    const res = data as {
      ok?: boolean;
      error?: string;
      seatIndex?: number;
      seatSecret?: string;
      reconnected?: boolean;
    };

    if (!res?.ok || res.seatIndex === undefined || !res.seatSecret) {
      return { ok: false, error: res?.error || 'Không thể ngồi vào bàn.' };
    }

    this.saveSeatSecret(code, player.id, res.seatSecret);
    return {
      ok: true,
      data: {
        seatIndex: res.seatIndex,
        seatSecret: res.seatSecret,
        reconnected: !!res.reconnected,
      },
    };
  }

  async manageBot(
    roomCode: string,
    hostId: string,
    seatIndex: number,
    action: 'add' | 'remove'
  ): Promise<TienLenActionResult<void>> {
    const { data, error } = await this.supabase.client.rpc('tl_manage_bot', {
      p_room_code: roomCode.trim().toUpperCase(),
      p_host_id: hostId,
      p_seat_index: seatIndex,
      p_action: action,
    });

    if (error) return { ok: false, error: this.formatError(error.message, error.code) };
    const res = data as { ok?: boolean; error?: string };
    return res?.ok ? { ok: true } : { ok: false, error: res?.error || 'Thao tác Bot thất bại.' };
  }

  async leaveSeat(roomCode: string, playerId: string): Promise<void> {
    const code = roomCode.trim().toUpperCase();
    this.clearSeatSecret(code, playerId);
    try {
      await this.supabase.client.rpc('tl_leave_seat', {
        p_room_code: code,
        p_player_id: playerId,
      });
    } catch {
      // ignore
    }
  }

  async startRound(roomCode: string, hostId: string): Promise<TienLenActionResult<void>> {
    const { data, error } = await this.supabase.client.rpc('tl_start_round', {
      p_room_code: roomCode.trim().toUpperCase(),
      p_host_id: hostId,
    });

    if (error) return { ok: false, error: this.formatError(error.message, error.code) };
    const res = data as { ok?: boolean; error?: string };
    return res?.ok ? { ok: true } : { ok: false, error: res?.error || 'Không thể bắt đầu ván.' };
  }

  async getMyHand(
    roomCode: string,
    playerId: string,
    seatSecret: string
  ): Promise<{ ok: boolean; cards: CardId[]; seatIndex: number | null }> {
    const { data, error } = await this.supabase.client.rpc('tl_get_my_hand', {
      p_room_code: roomCode.trim().toUpperCase(),
      p_player_id: playerId,
      p_seat_secret: seatSecret,
    });

    if (error || !data) {
      return { ok: false, cards: [], seatIndex: null };
    }

    const res = data as { ok?: boolean; cards?: CardId[]; seatIndex?: number | null };
    return {
      ok: !!res.ok,
      cards: Array.isArray(res.cards) ? res.cards.map(Number) : [],
      seatIndex: res.seatIndex ?? null,
    };
  }

  async playCards(
    roomCode: string,
    playerId: string,
    seatSecret: string,
    cards: CardId[]
  ): Promise<TienLenActionResult<void>> {
    const { data, error } = await this.supabase.client.rpc('tl_play_cards', {
      p_room_code: roomCode.trim().toUpperCase(),
      p_player_id: playerId,
      p_seat_secret: seatSecret,
      p_cards: cards,
    });

    if (error) return { ok: false, error: this.formatError(error.message, error.code) };
    const res = data as { ok?: boolean; error?: string };
    return res?.ok ? { ok: true } : { ok: false, error: res?.error || 'Không thể đánh bài.' };
  }

  async passTurn(
    roomCode: string,
    playerId: string,
    seatSecret: string
  ): Promise<TienLenActionResult<void>> {
    const { data, error } = await this.supabase.client.rpc('tl_pass_turn', {
      p_room_code: roomCode.trim().toUpperCase(),
      p_player_id: playerId,
      p_seat_secret: seatSecret,
    });

    if (error) return { ok: false, error: this.formatError(error.message, error.code) };
    const res = data as { ok?: boolean; error?: string };
    return res?.ok ? { ok: true } : { ok: false, error: res?.error || 'Không thể bỏ lượt.' };
  }

  async stepBotOrTimeout(roomCode: string): Promise<void> {
    try {
      await this.supabase.client.rpc('tl_step_bot_or_timeout', {
        p_room_code: roomCode.trim().toUpperCase(),
      });
    } catch {
      // ignore transient conflicts
    }
  }

  subscribeRoom(
    roomCode: string,
    presenceInfo: TienLenPresence,
    callbacks: {
      onRoomUpdate: (room: TienLenRoom) => void;
      onRoomDeleted: () => void;
      onPresenceChange: (users: TienLenPresence[]) => void;
      onReaction: (event: TienLenReactionEvent) => void;
    }
  ): RealtimeChannel {
    const code = roomCode.trim().toUpperCase();
    const channel = this.supabase.client.channel(`tien-len-room:${code}`, {
      config: {
        presence: { key: presenceInfo.id },
        broadcast: { self: true },
      },
    });

    channel
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'tien_len_rooms',
          filter: `room_code=eq.${code}`,
        },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            callbacks.onRoomDeleted();
          } else if (payload.new) {
            callbacks.onRoomUpdate(payload.new as TienLenRoom);
          }
        }
      )
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState<TienLenPresence>();
        const list: TienLenPresence[] = [];
        const seen = new Set<string>();
        for (const entries of Object.values(state)) {
          for (const entry of entries) {
            if (!seen.has(entry.id)) {
              seen.add(entry.id);
              list.push(entry);
            }
          }
        }
        callbacks.onPresenceChange(list);
      })
      .on('broadcast', { event: 'reaction' }, ({ payload }) => {
        if (payload) {
          callbacks.onReaction(payload as TienLenReactionEvent);
        }
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await channel.track(presenceInfo);
        }
      });

    return channel;
  }

  async sendReaction(channel: RealtimeChannel | null, event: TienLenReactionEvent): Promise<void> {
    if (!channel) return;
    await channel.send({
      type: 'broadcast',
      event: 'reaction',
      payload: event,
    });
  }

  async unsubscribe(channel: RealtimeChannel | null): Promise<void> {
    if (!channel) return;
    await this.supabase.client.removeChannel(channel);
  }
}
