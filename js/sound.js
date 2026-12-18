/**
 * Subtila Web Audio API-ljudeffekter för spelkänsla på storskärmen (Host).
 * Kan stängas av med mute-knapp i gränssnittet.
 */

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  ensureContext() {
    if (this.muted || typeof window === "undefined") return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  tone(freq, duration = 0.18, type = "sine", gainVal = 0.08, delay = 0) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainVal, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playJoin() {
    this.tone(523.25, 0.14, "triangle", 0.08, 0);
    this.tone(659.25, 0.2, "triangle", 0.08, 0.09);
  }

  playClueLocked() {
    this.tone(440, 0.15, "sine", 0.09, 0);
    this.tone(554.37, 0.18, "sine", 0.09, 0.08);
    this.tone(659.25, 0.3, "triangle", 0.1, 0.16);
  }

  playClueRejected() {
    this.tone(220, 0.16, "sawtooth", 0.05, 0);
    this.tone(185, 0.22, "sawtooth", 0.05, 0.1);
  }

  playCorrectSolve() {
    this.tone(523.25, 0.16, "triangle", 0.1, 0);
    this.tone(659.25, 0.16, "triangle", 0.1, 0.1);
    this.tone(783.99, 0.18, "triangle", 0.1, 0.2);
    this.tone(1046.5, 0.4, "sine", 0.11, 0.3);
  }

  playStageSurvive() {
    this.tone(329.63, 0.18, "triangle", 0.08, 0);
    this.tone(392.0, 0.28, "triangle", 0.09, 0.14);
  }

  playTick() {
    this.tone(880, 0.05, "sine", 0.03, 0);
  }
}

export const sound = new SoundEngine();
