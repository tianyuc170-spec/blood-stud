import { SoundCue } from '../game/types';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  private ensureCtx(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  unlock(): void {
    this.ensureCtx();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  isMuted(): boolean {
    return this.muted;
  }

  play(cue: SoundCue): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;

    switch (cue) {
      case 'deal':
        this.playDeal(ctx);
        break;
      case 'chip':
        this.playChip(ctx);
        break;
      case 'raise':
        this.playRaise(ctx);
        break;
      case 'blood_pact':
        this.playBloodPact(ctx);
        break;
      case 'execution':
        this.playExecution(ctx);
        break;
      case 'fold':
        this.playFold(ctx);
        break;
      case 'win':
        this.playWin(ctx);
        break;
    }
  }

  private createNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
    const sampleRate = ctx.sampleRate;
    const length = Math.floor(sampleRate * durationSec);
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private playDeal(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.createNoiseBuffer(ctx, 0.11);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1600, now);
    filter.frequency.exponentialRampToValueAtTime(4200, now + 0.08);
    filter.Q.value = 1.6;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.2, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);

    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.11);
  }

  private playFold(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.createNoiseBuffer(ctx, 0.14);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1400, now);
    filter.frequency.exponentialRampToValueAtTime(360, now + 0.12);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);

    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.14);
  }

  private playChip(ctx: AudioContext, delay = 0): void {
    const now = ctx.currentTime + delay;
    const freqs = [2450, 3820, 5120];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.09 / (idx + 1), now);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.065);

      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.07);
    });
  }

  private playRaise(ctx: AudioContext): void {
    const now = ctx.currentTime;
    // Heavy table thump
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(135, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.16);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.19);

    // Chip cascade
    this.playChip(ctx, 0.02);
    this.playChip(ctx, 0.065);
    this.playChip(ctx, 0.11);
  }

  private playBloodPact(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const beats = [0, 0.24, 0.72, 0.96];
    beats.forEach((offset, idx) => {
      const t = now + offset;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(idx % 2 === 0 ? 64 : 52, t);
      osc.frequency.exponentialRampToValueAtTime(30, t + 0.18);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(idx % 2 === 0 ? 0.55 : 0.36, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);

      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.21);
    });
  }

  private playExecution(ctx: AudioContext): void {
    const now = ctx.currentTime;

    // 1. Revolver cylinder spin & hammer cocking clicks
    const clickOffsets = [0, 0.085, 0.17, 0.29];
    clickOffsets.forEach((offset, idx) => {
      const t = now + offset;
      const osc = ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.setValueAtTime(idx === 3 ? 1900 : 1350, t);
      osc.frequency.exponentialRampToValueAtTime(420, t + 0.025);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(idx === 3 ? 0.18 : 0.1, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.03);

      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.035);
    });

    // 2. Gunshot blast
    const shotTime = now + 0.5;
    const noise = ctx.createBufferSource();
    noise.buffer = this.createNoiseBuffer(ctx, 0.55);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(4800, shotTime);
    filter.frequency.exponentialRampToValueAtTime(220, shotTime + 0.45);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.75, shotTime);
    nGain.gain.exponentialRampToValueAtTime(0.001, shotTime + 0.52);

    noise.connect(filter).connect(nGain).connect(ctx.destination);
    noise.start(shotTime);
    noise.stop(shotTime + 0.55);

    // Sub punch
    const boom = ctx.createOscillator();
    boom.type = 'sawtooth';
    boom.frequency.setValueAtTime(140, shotTime);
    boom.frequency.exponentialRampToValueAtTime(28, shotTime + 0.25);

    const bGain = ctx.createGain();
    bGain.gain.setValueAtTime(0.45, shotTime);
    bGain.gain.exponentialRampToValueAtTime(0.001, shotTime + 0.26);

    boom.connect(bGain).connect(ctx.destination);
    boom.start(shotTime);
    boom.stop(shotTime + 0.27);
  }

  private playWin(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const notes = [293.66, 369.99, 440, 587.33]; // D major dark-gold chime
    notes.forEach((freq, idx) => {
      const t = now + idx * 0.065;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.14, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);

      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.36);
    });
  }
}

export const soundEngine = new SoundEngine();
