import { Injectable, signal } from '@angular/core';

const SOUND_STORAGE_KEY = 'playbox_sound_enabled';

@Injectable({
  providedIn: 'root',
})
export class SoundService {
  private audioCtx: AudioContext | null = null;
  readonly enabled = signal<boolean>(this.loadInitialState());

  private loadInitialState(): boolean {
    try {
      const saved = localStorage.getItem(SOUND_STORAGE_KEY);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  }

  toggle(): void {
    const next = !this.enabled();
    this.enabled.set(next);
    try {
      localStorage.setItem(SOUND_STORAGE_KEY, String(next));
    } catch {
      // ignore storage errors
    }
    if (next) {
      this.playClick();
    }
  }

  private getContext(): AudioContext | null {
    if (!this.enabled()) return null;
    if (typeof window === 'undefined') return null;

    if (!this.audioCtx) {
      const AudioContextCtor =
        window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioContextCtor) return null;
      this.audioCtx = new AudioContextCtor();
    }

    if (this.audioCtx.state === 'suspended') {
      this.audioCtx.resume().catch(() => {});
    }
    return this.audioCtx;
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'triangle',
    gainPeak = 0.16,
    delay = 0,
    endFreq?: number
  ): void {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playClick(): void {
    this.playTone(520, 0.055, 'square', 0.06, 0, 360);
  }

  playMove(): void {
    this.playTone(280, 0.08, 'triangle', 0.18, 0, 140);
    this.playTone(620, 0.04, 'sine', 0.08, 0.01, 420);
  }

  playCapture(): void {
    this.playTone(180, 0.14, 'sawtooth', 0.18, 0, 75);
    this.playTone(440, 0.09, 'square', 0.11, 0.02, 220);
  }

  playCheck(): void {
    this.playTone(660, 0.11, 'square', 0.14, 0);
    this.playTone(880, 0.16, 'square', 0.14, 0.1);
  }

  playGameOver(isVictory: boolean): void {
    if (isVictory) {
      this.playTone(523.25, 0.14, 'triangle', 0.16, 0);
      this.playTone(659.25, 0.14, 'triangle', 0.16, 0.12);
      this.playTone(783.99, 0.16, 'triangle', 0.18, 0.24);
      this.playTone(1046.5, 0.34, 'triangle', 0.2, 0.38);
    } else {
      this.playTone(440, 0.16, 'sawtooth', 0.12, 0);
      this.playTone(370, 0.18, 'sawtooth', 0.12, 0.16);
      this.playTone(293.66, 0.32, 'sawtooth', 0.14, 0.34);
    }
  }

  playEmoji(): void {
    this.playTone(580, 0.08, 'sine', 0.1, 0, 880);
  }

  playCardSlide(): void {
    this.playTone(420, 0.055, 'triangle', 0.1, 0, 260);
  }

  playCardSlam(): void {
    this.playTone(260, 0.08, 'triangle', 0.18, 0, 110);
    this.playTone(540, 0.05, 'sine', 0.09, 0.015, 360);
  }

  playChopEffect(): void {
    this.playTone(220, 0.12, 'sawtooth', 0.18, 0, 95);
    this.playTone(660, 0.12, 'square', 0.14, 0.06, 880);
    this.playTone(990, 0.22, 'triangle', 0.16, 0.16, 1320);
  }

  playPassSoft(): void {
    this.playTone(300, 0.07, 'sine', 0.08, 0, 210);
  }
}
