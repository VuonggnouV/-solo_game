import { Injectable, inject, signal } from '@angular/core';
import AgoraRTC, {
  IAgoraRTCClient,
  ILocalAudioTrack,
  IRemoteAudioTrack,
} from 'agora-rtc-sdk-ng';
import { VOICE_CONFIG } from '../config/voice.config';
import { SupabaseService } from './supabase.service';
import { ToastService } from './toast.service';

AgoraRTC.setLogLevel(3); // Errors & warnings only

@Injectable({
  providedIn: 'root',
})
export class VoiceChatService {
  private readonly supabase = inject(SupabaseService);
  private readonly toast = inject(ToastService);

  readonly micEnabled = signal<boolean>(false);
  readonly speakerMuted = signal<boolean>(false);
  readonly connecting = signal<boolean>(false);
  readonly activeMicIds = signal<Set<string>>(new Set());
  readonly speakingIds = signal<Set<string>>(new Set());

  private client: IAgoraRTCClient | null = null;
  private localAudioTrack: ILocalAudioTrack | null = null;
  private remoteAudioTracks = new Map<string, IRemoteAudioTrack>();
  private channelName = '';
  private myId = '';
  private isJoined = false;
  private agoraJoined = false;
  private joinPromise: Promise<boolean> | null = null;

  private readonly onUserGestureUnlock = () => {
    this.resumeRemoteAudio();
  };

  async joinRoom(channelKey: string, myPlayerId: string): Promise<void> {
    const sanitized = channelKey
      .replace(/[^a-zA-Z0-9!#$%&()+\-:;<=.?@[\]^_{}|~, ]/g, '_')
      .slice(0, 64);

    if (this.isJoined && this.myId === myPlayerId && this.channelName === sanitized) {
      return;
    }

    await this.leaveRoom();

    this.myId = myPlayerId;
    this.channelName = sanitized;
    this.isJoined = true;

    window.addEventListener('pointerdown', this.onUserGestureUnlock, { passive: true });
    window.addEventListener('keydown', this.onUserGestureUnlock, { passive: true });

    // Join Agora channel immediately so we can hear remote players even when our mic is OFF
    void this.ensureAgoraJoined();
  }

  async leaveRoom(): Promise<void> {
    this.isJoined = false;
    this.agoraJoined = false;
    this.joinPromise = null;
    this.channelName = '';
    this.micEnabled.set(false);
    this.connecting.set(false);
    this.activeMicIds.set(new Set());
    this.speakingIds.set(new Set());

    window.removeEventListener('pointerdown', this.onUserGestureUnlock);
    window.removeEventListener('keydown', this.onUserGestureUnlock);

    if (this.localAudioTrack) {
      try {
        this.localAudioTrack.stop();
        this.localAudioTrack.close();
      } catch {}
      this.localAudioTrack = null;
    }

    for (const track of this.remoteAudioTracks.values()) {
      try {
        track.stop();
      } catch {}
    }
    this.remoteAudioTracks.clear();

    if (this.client) {
      const c = this.client;
      this.client = null;
      try {
        c.removeAllListeners();
        await c.leave();
      } catch {}
    }
  }

  async toggleMic(): Promise<void> {
    if (!this.isJoined || !this.myId) return;

    // Turning OFF
    if (this.micEnabled()) {
      this.micEnabled.set(false);
      this.setPeerMicState(this.myId, false);
      this.removeSpeaking(this.myId);
      if (this.localAudioTrack) {
        try {
          if (this.client && this.agoraJoined) {
            await this.client.unpublish(this.localAudioTrack);
          }
          await this.localAudioTrack.setEnabled(false);
        } catch {}
      }
      return;
    }

    // Turning ON
    if (!navigator.mediaDevices?.getUserMedia) {
      this.toast.show('Trình duyệt không hỗ trợ Micro (cần HTTPS).', 'warning');
      return;
    }

    this.connecting.set(true);
    try {
      const connected = await this.ensureAgoraJoined();
      if (!connected || !this.client || !this.isJoined) {
        this.toast.show(
          'Không kết nối được Voice Server (kiểm tra Edge Function agora-token trên Supabase).',
          'warning'
        );
        return;
      }

      if (!this.localAudioTrack) {
        this.localAudioTrack = await AgoraRTC.createMicrophoneAudioTrack({
          AEC: true,
          ANS: true,
          AGC: true,
        });
      } else {
        await this.localAudioTrack.setEnabled(true);
      }

      await this.client.publish(this.localAudioTrack);
      this.resumeRemoteAudio();

      this.micEnabled.set(true);
      this.setPeerMicState(this.myId, true);
    } catch {
      this.toast.show('Không thể bật Mic — hãy cấp quyền Micro cho trình duyệt.', 'warning');
    } finally {
      this.connecting.set(false);
    }
  }

  toggleSpeaker(): void {
    const next = !this.speakerMuted();
    this.speakerMuted.set(next);
    for (const track of this.remoteAudioTracks.values()) {
      try {
        track.setVolume(next ? 0 : 100);
        if (!next) track.play();
      } catch {}
    }
  }

  isMicOn(playerId: string): boolean {
    return this.activeMicIds().has(playerId);
  }

  isSpeaking(playerId: string): boolean {
    return this.speakingIds().has(playerId);
  }

  private async ensureAgoraJoined(): Promise<boolean> {
    if (!this.isJoined || !this.channelName || !this.myId) return false;
    if (this.agoraJoined && this.client) return true;
    if (this.joinPromise) return this.joinPromise;

    this.joinPromise = (async () => {
      try {
        const { data, error } = await this.supabase.client.functions.invoke<{
          token?: string;
          appId?: string;
          error?: string;
        }>(VOICE_CONFIG.agoraTokenFunction, {
          body: {
            channelName: this.channelName,
            uid: this.myId,
          },
        });

        if (error || !data?.token || !this.isJoined) {
          return false;
        }

        const client = AgoraRTC.createClient({ mode: 'rtc', codec: 'vp8' });
        client.enableAudioVolumeIndicator();

        client.on('user-published', async (user, mediaType) => {
          if (mediaType !== 'audio') return;
          try {
            await client.subscribe(user, 'audio');
            const uid = String(user.uid);
            const track = user.audioTrack;
            if (track) {
              this.remoteAudioTracks.set(uid, track);
              track.setVolume(this.speakerMuted() ? 0 : 100);
              track.play();
            }
            this.setPeerMicState(uid, true);
          } catch {}
        });

        client.on('user-unpublished', (user, mediaType) => {
          if (mediaType !== 'audio') return;
          const uid = String(user.uid);
          const track = this.remoteAudioTracks.get(uid);
          if (track) {
            try {
              track.stop();
            } catch {}
            this.remoteAudioTracks.delete(uid);
          }
          this.setPeerMicState(uid, false);
          this.removeSpeaking(uid);
        });

        client.on('user-left', (user) => {
          const uid = String(user.uid);
          const track = this.remoteAudioTracks.get(uid);
          if (track) {
            try {
              track.stop();
            } catch {}
            this.remoteAudioTracks.delete(uid);
          }
          this.setPeerMicState(uid, false);
          this.removeSpeaking(uid);
        });

        client.on('volume-indicator', (volumes) => {
          const activeMics = this.activeMicIds();
          const nextSpeaking = new Set<string>();
          for (const v of volumes) {
            const rawUid = String(v.uid);
            const uid = rawUid === '0' || rawUid === this.myId ? this.myId : rawUid;
            if (v.level > 5 && activeMics.has(uid)) {
              nextSpeaking.add(uid);
            }
          }
          this.speakingIds.set(nextSpeaking);
        });

        await client.join(
          data.appId || VOICE_CONFIG.agoraAppId,
          this.channelName,
          data.token,
          this.myId
        );

        if (!this.isJoined) {
          await client.leave();
          return false;
        }

        this.client = client;
        this.agoraJoined = true;
        return true;
      } catch {
        return false;
      } finally {
        this.joinPromise = null;
      }
    })();

    return this.joinPromise;
  }

  private resumeRemoteAudio(): void {
    if (this.speakerMuted()) return;
    for (const track of this.remoteAudioTracks.values()) {
      try {
        track.setVolume(100);
        if (!track.isPlaying) {
          track.play();
        }
      } catch {}
    }
  }

  private setPeerMicState(playerId: string, on: boolean): void {
    this.activeMicIds.update((prev) => {
      const next = new Set(prev);
      if (on) next.add(playerId);
      else next.delete(playerId);
      return next;
    });
  }

  private removeSpeaking(playerId: string): void {
    this.speakingIds.update((prev) => {
      if (!prev.has(playerId)) return prev;
      const next = new Set(prev);
      next.delete(playerId);
      return next;
    });
  }
}
