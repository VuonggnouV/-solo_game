import { Injectable, inject, signal } from '@angular/core';
import { RealtimeChannel } from '@supabase/supabase-js';
import { VOICE_CONFIG } from '../config/voice.config';
import { SupabaseService } from './supabase.service';
import { ToastService } from './toast.service';

type VoiceSignalPayload =
  | { type: 'voice_join'; from: string; micOn: boolean }
  | { type: 'voice_mic_state'; from: string; micOn: boolean }
  | { type: 'voice_leave'; from: string }
  | { type: 'voice_offer'; from: string; to: string; sdp: RTCSessionDescriptionInit }
  | { type: 'voice_answer'; from: string; to: string; sdp: RTCSessionDescriptionInit }
  | { type: 'voice_ice'; from: string; to: string; candidate: RTCIceCandidateInit };

interface PeerEntry {
  pc: RTCPeerConnection;
  audioEl: HTMLAudioElement;
  pendingIce: RTCIceCandidateInit[];
  analyser?: AnalyserNode;
  sourceNode?: MediaStreamAudioSourceNode;
  iceRestarted?: boolean;
}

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

  private channel: RealtimeChannel | null = null;
  private myId = '';
  private localStream: MediaStream | null = null;
  private sharedAudioCtx: AudioContext | null = null;
  private localAnalyser: AnalyserNode | null = null;
  private localSourceNode: MediaStreamAudioSourceNode | null = null;
  private peers = new Map<string, PeerEntry>();
  private levelPollTimer: ReturnType<typeof setInterval> | null = null;
  private isJoined = false;
  private resolvedIceServers: RTCIceServer[] = [
    ...VOICE_CONFIG.defaultStunServers,
    ...VOICE_CONFIG.customIceServers,
  ];
  private iceServersPromise: Promise<RTCIceServer[]> | null = null;
  private natToastShown = false;
  private readonly onUserGestureUnlock = () => {
    this.unlockRemoteAudio();
  };

  private loadIceServers(): Promise<RTCIceServer[]> {
    if (this.iceServersPromise) return this.iceServersPromise;
    this.iceServersPromise = (async () => {
      const base = [...VOICE_CONFIG.defaultStunServers, ...VOICE_CONFIG.customIceServers];

      if (VOICE_CONFIG.xirsys?.ident && VOICE_CONFIG.xirsys?.secret && VOICE_CONFIG.xirsys?.channel) {
        try {
          const { path, ident, secret, channel } = VOICE_CONFIG.xirsys;
          const res = await fetch(`${path}/_turn/${channel}`, {
            method: 'PUT',
            headers: {
              Authorization: `Basic ${btoa(`${ident}:${secret}`)}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ format: 'urls' }),
          });
          if (res.ok) {
            const json = (await res.json()) as {
              s?: string;
              v?: { iceServers?: RTCIceServer | RTCIceServer[] };
            };
            const raw = json?.v?.iceServers;
            if (raw) {
              const xirsysServers = Array.isArray(raw) ? raw : [raw];
              this.resolvedIceServers = [
                ...VOICE_CONFIG.defaultStunServers,
                ...xirsysServers,
                ...VOICE_CONFIG.customIceServers,
              ];
              return this.resolvedIceServers;
            }
          }
        } catch {
          // Fallback below
        }
      }

      if (VOICE_CONFIG.meteredTurnUrl) {
        try {
          const res = await fetch(VOICE_CONFIG.meteredTurnUrl);
          if (res.ok) {
            const dynamicServers = (await res.json()) as RTCIceServer[];
            if (Array.isArray(dynamicServers) && dynamicServers.length > 0) {
              this.resolvedIceServers = [
                ...VOICE_CONFIG.defaultStunServers,
                ...dynamicServers,
                ...VOICE_CONFIG.customIceServers,
              ];
              return this.resolvedIceServers;
            }
          }
        } catch {
          // Fallback to configured STUN/custom TURN
        }
      }

      this.resolvedIceServers = base;
      return base;
    })();
    return this.iceServersPromise;
  }

  async joinRoom(channelKey: string, myPlayerId: string): Promise<void> {
    if (this.isJoined && this.myId === myPlayerId && this.channel) return;
    this.leaveRoom();

    this.myId = myPlayerId;
    this.isJoined = true;
    this.natToastShown = false;
    await this.loadIceServers();

    const ch = this.supabase.client.channel(`voice:${channelKey}`, {
      config: { broadcast: { self: false } },
    });

    ch.on('broadcast', { event: 'voice_signal' }, (msg) => {
      const payload = msg['payload'] as VoiceSignalPayload | undefined;
      if (!payload || payload.from === this.myId) return;
      void this.handleSignal(payload);
    });

    ch.subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        void this.sendSignal({
          type: 'voice_join',
          from: this.myId,
          micOn: this.micEnabled(),
        });
      }
    });

    this.channel = ch;
    window.addEventListener('pointerdown', this.onUserGestureUnlock, { passive: true });
    window.addEventListener('keydown', this.onUserGestureUnlock, { passive: true });
    this.startLevelMonitor();
  }

  leaveRoom(): void {
    if (this.channel && this.myId) {
      void this.sendSignal({ type: 'voice_leave', from: this.myId });
    }
    this.isJoined = false;
    this.micEnabled.set(false);
    this.connecting.set(false);
    this.activeMicIds.set(new Set());
    this.speakingIds.set(new Set());

    if (this.levelPollTimer) {
      clearInterval(this.levelPollTimer);
      this.levelPollTimer = null;
    }

    for (const [peerId] of this.peers) {
      this.closePeer(peerId);
    }
    this.peers.clear();

    if (this.localStream) {
      for (const track of this.localStream.getTracks()) {
        track.stop();
      }
      this.localStream = null;
    }

    window.removeEventListener('pointerdown', this.onUserGestureUnlock);
    window.removeEventListener('keydown', this.onUserGestureUnlock);

    if (this.localSourceNode) {
      try {
        this.localSourceNode.disconnect();
      } catch {}
      this.localSourceNode = null;
    }
    this.localAnalyser = null;

    if (this.sharedAudioCtx) {
      void this.sharedAudioCtx.close().catch(() => {});
      this.sharedAudioCtx = null;
    }

    if (this.channel) {
      void this.supabase.client.removeChannel(this.channel);
      this.channel = null;
    }
  }

  async toggleMic(): Promise<void> {
    if (!this.isJoined || !this.myId) return;

    // Turning OFF
    if (this.micEnabled()) {
      this.micEnabled.set(false);
      if (this.localStream) {
        for (const track of this.localStream.getAudioTracks()) {
          track.enabled = false;
        }
      }
      this.setPeerMicState(this.myId, false);
      this.speakingIds.update((prev) => {
        if (!prev.has(this.myId)) return prev;
        const next = new Set(prev);
        next.delete(this.myId);
        return next;
      });
      await this.sendSignal({ type: 'voice_mic_state', from: this.myId, micOn: false });
      return;
    }

    // Turning ON
    if (!navigator.mediaDevices?.getUserMedia) {
      this.toast.show('Trình duyệt không hỗ trợ Micro (cần HTTPS).', 'warning');
      return;
    }

    this.connecting.set(true);
    try {
      if (!this.localStream) {
        this.localStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          video: false,
        });
        this.setupLocalAnalyser(this.localStream);
        // Attach local audio track to ALL existing peer connections and renegotiate!
        for (const [peerId, entry] of this.peers) {
          const senders = entry.pc.getSenders();
          let addedNewTrack = false;
          for (const track of this.localStream.getAudioTracks()) {
            const alreadyAdded = senders.some((s) => s.track?.id === track.id);
            if (!alreadyAdded) {
              entry.pc.addTrack(track, this.localStream);
              addedNewTrack = true;
            }
          }
          if (addedNewTrack) {
            await this.createAndSendOffer(peerId, entry);
          }
        }
      } else {
        for (const track of this.localStream.getAudioTracks()) {
          track.enabled = true;
        }
      }

      // Unlock any remote <audio> elements on this user gesture (important for iOS Safari)
      this.unlockRemoteAudio();

      this.micEnabled.set(true);
      this.setPeerMicState(this.myId, true);
      await this.sendSignal({ type: 'voice_mic_state', from: this.myId, micOn: true });
    } catch {
      this.toast.show('Không thể bật Mic — hãy cấp quyền Micro cho trình duyệt.', 'warning');
    } finally {
      this.connecting.set(false);
    }
  }

  toggleSpeaker(): void {
    const next = !this.speakerMuted();
    this.speakerMuted.set(next);
    this.unlockRemoteAudio();
    for (const entry of this.peers.values()) {
      entry.audioEl.muted = next;
    }
  }

  isMicOn(playerId: string): boolean {
    return this.activeMicIds().has(playerId);
  }

  isSpeaking(playerId: string): boolean {
    return this.speakingIds().has(playerId);
  }

  private ensureAudioContext(): AudioContext | null {
    try {
      if (!this.sharedAudioCtx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return null;
        this.sharedAudioCtx = new AudioCtx();
      }
      if (this.sharedAudioCtx.state === 'suspended') {
        void this.sharedAudioCtx.resume().catch(() => {});
      }
      return this.sharedAudioCtx;
    } catch {
      return null;
    }
  }

  private unlockRemoteAudio(): void {
    if (this.sharedAudioCtx?.state === 'suspended') {
      void this.sharedAudioCtx.resume().catch(() => {});
    }
    for (const entry of this.peers.values()) {
      if (entry.audioEl.srcObject && entry.audioEl.paused) {
        void entry.audioEl.play().catch(() => {});
      }
    }
  }

  private async handleSignal(payload: VoiceSignalPayload): Promise<void> {
    switch (payload.type) {
      case 'voice_join': {
        this.setPeerMicState(payload.from, payload.micOn);
        const entry = this.getOrCreatePeer(payload.from);
        await this.sendSignal({
          type: 'voice_mic_state',
          from: this.myId,
          micOn: this.micEnabled(),
        });
        if (this.myId < payload.from) {
          await this.createAndSendOffer(payload.from, entry);
        }
        break;
      }

      case 'voice_mic_state': {
        this.setPeerMicState(payload.from, payload.micOn);
        if (payload.micOn && !this.peers.has(payload.from)) {
          const entry = this.getOrCreatePeer(payload.from);
          if (this.myId < payload.from) {
            await this.createAndSendOffer(payload.from, entry);
          }
        }
        break;
      }

      case 'voice_leave': {
        this.setPeerMicState(payload.from, false);
        this.closePeer(payload.from);
        break;
      }

      case 'voice_offer': {
        if (payload.to !== this.myId) return;
        const entry = this.getOrCreatePeer(payload.from);
        const polite = this.myId > payload.from;
        if (entry.pc.signalingState !== 'stable') {
          if (!polite) return;
          await entry.pc.setLocalDescription({ type: 'rollback' }).catch(() => {});
        }
        await entry.pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
        await this.flushPendingIce(entry);
        const answer = await entry.pc.createAnswer();
        await entry.pc.setLocalDescription(answer);
        await this.sendSignal({
          type: 'voice_answer',
          from: this.myId,
          to: payload.from,
          sdp: answer,
        });
        break;
      }

      case 'voice_answer': {
        if (payload.to !== this.myId) return;
        const entry = this.peers.get(payload.from);
        if (!entry) return;
        if (entry.pc.signalingState === 'have-local-offer') {
          await entry.pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
          await this.flushPendingIce(entry);
        }
        break;
      }

      case 'voice_ice': {
        if (payload.to !== this.myId) return;
        const entry = this.peers.get(payload.from);
        if (!entry) return;
        if (entry.pc.remoteDescription) {
          await entry.pc.addIceCandidate(new RTCIceCandidate(payload.candidate)).catch(() => {});
        } else {
          entry.pendingIce.push(payload.candidate);
        }
        break;
      }
    }
  }

  private getOrCreatePeer(peerId: string): PeerEntry {
    const existing = this.peers.get(peerId);
    if (existing) return existing;

    const pc = new RTCPeerConnection({ iceServers: this.resolvedIceServers });
    const audioEl = document.createElement('audio');
    audioEl.autoplay = true;
    audioEl.setAttribute('playsinline', '');
    audioEl.muted = this.speakerMuted();
    audioEl.style.display = 'none';
    document.body.appendChild(audioEl);

    const entry: PeerEntry = { pc, audioEl, pendingIce: [] };
    this.peers.set(peerId, entry);

    if (this.localStream) {
      for (const track of this.localStream.getAudioTracks()) {
        pc.addTrack(track, this.localStream);
      }
    }

    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        void this.sendSignal({
          type: 'voice_ice',
          from: this.myId,
          to: peerId,
          candidate: ev.candidate.toJSON(),
        });
      }
    };

    pc.ontrack = (ev) => {
      const remoteStream = ev.streams[0] ?? new MediaStream([ev.track]);
      audioEl.srcObject = remoteStream;
      void audioEl.play().catch(() => {});
      this.setupRemoteAnalyser(entry, remoteStream);
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed') {
        if (!entry.iceRestarted) {
          entry.iceRestarted = true;
          void this.createAndSendOffer(peerId, entry, true);
          return;
        }
        if (!this.natToastShown) {
          this.natToastShown = true;
          const hasTurn = this.resolvedIceServers.some((s) =>
            Array.isArray(s.urls)
              ? s.urls.some((u) => u.startsWith('turn'))
              : typeof s.urls === 'string' && s.urls.startsWith('turn')
          );
          this.toast.show(
            hasTurn
              ? 'Kết nối thoại với người chơi khác bị gián đoạn.'
              : 'Mạng chặn thoại P2P (khác Wi-Fi/4G). Cần cấu hình TURN server trong voice.config.ts.',
            'warning'
          );
        }
        this.closePeer(peerId);
      } else if (pc.connectionState === 'closed') {
        this.closePeer(peerId);
      }
    };

    return entry;
  }

  private async createAndSendOffer(
    peerId: string,
    entry: PeerEntry,
    iceRestart = false
  ): Promise<void> {
    try {
      const offer = await entry.pc.createOffer({ offerToReceiveAudio: true, iceRestart });
      await entry.pc.setLocalDescription(offer);
      await this.sendSignal({
        type: 'voice_offer',
        from: this.myId,
        to: peerId,
        sdp: offer,
      });
    } catch {
      // Ignore transient renegotiation errors
    }
  }

  private async flushPendingIce(entry: PeerEntry): Promise<void> {
    const list = entry.pendingIce.splice(0, entry.pendingIce.length);
    for (const c of list) {
      await entry.pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
    }
  }

  private closePeer(peerId: string): void {
    const entry = this.peers.get(peerId);
    if (!entry) return;
    entry.pc.close();
    entry.audioEl.srcObject = null;
    entry.audioEl.remove();
    if (entry.sourceNode) {
      try {
        entry.sourceNode.disconnect();
      } catch {}
    }
    this.peers.delete(peerId);
  }

  private setPeerMicState(playerId: string, on: boolean): void {
    this.activeMicIds.update((prev) => {
      const next = new Set(prev);
      if (on) next.add(playerId);
      else next.delete(playerId);
      return next;
    });
  }

  private setupLocalAnalyser(stream: MediaStream): void {
    try {
      const ctx = this.ensureAudioContext();
      if (!ctx) return;
      if (this.localSourceNode) {
        try {
          this.localSourceNode.disconnect();
        } catch {}
      }
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.3;
      src.connect(analyser);
      this.localSourceNode = src;
      this.localAnalyser = analyser;
    } catch {
      // AudioContext optional
    }
  }

  private setupRemoteAnalyser(entry: PeerEntry, stream: MediaStream): void {
    try {
      const ctx = this.ensureAudioContext();
      if (!ctx) return;
      if (entry.sourceNode) {
        try {
          entry.sourceNode.disconnect();
        } catch {}
      }
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.3;
      src.connect(analyser);
      entry.sourceNode = src;
      entry.analyser = analyser;
    } catch {
      // AudioContext optional
    }
  }

  private startLevelMonitor(): void {
    if (this.levelPollTimer) clearInterval(this.levelPollTimer);
    const buf = new Uint8Array(256);
    const readRmsLevel = (analyser?: AnalyserNode | null): number => {
      if (!analyser) return 0;
      if (this.sharedAudioCtx?.state === 'suspended') return 0;
      analyser.getByteTimeDomainData(buf);
      let sumSq = 0;
      for (let i = 0; i < buf.length; i++) {
        const centered = buf[i] - 128;
        sumSq += centered * centered;
      }
      return Math.sqrt(sumSq / buf.length);
    };

    const SPEAKING_THRESHOLD = 2.2;

    this.levelPollTimer = setInterval(() => {
      const nextSpeaking = new Set<string>();
      if (this.micEnabled() && readRmsLevel(this.localAnalyser) > SPEAKING_THRESHOLD) {
        nextSpeaking.add(this.myId);
      }
      for (const [peerId, entry] of this.peers) {
        if (this.activeMicIds().has(peerId) && readRmsLevel(entry.analyser) > SPEAKING_THRESHOLD) {
          nextSpeaking.add(peerId);
        }
      }
      this.speakingIds.set(nextSpeaking);
    }, 80);
  }

  private async sendSignal(payload: VoiceSignalPayload): Promise<void> {
    if (!this.channel) return;
    await this.channel.send({
      type: 'broadcast',
      event: 'voice_signal',
      payload,
    });
  }
}
