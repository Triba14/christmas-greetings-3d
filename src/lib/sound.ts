/**
 * Motore audio procedurale via Web Audio API (zero asset esterni)
 */

class SoundEngine {
  private ctx: AudioContext | null = null;
  private enabled = true;
  private carillonTimer: number | null = null;
  private carillonStep = 0;

  public setEnabled(value: boolean) {
    this.enabled = value;
    if (!value) {
      this.stopCarillon();
    }
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public isCarillonPlaying(): boolean {
    return this.carillonTimer !== null;
  }

  public ensureContext(): AudioContext | null {
    if (!this.enabled) return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public playPaperRustle(duration = 0.24, volume = 0.08) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const sampleCount = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);

    for (let i = 0; i < sampleCount; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sampleCount * 0.45));
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(1650, ctx.currentTime);
    filter.Q.setValueAtTime(0.85, ctx.currentTime);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(volume, ctx.currentTime + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0008, ctx.currentTime + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start();
  }

  public playIgnitionShimmer(progress: number) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(520 + progress * 380, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.014, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  public playGrandIgnitionCascade() {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(3600, now);
    filter.connect(ctx.destination);

    // 8 note ascendenti di celesta/arpa mentre la spirale sale
    const cascade = [261.63, 329.63, 392.0, 493.88, 523.25, 659.25, 783.99, 1046.5];
    cascade.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = now + idx * 0.21;
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.032, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.95);

      osc.connect(gain);
      gain.connect(filter);
      osc.start(start);
      osc.stop(start + 1.0);
    });

    // Accordo pieno e caldo quando la spirale accende la Stella (~1.75s)
    const apexChord = [523.25, 659.25, 783.99, 987.77, 1318.51];
    apexChord.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = now + 1.75 + idx * 0.035;
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.04 / (idx * 0.25 + 1), start + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 1.6);

      osc.connect(gain);
      gain.connect(filter);
      osc.start(start);
      osc.stop(start + 1.65);
    });
  }

  public playCameraSwoosh() {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const duration = 0.32;
    const sampleCount = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      const env = Math.sin((i / sampleCount) * Math.PI);
      data[i] = (Math.random() * 2 - 1) * env;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(420, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(980, ctx.currentTime + 0.16);
    filter.frequency.exponentialRampToValueAtTime(340, ctx.currentTime + duration);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.025, ctx.currentTime + 0.14);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start();
  }

  public playSealProgressTick(progress: number) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(440 + progress * 220, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.012, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  public playWarmCelestaChord() {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    // Accordo maggiore caldo con nona (Do5, Mi5, Sol5, Si5, Re6)
    const notes = [523.25, 659.25, 783.99, 987.77, 1174.66];

    const masterFilter = ctx.createBiquadFilter();
    masterFilter.type = "lowpass";
    masterFilter.frequency.setValueAtTime(3200, now);
    masterFilter.connect(ctx.destination);

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = now + idx * 0.055;

      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.042 / (idx * 0.28 + 1), start + 0.024);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 1.35);

      osc.connect(gain);
      gain.connect(masterFilter);
      osc.start(start);
      osc.stop(start + 1.4);
    });
  }

  private playCarillonNote(freq: number) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(2400, now);
    filter.connect(ctx.destination);

    const osc = ctx.createOscillator();
    const overtone = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, now);

    overtone.type = "sine";
    overtone.frequency.setValueAtTime(freq * 2, now);

    const overtoneGain = ctx.createGain();
    overtoneGain.gain.setValueAtTime(0.18, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.02, now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.45);

    osc.connect(gain);
    overtone.connect(overtoneGain);
    overtoneGain.connect(gain);
    gain.connect(filter);

    osc.start(now);
    overtone.start(now);
    osc.stop(now + 1.5);
    overtone.stop(now + 1.5);
  }

  public startCarillon() {
    if (!this.enabled || this.carillonTimer !== null) return;
    this.ensureContext();

    // Lento arpeggio natalizio in Do maggiore / La minore
    const melody = [
      523.25, // C5
      659.25, // E5
      783.99, // G5
      987.77, // B5
      783.99, // G5
      659.25, // E5
      440.0,  // A4
      523.25, // C5
      659.25, // E5
      880.0,  // A5
      659.25, // E5
      523.25, // C5
      349.23, // F4
      440.0,  // A4
      523.25, // C5
      659.25, // E5
      392.0,  // G4
      493.88, // B4
      587.33, // D5
      783.99, // G5
    ];

    const tick = () => {
      if (!this.enabled) {
        this.stopCarillon();
        return;
      }
      const freq = melody[this.carillonStep % melody.length];
      this.playCarillonNote(freq);
      this.carillonStep++;
    };

    tick();
    this.carillonTimer = window.setInterval(tick, 640);
  }

  public stopCarillon() {
    if (this.carillonTimer !== null) {
      window.clearInterval(this.carillonTimer);
      this.carillonTimer = null;
    }
  }
}

export const soundEngine = new SoundEngine();
