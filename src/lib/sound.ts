/**
 * Motore audio procedurale via Web Audio API (zero asset esterni)
 */

class SoundEngine {
  private ctx: AudioContext | null = null;
  private echoInput: GainNode | null = null;
  private enabled = true;
  private carillonTimer: number | null = null;
  private carillonStep = 0;

  constructor() {
    if (typeof window !== "undefined") {
      const unlock = () => {
        if (this.ctx && (this.ctx.state as string) !== "running") {
          this.ctx.resume().catch(() => {});
        }
      };
      window.addEventListener("pointerup", unlock, { capture: true, passive: true });
      window.addEventListener("touchend", unlock, { capture: true, passive: true });
      window.addEventListener("click", unlock, { capture: true, passive: true });
      window.addEventListener("keydown", unlock, { capture: true, passive: true });
    }
  }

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
      this.setupEchoBus(this.ctx);
    }
    if ((this.ctx.state as string) !== "running") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private setupEchoBus(ctx: AudioContext) {
    const input = ctx.createGain();
    const delay = ctx.createDelay(1.0);
    delay.delayTime.setValueAtTime(0.27, ctx.currentTime);

    const feedback = ctx.createGain();
    feedback.gain.setValueAtTime(0.25, ctx.currentTime);

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(1900, ctx.currentTime);

    const wetGain = ctx.createGain();
    wetGain.gain.setValueAtTime(0.32, ctx.currentTime);

    input.connect(delay);
    delay.connect(filter);
    filter.connect(feedback);
    feedback.connect(delay);
    filter.connect(wetGain);
    wetGain.connect(ctx.destination);

    this.echoInput = input;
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
    gain.gain.exponentialRampToValueAtTime(0.022, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);

    osc.connect(gain);
    gain.connect(ctx.destination);
    if (this.echoInput) gain.connect(this.echoInput);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  public playGrandIgnitionCascade() {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(3800, now);
    filter.connect(ctx.destination);
    if (this.echoInput) filter.connect(this.echoInput);

    // 16 note scintillanti in accelerazione lungo i ~2.0s della salita + micro-impulsi sub-armonici
    const scaleNotes = [
      261.63, 293.66, 329.63, 392.0, 440.0, 493.88, 523.25, 587.33,
      659.25, 783.99, 880.0, 987.77, 1046.5, 1174.66, 1318.51, 1567.98,
    ];

    let offset = 0;
    for (let i = 0; i < 16; i++) {
      const stepDur = 0.145 - i * 0.0042; // accelera dolcemente
      const start = now + offset;
      offset += stepDur;

      // Nota celesta
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(scaleNotes[i], start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.036, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.78);

      osc.connect(gain);
      gain.connect(filter);
      osc.start(start);
      osc.stop(start + 0.82);

      // Micro-impulso sub-armonico caldo (72 Hz -> 138 Hz) per risonanza fisica su smartphone
      const subOsc = ctx.createOscillator();
      const subGain = ctx.createGain();
      subOsc.type = "sine";
      subOsc.frequency.setValueAtTime(72 + i * 4.4, start);

      subGain.gain.setValueAtTime(0.0001, start);
      subGain.gain.exponentialRampToValueAtTime(0.055, start + 0.012);
      subGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.085);

      subOsc.connect(subGain);
      subGain.connect(ctx.destination);
      subOsc.start(start);
      subOsc.stop(start + 0.095);
    }

    // Accordo pieno e caldo quando la spirale accende la Stella (~1.85s)
    const apexChord = [523.25, 659.25, 783.99, 987.77, 1318.51];
    apexChord.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = now + 1.85 + idx * 0.035;
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.048 / (idx * 0.25 + 1), start + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 1.75);

      osc.connect(gain);
      gain.connect(filter);
      osc.start(start);
      osc.stop(start + 1.8);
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
    gain.gain.exponentialRampToValueAtTime(0.02, now + 0.015);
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
    const notes = [523.25, 659.25, 783.99, 987.77, 1174.66];

    const masterFilter = ctx.createBiquadFilter();
    masterFilter.type = "lowpass";
    masterFilter.frequency.setValueAtTime(3200, now);
    masterFilter.connect(ctx.destination);
    if (this.echoInput) masterFilter.connect(this.echoInput);

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = now + idx * 0.055;

      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.048 / (idx * 0.28 + 1), start + 0.024);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 1.35);

      osc.connect(gain);
      gain.connect(masterFilter);
      osc.start(start);
      osc.stop(start + 1.4);
    });
  }

  private playCarillonNote(freq: number, bassFreq?: number) {
    const ctx = this.ensureContext();
    if (!ctx || (ctx.state as string) !== "running") return;
    const now = ctx.currentTime;

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(3400, now);
    filter.connect(ctx.destination);
    if (this.echoInput) filter.connect(this.echoInput);

    // 1. Corpo caldo fondamentale
    const fund = ctx.createOscillator();
    const fundGain = ctx.createGain();
    fund.type = "sine";
    fund.frequency.setValueAtTime(freq, now);
    fundGain.gain.setValueAtTime(0.0001, now);
    fundGain.gain.exponentialRampToValueAtTime(0.095, now + 0.014);
    fundGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.65);
    fund.connect(fundGain);
    fundGain.connect(filter);
    fund.start(now);
    fund.stop(now + 1.7);

    // 2. Ottava cristallina
    const oct = ctx.createOscillator();
    const octGain = ctx.createGain();
    oct.type = "sine";
    oct.frequency.setValueAtTime(freq * 2, now);
    octGain.gain.setValueAtTime(0.0001, now);
    octGain.gain.exponentialRampToValueAtTime(0.042, now + 0.01);
    octGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.95);
    oct.connect(octGain);
    octGain.connect(filter);
    oct.start(now);
    oct.stop(now + 1.0);

    // 3. Transiente metallico del dentino del carillon
    const tine = ctx.createOscillator();
    const tineGain = ctx.createGain();
    tine.type = "sine";
    tine.frequency.setValueAtTime(freq * 3, now);
    tineGain.gain.setValueAtTime(0.0001, now);
    tineGain.gain.exponentialRampToValueAtTime(0.018, now + 0.004);
    tineGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
    tine.connect(tineGain);
    tineGain.connect(filter);
    tine.start(now);
    tine.stop(now + 0.1);

    // 4. Basso caldo d'accompagnamento ogni 4 note
    if (bassFreq) {
      const bass = ctx.createOscillator();
      const bassGain = ctx.createGain();
      bass.type = "sine";
      bass.frequency.setValueAtTime(bassFreq, now);
      bassGain.gain.setValueAtTime(0.0001, now);
      bassGain.gain.exponentialRampToValueAtTime(0.055, now + 0.04);
      bassGain.gain.exponentialRampToValueAtTime(0.0001, now + 2.1);
      bass.connect(bassGain);
      bassGain.connect(filter);
      bass.start(now);
      bass.stop(now + 2.15);
    }
  }

  public startCarillon() {
    if (!this.enabled || this.carillonTimer !== null) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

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

    const bassCycle = [261.63, 220.0, 174.61, 196.0]; // C4, A3, F3, G3

    const tick = () => {
      if (!this.enabled) {
        this.stopCarillon();
        return;
      }
      const step = this.carillonStep;
      const freq = melody[step % melody.length];
      const bassFreq = step % 4 === 0 ? bassCycle[Math.floor(step / 4) % bassCycle.length] : undefined;
      this.playCarillonNote(freq, bassFreq);
      this.carillonStep++;
    };

    if ((ctx.state as string) !== "running") {
      ctx
        .resume()
        .then(() => {
          if (this.carillonTimer !== null) tick();
        })
        .catch(() => {});
    } else {
      tick();
    }

    this.carillonTimer = window.setInterval(tick, 620);
  }

  public stopCarillon() {
    if (this.carillonTimer !== null) {
      window.clearInterval(this.carillonTimer);
      this.carillonTimer = null;
    }
  }
}

export const soundEngine = new SoundEngine();
