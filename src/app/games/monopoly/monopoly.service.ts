import { Injectable, inject } from '@angular/core';
import { RealtimeChannel } from '@supabase/supabase-js';
import { PlayerIdentity } from '../../core/services/identity.service';
import { SupabaseService } from '../../core/services/supabase.service';
import {
  createWaitingGameState,
  getAvailableTokenColor,
  startMonopolyMatch,
} from './monopoly.engine';
import {
  MonopolyGameState,
  MonopolyPresence,
  MonopolyRoom,
  STARTING_CASH,
  TokenColorId,
} from './monopoly.models';

export interface MonopolyActionResult<T = MonopolyRoom> {
  ok: boolean;
  data?: T;
  error?: string;
}

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

@Injectable({
  providedIn: 'root',
})
export class MonopolyService {
  private readonly supabase = inject(SupabaseService);
  private readonly pendingDeleteTimers = new Map<string, ReturnType<typeof setTimeout>>();

  cancelScheduledRoomDelete(roomCode: string): void {
    const code = roomCode.trim().toUpperCase();
    const timer = this.pendingDeleteTimers.get(code);
    if (timer) {
      clearTimeout(timer);
      this.pendingDeleteTimers.delete(code);
    }
  }

  async markRoomAbandoned(roomCode: string, gameState: MonopolyGameState): Promise<void> {
    try {
      const nextState: MonopolyGameState = {
        ...gameState,
        extData: {
          ...(gameState.extData ?? {}),
          abandonedAt: Date.now(),
        },
      };
      await this.supabase.client
        .from('monopoly_rooms')
        .update({
          game_state: nextState,
          updated_at: new Date().toISOString(),
        })
        .eq('room_code', roomCode.trim().toUpperCase());
    } catch {
      // Ignore
    }
  }

  /**
   * Wait 1 minute before deleting an empty / bot-only room so F5 reloads or quick reconnects never lose the match.
   * Uses exact updated_at comparison (immune to clock skew) + marks abandoned_at in game_state for closed-tab cleanup.
   */
  scheduleEmptyRoomDelete(roomCode: string, lastKnownUpdatedAt?: string, delayMs = 60_000): void {
    const code = roomCode.trim().toUpperCase();
    this.cancelScheduledRoomDelete(code);
    const timer = setTimeout(async () => {
      this.pendingDeleteTimers.delete(code);
      try {
        const { data } = await this.supabase.client
          .from('monopoly_rooms')
          .select('room_code, updated_at')
          .eq('room_code', code)
          .maybeSingle();
        if (!data) return;
        const dbUpdatedAt = String(data.updated_at ?? '');
        const unchanged = lastKnownUpdatedAt ? dbUpdatedAt === lastKnownUpdatedAt : false;
        const staleOver55s = dbUpdatedAt ? Date.now() - Date.parse(dbUpdatedAt) >= 55_000 : true;
        if (unchanged || staleOver55s) {
          await this.deleteRoom(code);
        }
      } catch {
        // Ignore cleanup errors
      }
    }, delayMs);
    this.pendingDeleteTimers.set(code, timer);
  }

  private generateRoomCode(): string {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += ROOM_CODE_ALPHABET[Math.floor(Math.random() * ROOM_CODE_ALPHABET.length)];
    }
    return code;
  }

  private formatError(message?: string, code?: string): string {
    if (code === 'PGRST205' || (message && message.includes('monopoly_rooms'))) {
      return 'Bảng monopoly_rooms chưa được tạo trên Supabase. Hãy chạy file supabase/schema.sql trong Supabase SQL Editor nhé!';
    }
    if (code === '42501') {
      return 'Bảng monopoly_rooms bị chặn quyền/RLS trên Supabase. Hãy chạy lại supabase/schema.sql trong SQL Editor.';
    }
    return message || 'Đã xảy ra lỗi kết nối phòng Cờ Tỉ Phú.';
  }

  async createRoom(player: PlayerIdentity): Promise<MonopolyActionResult<string>> {
    try {
      await this.supabase.client.rpc('cleanup_old_monopoly_rooms');
    } catch {
      // Ignore if cleanup RPC is not created yet
    }

    // Anti-spam: delete any previous stale waiting or solo-vs-bot rooms hosted by this same player
    try {
      const { data: ownRooms } = await this.supabase.client
        .from('monopoly_rooms')
        .select('room_code, status, game_state, updated_at')
        .eq('host_id', player.id);

      if (Array.isArray(ownRooms)) {
        const nowMs = Date.now();
        const codesToDelete = ownRooms
          .filter((r) => {
            const updatedMs = r.updated_at ? Date.parse(String(r.updated_at)) : 0;
            const inactiveOver1Min = !updatedMs || nowMs - updatedMs >= 60_000;
            if (!inactiveOver1Min) return false;
            if (r.status === 'waiting') return true;
            const players = (r.game_state as MonopolyGameState | null)?.players ?? [];
            const otherHumans = players.filter((p) => !p.isBot && p.id !== player.id);
            return otherHumans.length === 0;
          })
          .map((r) => String(r.room_code));

        if (codesToDelete.length > 0) {
          await this.supabase.client
            .from('monopoly_rooms')
            .delete()
            .in('room_code', codesToDelete);
        }
      }
    } catch {
      // Ignore
    }

    const nowIso = new Date().toISOString();
    const initialState = createWaitingGameState({
      id: player.id,
      name: player.name,
      isGuest: player.isGuest,
      username: player.username,
    });

    for (let attempt = 0; attempt < 4; attempt++) {
      const roomCode = this.generateRoomCode();
      const { data, error } = await this.supabase.client
        .from('monopoly_rooms')
        .insert({
          room_code: roomCode,
          host_id: player.id,
          status: 'waiting',
          game_state: initialState,
          updated_at: nowIso,
        })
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

  async getRoom(rawCode: string): Promise<MonopolyActionResult<MonopolyRoom>> {
    const code = rawCode.trim().toUpperCase();
    const { data, error } = await this.supabase.client
      .from('monopoly_rooms')
      .select('*')
      .eq('room_code', code)
      .maybeSingle();

    if (error) return { ok: false, error: this.formatError(error.message, error.code) };
    if (!data) return { ok: false, error: `Không tìm thấy phòng Cờ Tỉ Phú "${code}".` };
    return { ok: true, data: data as MonopolyRoom };
  }

  async joinRoom(rawCode: string, player: PlayerIdentity): Promise<MonopolyActionResult<MonopolyRoom>> {
    this.cancelScheduledRoomDelete(rawCode);
    for (let attempt = 0; attempt < 4; attempt++) {
      const fetched = await this.getRoom(rawCode);
      if (!fetched.ok || !fetched.data) return fetched;

      const room = fetched.data;
      const state = room.game_state;

      // 1. Check explicit abandonedAt flag (works for ALL rooms even if browser tab was closed!)
      const abandonedAt = Number(state.extData?.['abandonedAt'] ?? 0);
      if (abandonedAt > 0) {
        if (Date.now() - abandonedAt >= 60_000) {
          await this.deleteRoom(room.room_code);
          return {
            ok: false,
            error: `Phòng "${room.room_code}" đã đóng do không còn người chơi quá 1 phút.`,
          };
        }
        // Rejoined within 1 minute -> clear abandonedAt so room stays alive!
        const nextExt = { ...(state.extData ?? {}) };
        delete nextExt['abandonedAt'];
        const revivedState: MonopolyGameState = { ...state, extData: nextExt };
        const savedRevive = await this.saveRoomState(room.room_code, revivedState);
        if (savedRevive.ok && savedRevive.data) {
          if (savedRevive.data.game_state.players.some((p) => p.id === player.id)) {
            return savedRevive;
          }
          continue;
        }
      }

      // 2. Auto-expire abandoned solo-vs-bot playing rooms inactive for > 1 minute (even on hard tab close!)
      if (room.status === 'playing' && room.updated_at) {
        const humanPlayers = state.players.filter((p) => !p.isBot);
        const idleMs = Date.now() - Date.parse(room.updated_at);
        if (humanPlayers.length <= 1 && idleMs >= 60_000) {
          await this.deleteRoom(room.room_code);
          return {
            ok: false,
            error: `Phòng "${room.room_code}" đã đóng do không có người chơi quá 1 phút.`,
          };
        }
      }

      // Already in players list?
      if (state.players.some((p) => p.id === player.id)) {
        return { ok: true, data: room };
      }

      // Room waiting and has space (< 4 players)?
      if (room.status === 'waiting' && state.players.length < 4) {
        const nextState: MonopolyGameState = {
          ...state,
          version: (state.version ?? 0) + 1,
          players: [
            ...state.players,
            {
              id: player.id,
              name: player.name,
              isGuest: player.isGuest,
              username: player.username,
              tokenColor: getAvailableTokenColor(state.players),
              cash: STARTING_CASH,
              position: 0,
              isJailed: false,
              jailTurns: 0,
              getOutOfJailCards: [],
              skipNextTurn: false,
              bankrupt: false,
              afkCount: 0,
              consecutiveDoubles: 0,
            },
          ],
          lastMessage: `${player.name} vừa vào phòng chờ!`,
        };

        // Optimistic lock on updated_at so simultaneous joins never overwrite each other!
        const { data, error } = await this.supabase.client
          .from('monopoly_rooms')
          .update({
            status: nextState.status,
            game_state: nextState,
            updated_at: new Date().toISOString(),
          })
          .eq('room_code', room.room_code.toUpperCase())
          .eq('updated_at', room.updated_at)
          .select('*')
          .maybeSingle();

        if (!error && data) {
          return { ok: true, data: data as MonopolyRoom };
        }
        // Conflict with another join/host action -> retry with fresh state!
        continue;
      }

      // Room already playing or full (>= 4 players) -> enters as spectator
      return { ok: true, data: room };
    }

    return this.getRoom(rawCode);
  }

  async selectTokenColor(
    room: MonopolyRoom,
    playerId: string,
    color: TokenColorId
  ): Promise<MonopolyActionResult<MonopolyRoom>> {
    const fresh = await this.getRoom(room.room_code);
    const current = fresh.ok && fresh.data ? fresh.data : room;
    const state = current.game_state;
    if (current.status !== 'waiting') return { ok: true, data: current };
    const takenByOther = state.players.some((p) => p.id !== playerId && p.tokenColor === color);
    if (takenByOther) {
      return { ok: false, error: 'Màu quân cờ này đã có người chọn.' };
    }

    const nextState: MonopolyGameState = {
      ...state,
      version: (state.version ?? 0) + 1,
      players: state.players.map((p) => (p.id === playerId ? { ...p, tokenColor: color } : p)),
    };

    return this.saveRoomState(current.room_code, nextState);
  }

  async startGame(room: MonopolyRoom): Promise<MonopolyActionResult<MonopolyRoom>> {
    // Always fetch latest DB room before starting so newly joined players are NEVER dropped!
    const fresh = await this.getRoom(room.room_code);
    const current = fresh.ok && fresh.data ? fresh.data : room;
    if (current.game_state.players.length < 2) {
      return { ok: false, error: 'Cần ít nhất 2 người chơi để bắt đầu ván đấu.' };
    }
    const startedState = startMonopolyMatch(current.game_state);
    return this.saveRoomState(current.room_code, startedState);
  }

  async touchRoomHeartbeat(roomCode: string): Promise<void> {
    try {
      await this.supabase.client
        .from('monopoly_rooms')
        .update({ updated_at: new Date().toISOString() })
        .eq('room_code', roomCode.toUpperCase())
        .eq('status', 'waiting');
    } catch {
      // Ignore heartbeat failures
    }
  }

  async saveRoomState(
    roomCode: string,
    gameState: MonopolyGameState
  ): Promise<MonopolyActionResult<MonopolyRoom>> {
    const { data, error } = await this.supabase.client
      .from('monopoly_rooms')
      .update({
        status: gameState.status,
        game_state: gameState,
        updated_at: new Date().toISOString(),
      })
      .eq('room_code', roomCode.toUpperCase())
      .select('*')
      .single();

    if (error) return { ok: false, error: this.formatError(error.message, error.code) };
    return { ok: true, data: data as MonopolyRoom };
  }

  subscribeToRoom(
    roomCode: string,
    player: PlayerIdentity,
    isPlayer: boolean,
    callbacks: {
      onRoomChange: (room: MonopolyRoom) => void;
      onPresenceSync: (presences: MonopolyPresence[]) => void;
      onReactionBroadcast: (payload: { text: string; senderName: string; senderId: string }) => void;
      onDiceRollBroadcast?: (payload: { rollerId: string; state: 'rolling' | 'stop' }) => void;
      onSubscribed?: () => void;
    }
  ): RealtimeChannel {
    const code = roomCode.toUpperCase();
    const channel = this.supabase.client.channel(`monopoly-room:${code}`, {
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
          table: 'monopoly_rooms',
          filter: `room_code=eq.${code}`,
        },
        (payload) => {
          if (payload.new && typeof payload.new === 'object' && 'room_code' in payload.new) {
            callbacks.onRoomChange(payload.new as MonopolyRoom);
          }
        }
      )
      .on('broadcast', { event: 'monopoly_sync' }, (payload) => {
        const data = payload['payload'] as { room?: MonopolyRoom } | undefined;
        if (data?.room && data.room.room_code === code) {
          callbacks.onRoomChange(data.room);
        }
      })
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState<MonopolyPresence>();
        const flat: MonopolyPresence[] = [];
        for (const entries of Object.values(state)) {
          for (const entry of entries) flat.push(entry);
        }
        callbacks.onPresenceSync(flat);
      })
      .on('broadcast', { event: 'reaction' }, (payload) => {
        const data = payload['payload'] as
          | { text?: string; senderName?: string; senderId?: string }
          | undefined;
        if (data?.text) {
          callbacks.onReactionBroadcast({
            text: data.text,
            senderName: data.senderName ?? 'Người chơi',
            senderId: data.senderId ?? '',
          });
        }
      })
      .on('broadcast', { event: 'dice_roll' }, (payload) => {
        const data = payload['payload'] as
          | { rollerId?: string; state?: 'rolling' | 'stop' }
          | undefined;
        if (data?.rollerId && data?.state) {
          callbacks.onDiceRollBroadcast?.({
            rollerId: data.rollerId,
            state: data.state,
          });
        }
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await channel.track({
            player_id: player.id,
            player_name: player.name,
            is_player: isPlayer,
            joined_at: new Date().toISOString(),
          } satisfies MonopolyPresence);
          callbacks.onSubscribed?.();
        }
      });

    return channel;
  }

  async broadcastRoomState(channel: RealtimeChannel | null, room: MonopolyRoom): Promise<void> {
    if (!channel) return;
    await channel.send({
      type: 'broadcast',
      event: 'monopoly_sync',
      payload: { room },
    });
  }

  async sendReaction(
    channel: RealtimeChannel | null,
    text: string,
    senderName: string,
    senderId: string
  ): Promise<void> {
    if (!channel) return;
    await channel.send({
      type: 'broadcast',
      event: 'reaction',
      payload: { text, senderName, senderId },
    });
  }

  async broadcastDiceRolling(
    channel: RealtimeChannel | null,
    rollerId: string,
    state: 'rolling' | 'stop'
  ): Promise<void> {
    if (!channel) return;
    await channel.send({
      type: 'broadcast',
      event: 'dice_roll',
      payload: { rollerId, state },
    });
  }

  async deleteRoom(roomCode: string): Promise<void> {
    try {
      await this.supabase.client
        .from('monopoly_rooms')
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
