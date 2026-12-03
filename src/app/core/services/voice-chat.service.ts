import { Injectable, inject, signal } from '@angular/core';
import { RealtimeChannel } from '@supabase/supabase-js';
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
  audioCtx?: AudioContext;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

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
  private localAnalyser: AnalyserNode | null = null;
  private localAudioCtx: AudioContext | null = null;
  private peers = new Map<string, PeerEntry>();
  private levelPollTimer: ReturnType<typeof setInterval> | null = null;
  private isJoined = false;

  async joinRoom(channelKey: string, myPlayerId: string): Promise<void> {
    if (this.isJoined && this.myId === myPlayerId && this.channel) return;
    this.leaveRoom();

    this.myId = myPlayerId;
    this.isJoined = true;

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

    if (this.localAudioCtx) {
      void this.localAudioCtx.close().catch(() => {});
      this.localAudioCtx = null;
      this.localAnalyser = null;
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
        // Attach local audio track to any existing peer connections
        for (const [peerId, entry] of this.peers) {
          const senders = entry.pc.getSenders();
          for (const track of this.localStream.getAudioTracks()) {
            const alreadyAdded = senders.some((s) => s.track?.id === track.id);
            if (!alreadyAdded) {
              entry.pc.addTrack(track, this.localStream);
            }
          }
          if (this.myId < peerId) {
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

  private unlockRemoteAudio(): void {
    if (this.localAudioCtx?.state === 'suspended') {
      void this.localAudioCtx.resume().catch(() => {});
    }
    for (const entry of this.peers.values()) {
      if (entry.audioCtx?.state === 'suspended') {
        void entry.audioCtx.resume().catch(() => {});
      }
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
        if (this.myId < payload.from) {
          await this.createAndSendOffer(payload.from, entry);
        } else {
          // Reply with our mic state so the smaller ID initiates offer
          await this.sendSignal({
            type: 'voice_mic_state',
            from: this.myId,
            micOn: this.micEnabled(),
          });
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

    const pc = new RTCPeerConnection(RTC_CONFIG);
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
      const [remoteStream] = ev.streams;
      if (!remoteStream) return;
      audioEl.srcObject = remoteStream;
      void audioEl.play().catch(() => {});
      this.setupRemoteAnalyser(entry, remoteStream);
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        this.closePeer(peerId);
      }
    };

    return entry;
  }

  private async createAndSendOffer(peerId: string, entry: PeerEntry): Promise<void> {
    try {
      const offer = await entry.pc.createOffer({ offerToReceiveAudio: true });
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
    if (entry.audioCtx) {
      void entry.audioCtx.close().catch(() => {});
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
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.3;
      src.connect(analyser);
      this.localAudioCtx = ctx;
      this.localAnalyser = analyser;
    } catch {
      // AudioContext optional
    }
  }

  private setupRemoteAnalyser(entry: PeerEntry, stream: MediaStream): void {
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.3;
      src.connect(analyser);
      entry.audioCtx = ctx;
      entry.analyser = analyser;
    } catch {
      // AudioContext optional
    }
  }

  private startLevelMonitor(): void {
    if (this.levelPollTimer) clearInterval(this.levelPollTimer);
    const buf = new Uint8Array(256);
    const readRmsLevel = (analyser?: AnalyserNode | null, ctx?: AudioContext | null): number => {
      if (!analyser) return 0;
      if (ctx?.state === 'suspended') return 0;
      analyser.getByteTimeDomainData(buf);
      let sumSq = 0;
      for (let i = 0; i < buf.length; i++) {
        const centered = buf[i] - 128;
        sumSq += centered * centered;
      }
      return Math.sqrt(sumSq / buf.length);
    };

    const SPEAKING_THRESHOLD = 3.5;

    this.levelPollTimer = setInterval(() => {
      const nextSpeaking = new Set<string>();
      if (this.micEnabled() && readRmsLevel(this.localAnalyser, this.localAudioCtx) > SPEAKING_THRESHOLD) {
        nextSpeaking.add(this.myId);
      }
      for (const [peerId, entry] of this.peers) {
        if (
          this.activeMicIds().has(peerId) &&
          readRmsLevel(entry.analyser, entry.audioCtx) > SPEAKING_THRESHOLD
        ) {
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
