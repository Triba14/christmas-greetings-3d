/**
 * Motore audio procedurale via Web Audio API (zero asset esterni)
 */

// Mini WAV silenzioso (44 byte) per sbloccare la sessione audio su iOS Safari
const SILENT_WAV_DATA_URI =
  "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA";

class SoundEngine {
  private ctx: AudioContext | null = null;
  private echoInput: GainNode | null = null;
  private reugeReverbInput: GainNode | null = null;
  private carillonMasterGain: GainNode | null = null;
  private enabled = true;
  private carillonTimer: number | null = null;
  private carillonStep = 0;
  private carillonNextNoteTime = 0;
  private carillonSessionId = 0;
  private iosAudioUnlocked = false;
  private silentAudioEl: HTMLAudioElement | null = null;
  private wasRunningBeforeHide = false;

  constructor() {
    if (typeof window !== "undefined") {
      const unlock = () => {
        this.unlockFromUserGesture();
      };
      window.addEventListener("touchstart", unlock, { capture: true, passive: true });
      window.addEventListener("touchend", unlock, { capture: true, passive: true });
      window.addEventListener("pointerdown", unlock, { capture: true, passive: true });
      window.addEventListener("click", unlock, { capture: true, passive: true });
      window.addEventListener("keydown", unlock, { capture: true, passive: true });

      const suspendAudio = () => {
        if (this.ctx && (this.ctx.state as string) === "running") {
          this.wasRunningBeforeHide = true;
          this.ctx.suspend().catch(() => {});
        }
      };

      const handleVisibility = () => {
        if (document.hidden) {
          suspendAudio();
        } else if (
          this.wasRunningBeforeHide &&
          this.enabled &&
          this.ctx &&
          (this.ctx.state as string) === "suspended"
        ) {
          this.wasRunningBeforeHide = false;
          if (this.carillonTimer !== null) {
            this.ctx.resume().catch(() => {});
          }
        }
      };

      document.addEventListener("visibilitychange", handleVisibility);
      window.addEventListener("pagehide", suspendAudio);
    }
  }

  /** Sblocca Web Audio + sessione Playback su iOS Safari dentro un vero gesto utente */
  public unlockFromUserGesture() {
    if (!this.enabled) return;

    // 1. Sblocca HTML5 audio session su iOS Safari (cosi suona anche con selettore silenzioso)
    if (!this.iosAudioUnlocked && typeof Audio !== "undefined") {
      try {
        if (!this.silentAudioEl) {
          const a = new Audio(SILENT_WAV_DATA_URI);
          a.setAttribute("playsinline", "true");
          a.muted = false;
          a.volume = 0.01;
          this.silentAudioEl = a;
        }
        const p = this.silentAudioEl.play();
        if (p && typeof p.then === "function") {
          p.then(() => {
            this.iosAudioUnlocked = true;
          }).catch(() => {});
        } else {
          this.iosAudioUnlocked = true;
        }
      } catch {
        // Ignora
      }
    }

    // 2. Crea o riprendi AudioContext sincronamente nel gesto utente + impulso silenzioso
    const ctx = this.ensureContext();
    if (ctx) {
      if ((ctx.state as string) !== "running") {
        ctx.resume().catch(() => {});
      }
      try {
        const silentBuf = ctx.createBuffer(1, 1, 22050);
        const src = ctx.createBufferSource();
        src.buffer = silentBuf;
        src.connect(ctx.destination);
        src.start(0);
      } catch {
        // Ignora
      }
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
      this.setupReugeReverb(this.ctx);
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

  private setupReugeReverb(ctx: AudioContext) {
    const duration = 1.15;
    const length = Math.floor(ctx.sampleRate * duration);
    const impulse = ctx.createBuffer(2, length, ctx.sampleRate);

    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < length; i++) {
        const t = i / length;
        const env = Math.pow(1 - t, 2.75);
        const white = (Math.random() * 2 - 1) * env;
        // One-pole lowpass (~2600 Hz) for warm wooden resonance box tail
        lp = lp + 0.24 * (white - lp);
        data[i] = lp * (ch === 0 ? 1 : 0.96);
      }
    }

    const input = ctx.createGain();
    const convolver = ctx.createConvolver();
    convolver.buffer = impulse;

    const wetFilter = ctx.createBiquadFilter();
    wetFilter.type = "lowpass";
    wetFilter.frequency.setValueAtTime(2600, ctx.currentTime);

    const wetGain = ctx.createGain();
    wetGain.gain.setValueAtTime(0.38, ctx.currentTime);

    input.connect(convolver);
    convolver.connect(wetFilter);
    wetFilter.connect(wetGain);
    wetGain.connect(ctx.destination);

    this.reugeReverbInput = input;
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

  public playIgnitionSpiralClimb() {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(4200, now);
    filter.connect(ctx.destination);
    if (this.reugeReverbInput) filter.connect(this.reugeReverbInput);

    // 16 note scintillanti in Fmaj9 / C13sus4 lungo i ~1.95s della salita + micro-impulsi sub-armonici
    const scaleNotes = [
      349.23, 392.0, 440.0, 523.25, 587.33, 659.25, 698.46, 783.99,
      880.0, 1046.5, 1174.66, 1318.51, 1396.91, 1567.98, 1760.0, 2093.0,
    ];

    let offset = 0;
    for (let i = 0; i < 16; i++) {
      const stepDur = 0.138 - i * 0.004;
      const start = now + offset;
      offset += stepDur;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(scaleNotes[i], start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.036, start + 0.016);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.72);

      osc.connect(gain);
      gain.connect(filter);
      osc.start(start);
      osc.stop(start + 0.76);

      // Micro-impulso sub-armonico caldo (72 Hz -> 138 Hz)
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
  }

  public playApexClimaxImpact() {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;

    // 1. Sub-swell caldo e vellutato (98 Hz -> 44 Hz)
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = "sine";
    sub.frequency.setValueAtTime(98, now);
    sub.frequency.exponentialRampToValueAtTime(44, now + 0.65);
    subGain.gain.setValueAtTime(0.0001, now);
    subGain.gain.exponentialRampToValueAtTime(0.135, now + 0.024);
    subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.68);
    sub.connect(subGain);
    subGain.connect(ctx.destination);
    sub.start(now);
    sub.stop(now + 0.72);

    // 2. Accordo pieno Fmaj9 di risoluzione (celesta + armoniche cristalline)
    const chordMaster = ctx.createGain();
    chordMaster.gain.setValueAtTime(0.95, now);
    chordMaster.connect(ctx.destination);
    if (this.reugeReverbInput) chordMaster.connect(this.reugeReverbInput);

    const chordFreqs = [349.23, 440.0, 523.25, 659.25, 783.99, 1046.5, 1396.91];
    chordFreqs.forEach((freq, idx) => {
      const start = now + idx * 0.016;
      const pan = -0.35 + (idx / (chordFreqs.length - 1)) * 0.7;
      this.playReugeTine(freq, start, 0.95 / (idx * 0.14 + 1), pan, chordMaster);
    });

    // 3. Glissando cristallino in Fa Lidio (Fmaj9#11) su celesta/campanellini
    const lydianGliss = [
      1046.5, 1174.66, 1318.51, 1396.91, 1567.98, 1760.0, 1975.53,
      2093.0, 2349.32, 2637.02, 2793.83, 3135.96, 3520.0, 3951.07,
    ];
    for (let i = 0; i < lydianGliss.length; i++) {
      const start = now + 0.06 + i * 0.052;
      const chimeFreq = lydianGliss[i];
      const pan = -0.45 + (i / (lydianGliss.length - 1)) * 0.9;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(chimeFreq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.02, start + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 1.05);

      osc.connect(gain);
      if (ctx.createStereoPanner) {
        const panner = ctx.createStereoPanner();
        panner.pan.setValueAtTime(pan, start);
        gain.connect(panner);
        panner.connect(chordMaster);
      } else {
        gain.connect(chordMaster);
      }
      osc.start(start);
      osc.stop(start + 1.1);
    }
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

    // Nota cristallina leggera
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(440 + progress * 240, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.022, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.12);

    // Micro-impulso sub-armonico tattile (74 -> 118 Hz) percepibile in mano anche su iPhone
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = "sine";
    sub.frequency.setValueAtTime(74 + progress * 44, now);
    subGain.gain.setValueAtTime(0.0001, now);
    subGain.gain.exponentialRampToValueAtTime(0.05, now + 0.01);
    subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.068);
    sub.connect(subGain);
    subGain.connect(ctx.destination);
    sub.start(now);
    sub.stop(now + 0.075);
  }

  public playWaxCrackSnap() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const duration = 0.068;
    const sampleCount = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);

    for (let i = 0; i < sampleCount; i++) {
      const tNorm = i / sampleCount;
      const primary = Math.exp(-tNorm * 22);
      const secondary = tNorm >= 0.34 ? Math.exp(-(tNorm - 0.34) * 30) * 0.68 : 0;
      data[i] = (Math.random() * 2 - 1) * (primary + secondary);
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(2350, now);
    filter.Q.setValueAtTime(2.2, now);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.082, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(ctx.destination);
    noise.start(now);

    const bodyOsc = ctx.createOscillator();
    const bodyGain = ctx.createGain();
    bodyOsc.type = "triangle";
    bodyOsc.frequency.setValueAtTime(880, now);
    bodyOsc.frequency.exponentialRampToValueAtTime(290, now + 0.04);

    bodyGain.gain.setValueAtTime(0.0001, now);
    bodyGain.gain.exponentialRampToValueAtTime(0.04, now + 0.003);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.044);

    bodyOsc.connect(bodyGain);
    bodyGain.connect(ctx.destination);
    bodyOsc.start(now);
    bodyOsc.stop(now + 0.048);
  }

  public playEnvelopeSlidePulse(intensity = 1) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Morbida risonanza tattile a bassa frequenza durante lo sfilamento della lettera
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = "sine";
    sub.frequency.setValueAtTime(92, now);
    sub.frequency.exponentialRampToValueAtTime(58, now + 0.11);
    subGain.gain.setValueAtTime(0.0001, now);
    subGain.gain.exponentialRampToValueAtTime(0.065 * intensity, now + 0.015);
    subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
    sub.connect(subGain);
    subGain.connect(ctx.destination);
    sub.start(now);
    sub.stop(now + 0.13);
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

  private playReugeTine(
    freq: number,
    time: number,
    velocity = 1,
    pan = 0,
    target?: AudioNode
  ) {
    const ctx = this.ctx;
    if (!ctx) return;

    const dest = target || this.carillonMasterGain || ctx.destination;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(3600 + velocity * 1400, time);

    if (ctx.createStereoPanner) {
      const panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(Math.max(-0.7, Math.min(0.7, pan)), time);
      filter.connect(panner);
      panner.connect(dest);
    } else {
      filter.connect(dest);
    }

    // 1. Fondamentale calda del pettine d'acciaio
    const fund = ctx.createOscillator();
    const fundGain = ctx.createGain();
    fund.type = "sine";
    fund.frequency.setValueAtTime(freq, time);
    fundGain.gain.setValueAtTime(0.0001, time);
    fundGain.gain.exponentialRampToValueAtTime(0.088 * velocity, time + 0.004);
    fundGain.gain.exponentialRampToValueAtTime(0.0001, time + 1.85);
    fund.connect(fundGain);
    fundGain.connect(filter);
    fund.start(time);
    fund.stop(time + 1.9);

    // 2. Armonica inarmonica caratteristica Reuge (2.012x, triangle morbida)
    const harm = ctx.createOscillator();
    const harmGain = ctx.createGain();
    harm.type = "triangle";
    harm.frequency.setValueAtTime(freq * 2.012, time);
    harmGain.gain.setValueAtTime(0.0001, time);
    harmGain.gain.exponentialRampToValueAtTime(0.032 * velocity, time + 0.003);
    harmGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.95);
    harm.connect(harmGain);
    harmGain.connect(filter);
    harm.start(time);
    harm.stop(time + 1.0);

    // 3. Transiente meccanico del dentino sul cilindro (4.04x, ~24ms)
    const pluck = ctx.createOscillator();
    const pluckGain = ctx.createGain();
    pluck.type = "sine";
    pluck.frequency.setValueAtTime(freq * 4.04, time);
    pluckGain.gain.setValueAtTime(0.0001, time);
    pluckGain.gain.exponentialRampToValueAtTime(0.016 * velocity, time + 0.002);
    pluckGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.026);
    pluck.connect(pluckGain);
    pluckGain.connect(filter);
    pluck.start(time);
    pluck.stop(time + 0.032);
  }

  public startCarillon() {
    if (!this.enabled || this.carillonTimer !== null) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    this.carillonSessionId += 1;
    const sessionId = this.carillonSessionId;

    // Master bus dedicato con fade-out pulito allo stop
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.95, ctx.currentTime);
    master.connect(ctx.destination);
    if (this.reugeReverbInput) master.connect(this.reugeReverbInput);
    this.carillonMasterGain = master;

    // "Notturno della Vigilia" — 32 battute in Fa Maggiore (3/4, ~102 BPM = 6 crome per battuta)
    // 192 step totali: Sezione A (1-8), A' (9-16), Ponte cromatico Williams B (17-24), Finale A'' (25-32)
    const m2f = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);

    type StepVoice = {
      notes: number[];
      vel?: number;
      rubato?: number;
    };

    // MIDI helper map (C4=60, F4=65, A4=69, Bb4=70, C5=72, D5=74, E5=76, F5=77, G5=79, A5=81, Bb5=82, C6=84)
    const score: StepVoice[] = [
      // === SEZIONE A (Battute 1-8): Intimo carillon di Natale ===
      // B1: Fmaj9 (F3, C4-G4-A4, mel A5 -> C6)
      { notes: [53, 60, 81], vel: 0.92 }, { notes: [67], vel: 0.55 }, { notes: [69], vel: 0.58 },
      { notes: [60], vel: 0.52 }, { notes: [67, 84], vel: 0.85 }, { notes: [69], vel: 0.55 },
      // B2: Fmaj9/E (E3, mel G5 -> A5 -> F5)
      { notes: [52, 60, 79], vel: 0.88 }, { notes: [67], vel: 0.54 }, { notes: [69, 81], vel: 0.82 },
      { notes: [60], vel: 0.5 }, { notes: [67, 77], vel: 0.78 }, { notes: [69], vel: 0.52 },
      // B3: Bbmaj7#11 (Bb2, F3-A3-D4-E4, mel D6 -> C6 -> A5)
      { notes: [46, 57, 86], vel: 0.95 }, { notes: [62], vel: 0.58 }, { notes: [64, 84], vel: 0.84 },
      { notes: [57], vel: 0.52 }, { notes: [62, 81], vel: 0.82 }, { notes: [64], vel: 0.54 },
      // B4: Bbmaj7 (Bb2, mel G5 -> F5)
      { notes: [46, 57, 79], vel: 0.86 }, { notes: [62], vel: 0.54 }, { notes: [65], vel: 0.56 },
      { notes: [57, 77], vel: 0.78 }, { notes: [62], vel: 0.5 }, { notes: [65], vel: 0.48 },
      // B5: Gm9 (G2, D3-F3-A3-Bb3, mel A5 -> Bb5 -> D6)
      { notes: [43, 58, 81], vel: 0.9 }, { notes: [62], vel: 0.56 }, { notes: [65, 82], vel: 0.84 },
      { notes: [58], vel: 0.52 }, { notes: [62, 86], vel: 0.88 }, { notes: [65], vel: 0.55 },
      // B6: C13sus4 (C3, G3-Bb3-D4-F4, mel C6 -> Bb5 -> G5)
      { notes: [48, 58, 84], vel: 0.9 }, { notes: [62], vel: 0.55 }, { notes: [65, 82], vel: 0.82 },
      { notes: [58], vel: 0.5 }, { notes: [62, 79], vel: 0.8 }, { notes: [65], vel: 0.52 },
      // B7: Am7 -> Dm9 (A2 -> D3, mel E5 -> F5 -> A5 -> C6)
      { notes: [45, 60, 76], vel: 0.86 }, { notes: [64], vel: 0.54 }, { notes: [77], vel: 0.78 },
      { notes: [50, 65, 81], vel: 0.88 }, { notes: [69], vel: 0.56 }, { notes: [84], vel: 0.84 },
      // B8: C11 -> C7b9 (C3, mel G5 -> E5 -> C5)
      { notes: [48, 58, 79], vel: 0.85 }, { notes: [64], vel: 0.52 }, { notes: [76], vel: 0.76 },
      { notes: [55, 72], vel: 0.74 }, { notes: [61], vel: 0.52 }, { notes: [64], vel: 0.5, rubato: 0.04 },

      // === SEZIONE A' (Battute 9-16): Contrappunto Celesta & Tchaikovsky ===
      // B9: Fmaj9
      { notes: [53, 60, 81], vel: 0.95 }, { notes: [69, 84], vel: 0.78 }, { notes: [67, 89], vel: 0.92 },
      { notes: [60, 88], vel: 0.82 }, { notes: [69, 84], vel: 0.8 }, { notes: [67, 81], vel: 0.74 },
      // B10: Dm9
      { notes: [50, 60, 79], vel: 0.9 }, { notes: [65, 81], vel: 0.76 }, { notes: [69, 86], vel: 0.88 },
      { notes: [60, 84], vel: 0.8 }, { notes: [65, 81], vel: 0.75 }, { notes: [69, 77], vel: 0.7 },
      // B11: Bbmaj7#11
      { notes: [46, 57, 86], vel: 0.96 }, { notes: [62, 88], vel: 0.84 }, { notes: [64, 89], vel: 0.94 },
      { notes: [57, 88], vel: 0.84 }, { notes: [62, 86], vel: 0.82 }, { notes: [64, 84], vel: 0.78 },
      // B12: Gm7 -> C9
      { notes: [43, 58, 82], vel: 0.9 }, { notes: [62, 81], vel: 0.78 }, { notes: [65, 79], vel: 0.76 },
      { notes: [48, 58, 77], vel: 0.84 }, { notes: [64, 76], vel: 0.74 }, { notes: [67, 74], vel: 0.7 },
      // B13: Fmaj7/A
      { notes: [45, 60, 84], vel: 0.92 }, { notes: [65, 89], vel: 0.86 }, { notes: [69, 91], vel: 0.95 },
      { notes: [60, 89], vel: 0.86 }, { notes: [65, 88], vel: 0.82 }, { notes: [69, 86], vel: 0.78 },
      // B14: Bbm6 (colore nostalgico Williams!)
      { notes: [46, 58, 85], vel: 0.94 }, { notes: [62, 84], vel: 0.82 }, { notes: [67, 82], vel: 0.8 },
      { notes: [58, 81], vel: 0.76 }, { notes: [62, 79], vel: 0.72 }, { notes: [67, 77], vel: 0.68 },
      // B15: F/C -> C7sus4
      { notes: [48, 60, 81], vel: 0.88 }, { notes: [65, 79], vel: 0.74 }, { notes: [69, 77], vel: 0.72 },
      { notes: [58, 79], vel: 0.76 }, { notes: [65, 81], vel: 0.78 }, { notes: [67, 79], vel: 0.72 },
      // B16: Fmaj9 (arpeggio celesta ascendente)
      { notes: [41, 53, 77], vel: 0.9 }, { notes: [60, 81], vel: 0.72 }, { notes: [65, 84], vel: 0.75 },
      { notes: [69, 88], vel: 0.78 }, { notes: [72, 91], vel: 0.8 }, { notes: [77], vel: 0.55, rubato: 0.05 },

      // === SEZIONE B (Battute 17-24): Ponte Cromatico John Williams (Dbmaj7#11 -> Abmaj9) ===
      // B17: Dbmaj7#11
      { notes: [49, 60, 89], vel: 0.96 }, { notes: [65], vel: 0.58 }, { notes: [67, 87], vel: 0.86 },
      { notes: [60], vel: 0.54 }, { notes: [65, 84], vel: 0.82 }, { notes: [67], vel: 0.54 },
      // B18: Dbmaj7
      { notes: [49, 60, 85], vel: 0.9 }, { notes: [65], vel: 0.55 }, { notes: [68, 84], vel: 0.82 },
      { notes: [60], vel: 0.5 }, { notes: [65, 80], vel: 0.76 }, { notes: [68], vel: 0.5 },
      // B19: Abmaj9
      { notes: [44, 55, 84], vel: 0.94 }, { notes: [58], vel: 0.56 }, { notes: [60, 87], vel: 0.88 },
      { notes: [55], vel: 0.52 }, { notes: [58, 91], vel: 0.92 }, { notes: [60], vel: 0.56 },
      // B20: Abmaj7 -> G7alt
      { notes: [44, 55, 89], vel: 0.9 }, { notes: [60, 87], vel: 0.82 }, { notes: [63, 86], vel: 0.8 },
      { notes: [43, 59, 83], vel: 0.88 }, { notes: [62], vel: 0.56 }, { notes: [65], vel: 0.54 },
      // B21: Cm9
      { notes: [48, 58, 87], vel: 0.92 }, { notes: [62], vel: 0.56 }, { notes: [63, 86], vel: 0.84 },
      { notes: [58], vel: 0.52 }, { notes: [62, 82], vel: 0.8 }, { notes: [63], vel: 0.54 },
      // B22: F9sus4 -> F7
      { notes: [41, 58, 84], vel: 0.88 }, { notes: [60, 82], vel: 0.78 }, { notes: [65, 81], vel: 0.76 },
      { notes: [57], vel: 0.54 }, { notes: [60], vel: 0.52 }, { notes: [63], vel: 0.5 },
      // B23: Bbmaj7#11
      { notes: [46, 57, 86], vel: 0.94 }, { notes: [62, 88], vel: 0.84 }, { notes: [64, 91], vel: 0.92 },
      { notes: [57, 89], vel: 0.86 }, { notes: [62, 86], vel: 0.82 }, { notes: [64], vel: 0.55 },
      // B24: C13sus4 -> C9 (scaletta scintillante di ritorno a Fa)
      { notes: [48, 58, 79], vel: 0.86 }, { notes: [62, 81], vel: 0.78 }, { notes: [65, 82], vel: 0.8 },
      { notes: [58, 84], vel: 0.82 }, { notes: [64, 86], vel: 0.84 }, { notes: [67, 88], vel: 0.86, rubato: 0.045 },

      // === SEZIONE A'' (Battute 25-32): Gran Finale & Coda Carillon ===
      // B25: Fmaj9
      { notes: [41, 60, 89], vel: 0.98 }, { notes: [67, 88], vel: 0.84 }, { notes: [69, 84], vel: 0.82 },
      { notes: [60, 81], vel: 0.76 }, { notes: [67, 79], vel: 0.74 }, { notes: [69, 81], vel: 0.76 },
      // B26: Am7/E
      { notes: [52, 60, 84], vel: 0.92 }, { notes: [64, 88], vel: 0.82 }, { notes: [67, 91], vel: 0.94 },
      { notes: [60, 89], vel: 0.84 }, { notes: [64, 88], vel: 0.8 }, { notes: [67, 84], vel: 0.76 },
      // B27: Bbmaj7#11
      { notes: [46, 57, 86], vel: 0.96 }, { notes: [62, 89], vel: 0.86 }, { notes: [64, 93], vel: 0.96 },
      { notes: [57, 91], vel: 0.86 }, { notes: [62, 88], vel: 0.82 }, { notes: [64, 86], vel: 0.78 },
      // B28: Bbm6 (il momento piu dolce del finale)
      { notes: [46, 58, 85], vel: 0.94 }, { notes: [62, 84], vel: 0.82 }, { notes: [67, 82], vel: 0.8 },
      { notes: [58, 81], vel: 0.76 }, { notes: [62, 79], vel: 0.72 }, { notes: [67, 77], vel: 0.68 },
      // B29: Fmaj9/C
      { notes: [48, 60, 81], vel: 0.9 }, { notes: [65, 84], vel: 0.8 }, { notes: [69, 89], vel: 0.9 },
      { notes: [60, 88], vel: 0.82 }, { notes: [65, 86], vel: 0.78 }, { notes: [69, 84], vel: 0.74 },
      // B30: Gm9 -> C13
      { notes: [43, 58, 82], vel: 0.88 }, { notes: [62, 81], vel: 0.76 }, { notes: [65, 79], vel: 0.74 },
      { notes: [48, 58, 76], vel: 0.8 }, { notes: [64, 79], vel: 0.74 }, { notes: [67, 82], vel: 0.76 },
      // B31: Fmaj9 (cascata lenta da carillon)
      { notes: [41, 60, 81], vel: 0.86 }, { notes: [67, 79], vel: 0.72 }, { notes: [69, 77], vel: 0.68 },
      { notes: [60, 76], vel: 0.64 }, { notes: [67, 72], vel: 0.6 }, { notes: [69], vel: 0.52 },
      // B32: Fmaj9 (risoluzione sospesa e respiro prima del loop)
      { notes: [41, 53, 77], vel: 0.84 }, { notes: [65, 84], vel: 0.72 }, { notes: [72, 93], vel: 0.78 },
      { notes: [], vel: 0 }, { notes: [], vel: 0 }, { notes: [], vel: 0, rubato: 0.14 },
    ];

    const stepDuration = 60 / 102 / 2; // croma a 102 BPM (~0.2941s)
    const scheduleAheadTime = 0.12;
    this.carillonNextNoteTime = ctx.currentTime + 0.04;

    const scheduleStep = (stepIdx: number, when: number) => {
      if (this.carillonSessionId !== sessionId) return;
      const step = score[stepIdx % score.length];
      const vel = step.vel ?? 0.75;
      step.notes.forEach((midi, i) => {
        const pan = ((midi - 66) / 28) * 0.48;
        const humanize = i * 0.008; // micro-arpeggio naturale dei dentini
        this.playReugeTine(m2f(midi), when + humanize, vel, pan, master);
      });
    };

    const scheduler = () => {
      if (!this.enabled || this.carillonSessionId !== sessionId || !this.ctx) {
        this.stopCarillon();
        return;
      }
      if ((this.ctx.state as string) !== "running") return;

      // Risincronizza se il browser aveva messo in pausa il tab
      if (this.carillonNextNoteTime < this.ctx.currentTime - 0.25) {
        this.carillonNextNoteTime = this.ctx.currentTime + 0.02;
      }

      while (this.carillonNextNoteTime < this.ctx.currentTime + scheduleAheadTime) {
        const step = score[this.carillonStep % score.length];
        scheduleStep(this.carillonStep, this.carillonNextNoteTime);
        this.carillonNextNoteTime += stepDuration + (step.rubato ?? 0);
        this.carillonStep = (this.carillonStep + 1) % score.length;
      }
    };

    if ((ctx.state as string) !== "running") {
      ctx
        .resume()
        .then(() => {
          if (this.carillonSessionId === sessionId && this.ctx) {
            this.carillonNextNoteTime = this.ctx.currentTime + 0.03;
            scheduler();
          }
        })
        .catch(() => {});
    } else {
      scheduler();
    }

    this.carillonTimer = window.setInterval(scheduler, 25);
  }

  public stopCarillon() {
    this.carillonSessionId += 1;
    if (this.carillonTimer !== null) {
      window.clearInterval(this.carillonTimer);
      this.carillonTimer = null;
    }
    if (this.carillonMasterGain && this.ctx) {
      const now = this.ctx.currentTime;
      const gainNode = this.carillonMasterGain;
      this.carillonMasterGain = null;
      try {
        gainNode.gain.cancelScheduledValues(now);
        gainNode.gain.setValueAtTime(Math.max(0.0001, gainNode.gain.value), now);
        gainNode.gain.exponentialRampToValueAtTime(0.0001, now + 0.15);
        window.setTimeout(() => {
          try {
            gainNode.disconnect();
          } catch {
            // ignore
          }
        }, 180);
      } catch {
        // ignore
      }
    }
  }
}

export const soundEngine = new SoundEngine();
