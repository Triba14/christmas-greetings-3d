import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  animate,
  motion,
  useMotionValue,
  useMotionValueEvent,
  useSpring,
  useTransform,
} from "framer-motion";
import { ArrowLeft, Download, RotateCw, X } from "lucide-react";
import type { BigliettoFamiglia, ColoreSigillo } from "../biglietti";
import { soundEngine } from "../lib/sound";
import { haptics } from "../lib/haptics";
import { exportCardPng } from "../lib/exportCardPng";
import { OrnamentIcon } from "./OrnamentIcon";

interface InvitationModalProps {
  card: BigliettoFamiglia;
  dateLabel: string;
  signature: string;
  onMarkOpened: (card: BigliettoFamiglia) => void;
  onClose: () => void;
  onNotify: (message: string) => void;
}

const RING_CIRCUMFERENCE = 2 * Math.PI * 44; // r = 44 -> 276.46

const SEAL_GRADIENTS: Record<ColoreSigillo, string> = {
  bordeaux: "radial-gradient(circle at 32% 28%, #a12936 0%, #7d1924 55%, #510d14 100%)",
  blu: "radial-gradient(circle at 32% 28%, #2e66b8 0%, #1b4382 56%, #0e264d 100%)",
  oro: "radial-gradient(circle at 32% 28%, #e4c174 0%, #be9442 58%, #83601f 100%)",
  platino: "radial-gradient(circle at 32% 28%, #e4e9f2 0%, #adb7c7 56%, #687385 100%)",
  prugna: "radial-gradient(circle at 32% 28%, #963c9e 0%, #6d2375 56%, #421147 100%)",
  bosco: "radial-gradient(circle at 32% 28%, #2e6b50 0%, #1d4a36 58%, #0f2c1f 100%)",
  rame: "radial-gradient(circle at 32% 28%, #d17336 0%, #a34f1d 56%, #662d0c 100%)",
  ottanio: "radial-gradient(circle at 32% 28%, #218c99 0%, #14626d 56%, #0a3a42 100%)",
  rosa: "radial-gradient(circle at 32% 28%, #cf5d8a 0%, #a13a64 56%, #691d3d 100%)",
};

const GOLD_LINING_GRADIENT =
  "linear-gradient(135deg, #ebd08d 0%, #c79c49 48%, #f3dca2 100%)";

/** Curva quintica C²: velocità e accelerazione nulle agli estremi, zero strappi */
function smootherstep(t: number, edge0: number, edge1: number): number {
  const u = Math.max(0, Math.min(1, (t - edge0) / (edge1 - edge0)));
  return u * u * u * (u * (u * 6 - 15) + 10);
}

export function InvitationModal({
  card,
  dateLabel,
  signature,
  onMarkOpened,
  onClose,
  onNotify,
}: InvitationModalProps) {
  // Stati discreti minimi (nessun update a 60fps!)
  const [hasOpened, setHasOpened] = useState(false);
  const [isReading, setIsReading] = useState(false);
  const [flapBehind, setFlapBehind] = useState(false);
  const [cardAboveEnvelope, setCardAboveEnvelope] = useState(false);
  const [isPressing, setIsPressing] = useState(false);
  const [isFlipped, setIsFlipped] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const envelopeRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const activePointerId = useRef<number | null>(null);
  const startY = useRef(0);
  const holdStart = useRef(0);
  const rafId = useRef<number | null>(null);
  const isSwiping = useRef(false);
  const openedTriggered = useRef(false);
  const lastTickBucket = useRef(-1);
  const lastSwipeBucket = useRef(0);
  const startFlapAngleRef = useRef(0);
  const rustle2Played = useRef(false);
  const settleHapticPlayed = useRef(false);
  const masterAnimRef = useRef<ReturnType<typeof animate> | null>(null);

  // MotionValues puri per gesture e timeline unica 0 -> 1
  const gestureProgress = useMotionValue(0);
  const ringDashOffset = useTransform(gestureProgress, [0, 1], [RING_CIRCUMFERENCE, 0]);
  const dragFlapMV = useMotionValue(0);
  const dragFlapSpring = useSpring(dragFlapMV, { stiffness: 320, damping: 28 });

  const openT = useMotionValue(0);

  // Tilt 3D condiviso (busta in stato chiuso, poi biglietto in lettura)
  const tiltXRaw = useMotionValue(0);
  const tiltYRaw = useMotionValue(0);
  const rotateX = useSpring(tiltXRaw, { stiffness: 145, damping: 22 });
  const rotateY = useSpring(tiltYRaw, { stiffness: 145, damping: 22 });

  const sheenX = useTransform(rotateY, [-6, 6], ["18%", "82%"]);
  const sheenY = useTransform(rotateX, [-6, 6], ["82%", "18%"]);
  const envSheenGradient = useTransform(
    [sheenX, sheenY],
    ([x, y]) =>
      `radial-gradient(circle 190px at ${x} ${y}, rgba(240,215,151,0.28), transparent 70%)`
  );
  const cardSheenGradient = useTransform(
    [sheenX, sheenY],
    ([x, y]) =>
      `radial-gradient(circle 280px at ${x} ${y}, rgba(240,215,151,0.26) 0%, rgba(201,164,92,0.07) 42%, transparent 74%)`
  );

  // Trasformazioni 100% GPU della Busta (lockstep sub-pixel)
  const envY = useTransform(
    openT,
    (t) => 82 * smootherstep(t, 0.16, 0.56) + 170 * smootherstep(t, 0.48, 0.9)
  );
  const envScale = useTransform(openT, (t) => 1 - 0.1 * smootherstep(t, 0.18, 0.9));
  const envOpacity = useTransform(openT, (t) => 1 - smootherstep(t, 0.54, 0.88));
  const chromeOpacity = useTransform(openT, (t) => 1 - smootherstep(t, 0.0, 0.18));

  // Lembo 3D a doppia faccia (parte dall'angolo trascinato col dito)
  const flapRotateX = useTransform([openT, dragFlapSpring], ([t, drag]) => {
    const tNum = Number(t);
    const dragNum = Number(drag);
    if (tNum <= 0) return dragNum;
    return startFlapAngleRef.current + (180 - startFlapAngleRef.current) * smootherstep(tNum, 0.01, 0.4);
  });

  // Sigillo
  const sealScale = useTransform(openT, (t) => 1 + 0.14 * smootherstep(t, 0.0, 0.18));
  const sealOpacity = useTransform(openT, (t) => 1 - smootherstep(t, 0.0, 0.18));

  // Unico vero Biglietto su curva di Bézier quadratica continua C²
  const cardY = useTransform(openT, (t) => {
    const u = smootherstep(t, 0.16, 0.98);
    const oneMinusU = 1 - u;
    return 142 * oneMinusU * oneMinusU - 430 * u * oneMinusU;
  });
  const cardScale = useTransform(openT, (t) => 0.74 + 0.26 * smootherstep(t, 0.22, 0.98));
  const cardClip = useTransform(openT, (t) => {
    const topPct = 14 * (1 - smootherstep(t, 0.08, 0.28));
    const bottomPct =
      54 * (1 - smootherstep(t, 0.22, 0.78)) - 22 * smootherstep(t, 0.62, 0.96);
    const padPct = 14 * smootherstep(t, 0.22, 0.56);
    return `inset(${topPct - padPct}% ${-padPct}% ${bottomPct}% ${-padPct}% round 6px)`;
  });
  const bodyOpacity = useTransform(openT, (t) => smootherstep(t, 0.56, 0.94));
  const actionsOpacity = useTransform(openT, (t) => smootherstep(t, 0.72, 1.0));

  useMotionValueEvent(flapRotateX, "change", (deg) => {
    if (deg >= 90 && !flapBehind) {
      setFlapBehind(true);
    }
  });

  useMotionValueEvent(openT, "change", (t) => {
    if (t >= 0.22 && !rustle2Played.current) {
      rustle2Played.current = true;
      soundEngine.playPaperRustle(0.35, 0.075);
      soundEngine.playEnvelopeSlidePulse(0.9);
      haptics.iosMilestoneTick();
    }
    if (t >= 0.56 && !cardAboveEnvelope) {
      setCardAboveEnvelope(true);
      soundEngine.playEnvelopeSlidePulse(0.75);
      haptics.iosMilestoneTick();
    }
    if (t >= 0.9 && !settleHapticPlayed.current) {
      settleHapticPlayed.current = true;
      haptics.iosMilestoneTick();
    }
    if (t >= 0.999 && !isReading) {
      setIsReading(true);
    }
  });

  const paragraphs = useMemo(
    () =>
      String(card.messaggio || "")
        .split(/\n\s*\n/)
        .map((p) => p.trim())
        .filter(Boolean),
    [card.messaggio]
  );

  const hasPs = Boolean(card.ps && card.ps.trim());

  const triggerOpen = useCallback(() => {
    if (openedTriggered.current) return;
    openedTriggered.current = true;

    if (rafId.current) {
      cancelAnimationFrame(rafId.current);
      rafId.current = null;
    }

    startFlapAngleRef.current = dragFlapSpring.get();
    tiltXRaw.set(0);
    tiltYRaw.set(0);
    gestureProgress.set(1);
    setIsPressing(false);
    setHasOpened(true);
    onMarkOpened(card);

    haptics.sealBreak();
    soundEngine.playEnvelopeSlidePulse(1.1);
    soundEngine.playWarmCelestaChord();
    soundEngine.playPaperRustle(0.24, 0.07);

    masterAnimRef.current = animate(openT, 1, {
      duration: 1.56,
      ease: "linear",
      onComplete: () => {
        setIsReading(true);
      },
    });
  }, [card, dragFlapSpring, gestureProgress, onMarkOpened, openT, tiltXRaw, tiltYRaw]);

  useEffect(() => {
    return () => {
      if (rafId.current) cancelAnimationFrame(rafId.current);
      masterAnimRef.current?.stop();
      haptics.stop();
    };
  }, []);

  // Giroscopio in modalità lettura
  useEffect(() => {
    if (!isReading || !window.DeviceOrientationEvent) return;
    const onOrientation = (e: DeviceOrientationEvent) => {
      if (e.gamma === null || e.beta === null) return;
      const nx = Math.max(-5, Math.min(5, e.gamma * 0.16));
      const ny = Math.max(-5, Math.min(5, (e.beta - 45) * 0.12));
      tiltYRaw.set(nx);
      tiltXRaw.set(-ny);
    };
    window.addEventListener("deviceorientation", onOrientation, { passive: true });
    return () => window.removeEventListener("deviceorientation", onOrientation);
  }, [isReading, tiltXRaw, tiltYRaw]);

  const cancelInteraction = () => {
    if (rafId.current) {
      cancelAnimationFrame(rafId.current);
      rafId.current = null;
    }
    activePointerId.current = null;
    isSwiping.current = false;
    lastTickBucket.current = -1;
    lastSwipeBucket.current = 0;
    if (!openedTriggered.current) {
      setIsPressing(false);
      gestureProgress.set(0);
      dragFlapMV.set(0);
    }
  };

  const stepHold = (ts: number) => {
    if (activePointerId.current === null || isSwiping.current || openedTriggered.current) return;
    const elapsed = ts - holdStart.current;
    const nextProgress = Math.min(1, elapsed / 540);
    gestureProgress.set(nextProgress);

    const bucket = Math.floor(nextProgress * 6);
    if (bucket > lastTickBucket.current && bucket >= 1 && bucket <= 5) {
      lastTickBucket.current = bucket;
      haptics.sealHoldStep(nextProgress);
      soundEngine.playSealProgressTick(nextProgress);
    }

    if (nextProgress >= 1) {
      activePointerId.current = null;
      triggerOpen();
      return;
    }
    rafId.current = requestAnimationFrame(stepHold);
  };

  const handleEnvelopePointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (openedTriggered.current || activePointerId.current !== null) return;
    soundEngine.unlockFromUserGesture();
    activePointerId.current = e.pointerId;
    startY.current = e.clientY;
    holdStart.current = performance.now();
    isSwiping.current = false;
    lastTickBucket.current = -1;
    lastSwipeBucket.current = 0;

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignora
    }

    const target = e.target as HTMLElement;
    if (target.closest("[data-wax-seal]")) {
      haptics.tick(12);
      setIsPressing(true);
      rafId.current = requestAnimationFrame(stepHold);
    } else {
      haptics.tick(8);
    }
  };

  const handleEnvelopePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (envelopeRef.current && !openedTriggered.current) {
      const rect = envelopeRef.current.getBoundingClientRect();
      const nx = (e.clientX - rect.left) / rect.width - 0.5;
      const ny = (e.clientY - rect.top) / rect.height - 0.5;
      tiltYRaw.set(nx * 10);
      tiltXRaw.set(-ny * 8);
    }

    if (e.pointerId !== activePointerId.current || openedTriggered.current) return;
    const dy = startY.current - e.clientY;
    if (dy > 10) {
      isSwiping.current = true;
      setIsPressing(false);
      const p = Math.min(1, dy / 68);
      gestureProgress.set(p);
      dragFlapMV.set(p * 38);

      const swipeBucket = Math.min(5, Math.floor(p * 6));
      if (swipeBucket > lastSwipeBucket.current && p < 0.98) {
        lastSwipeBucket.current = swipeBucket;
        haptics.envelopeSlideStep(p);
        soundEngine.playSealProgressTick(p * 0.85);
      } else if (swipeBucket < lastSwipeBucket.current) {
        lastSwipeBucket.current = swipeBucket;
      }

      if (dy >= 68) {
        activePointerId.current = null;
        if (rafId.current) cancelAnimationFrame(rafId.current);
        triggerOpen();
      }
    }
  };

  const handleCardPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isReading || !cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    tiltYRaw.set(nx * 10);
    tiltXRaw.set(-ny * 8);
  };

  const handlePointerLeave = () => {
    if (isReading || !openedTriggered.current) {
      tiltXRaw.set(0);
      tiltYRaw.set(0);
    }
  };

  const handleToggleFlip = () => {
    if (!hasPs || !isReading) return;
    haptics.cardFlip();
    soundEngine.playPaperRustle(0.2, 0.065);
    setIsFlipped((prev) => !prev);
  };

  const handleSave = async () => {
    if (isSaving) return;
    setIsSaving(true);
    try {
      const outcome = await exportCardPng(card, { data: dateLabel, firma: signature });
      if (outcome === "downloaded") {
        onNotify("Biglietto salvato in alta risoluzione");
      } else if (outcome === "shared") {
        onNotify("Biglietto pronto per essere salvato");
      }
    } finally {
      setIsSaving(false);
    }
  };

  const sealColor = SEAL_GRADIENTS[card.sigillo] || SEAL_GRADIENTS.bordeaux;
  const envelopeBoxClass =
    "fixed inset-0 m-auto w-[min(90vw,380px)] h-[min(62vw,256px)] pointer-events-none";

  return (
    <motion.div
      className="fixed inset-0 z-40 flex items-center justify-center px-4 py-5 bg-[radial-gradient(circle_at_center,rgba(4,12,9,0.26)_0%,rgba(3,9,7,0.74)_100%)] overflow-y-auto"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
      onClick={(e) => {
        if (e.target === e.currentTarget && (!hasOpened || isReading)) onClose();
      }}
    >
      {/* Bottone chiusura quando la busta è ancora chiusa */}
      {!hasOpened && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Torna all'albero"
          className="fixed top-[max(16px,env(safe-area-inset-top))] left-[max(16px,env(safe-area-inset-left))] z-50 w-10 h-10 rounded-full grid place-items-center bg-[#091914]/75 border border-[#c9a45c]/30 text-[#f0d797]/85 hover:border-[#f0d797]/70 hover:text-[#f0d797] transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      )}

      {/* ====================================================================
          LIVELLO BUSTA RETRO (z-10) con fodera in foglia d'oro 24k
          ==================================================================== */}
      {!isReading && (
        <motion.div
          style={{
            y: envY,
            scale: envScale,
            opacity: envOpacity,
            rotateX,
            rotateY,
            willChange: "transform, opacity",
          }}
          className={`${envelopeBoxClass} z-10`}
        >
          <div
            className="relative w-full h-full rounded-[6px] overflow-hidden shadow-[0_28px_60px_rgba(0,0,0,0.62)] border border-[#c9a45c]/45"
            style={{ background: "linear-gradient(160deg, #eadec8 0%, #dbc9ad 100%)" }}
          >
            <div className="absolute inset-x-0 top-0 h-[55%]" style={{ background: GOLD_LINING_GRADIENT }} />
            <div
              className="absolute inset-x-0 top-0 h-[55%]"
              style={{
                background:
                  "radial-gradient(ellipse at 50% 0%, rgba(255,250,232,0.35), rgba(85,58,15,0.22) 85%)",
              }}
            />
            <div
              className="absolute inset-x-0 top-[44%] h-10"
              style={{ background: "linear-gradient(180deg, rgba(40,26,10,0.22), transparent)" }}
            />
          </div>
        </motion.div>
      )}

      {/* ====================================================================
          L'UNICO VERO BIGLIETTO (z-20 -> z-45) — Montato una sola volta!
          ==================================================================== */}
      <div
        className="relative w-full max-w-[440px] flex flex-col items-center gap-4 my-auto"
        style={{
          zIndex: cardAboveEnvelope ? 45 : 20,
          pointerEvents: isReading ? "auto" : "none",
        }}
      >
        <motion.div
          ref={cardRef}
          onPointerMove={handleCardPointerMove}
          onPointerLeave={handlePointerLeave}
          style={{
            y: cardY,
            scale: cardScale,
            clipPath: isReading ? undefined : cardClip,
            willChange: "transform",
          }}
          className="w-full perspective-1400"
        >
          <motion.div
            style={isReading ? { rotateX, rotateY } : undefined}
            className="w-full preserve-3d"
          >
            <motion.article
              aria-label={`Biglietto di auguri per ${card.nome}`}
              animate={{ rotateY: isFlipped ? 180 : 0 }}
              transition={{ type: "spring", stiffness: 120, damping: 18 }}
              className="relative w-full preserve-3d"
            >
              {/* FRONTE */}
              <div className="relative w-full min-h-[min(68dvh,548px)] rounded-[6px] cotton-paper text-[#241d18] p-3.5 backface-hidden flex overflow-hidden">
                <motion.div
                  aria-hidden="true"
                  className="absolute inset-0 pointer-events-none z-1 mix-blend-multiply"
                  style={{ background: cardSheenGradient }}
                />

                <div className="relative z-2 w-full border border-[#c9a45c]/65 px-5 sm:px-7 pt-6 pb-11 flex flex-col items-center text-center">
                  <div className="absolute inset-[5px] border border-[#c9a45c]/28 pointer-events-none" />

                  <div className="w-7 h-7 text-[#967231] mb-2.5 opacity-90">
                    <OrnamentIcon symbol={card.simbolo} className="w-full h-full" />
                  </div>

                  <p className="font-sans-luxury text-[10px] tracking-[0.24em] uppercase text-[#7a6b5d] mb-3.5">
                    {dateLabel}
                  </p>

                  <h2 className="font-serif-luxury italic font-medium text-[clamp(1.45rem,4.6vw,1.8rem)] text-[#241d18] mb-3.5">
                    {card.saluto || `Per ${card.nome},`}
                  </h2>

                  <motion.div
                    style={{ opacity: bodyOpacity }}
                    className="w-full max-w-[34ch] text-left text-[clamp(1.02rem,3.3vw,1.14rem)] leading-[1.62] text-[#4e4238] space-y-3 mb-5"
                  >
                    {paragraphs.map((p, idx) => (
                      <p key={idx} className={idx === 0 ? "drop-cap-letter" : ""}>
                        {p}
                      </p>
                    ))}
                  </motion.div>

                  {/* Firma calligrafica animata */}
                  <motion.div
                    style={{ opacity: bodyOpacity }}
                    className="mt-auto w-full flex flex-col items-center pt-1"
                  >
                    <motion.div
                      initial={{ clipPath: "inset(-18% 100% -28% 0)" }}
                      animate={
                        isReading
                          ? { clipPath: "inset(-18% 0% -28% 0)" }
                          : { clipPath: "inset(-18% 100% -28% 0)" }
                      }
                      transition={{ duration: 1.15, ease: [0.22, 1, 0.36, 1] }}
                    >
                      <span className="inline-block font-script-luxury text-[clamp(1.8rem,5.5vw,2.2rem)] text-[#241d18] leading-tight px-2 py-1">
                        {signature}
                      </span>
                    </motion.div>

                    <svg className="w-[152px] h-4 text-[#c9a45c] -mt-0.5" viewBox="0 0 180 20" fill="none" aria-hidden="true">
                      <motion.path
                        d="M8 12 C48 4, 96 17, 136 9 C152 6, 166 8, 173 11"
                        stroke="currentColor"
                        strokeWidth="1.25"
                        strokeLinecap="round"
                        initial={{ pathLength: 0 }}
                        animate={isReading ? { pathLength: 1 } : { pathLength: 0 }}
                        transition={{ duration: 0.9, delay: 0.4, ease: [0.22, 1, 0.36, 1] }}
                      />
                    </svg>
                  </motion.div>

                  {hasPs && (
                    <motion.button
                      type="button"
                      style={{ opacity: actionsOpacity }}
                      onClick={handleToggleFlip}
                      className="absolute bottom-3 right-3.5 inline-flex items-center gap-1.5 px-2 py-1 font-sans-luxury text-[10px] tracking-[0.14em] uppercase text-[#967231] opacity-85 hover:opacity-100 transition-opacity cursor-pointer"
                    >
                      <span>Gira per il P.S.</span>
                      <span aria-hidden="true">↻</span>
                    </motion.button>
                  )}
                </div>
              </div>

              {/* RETRO (P.S.) */}
              {hasPs && (
                <div className="absolute inset-0 rounded-[6px] cotton-paper text-[#241d18] p-3.5 backface-hidden-back flex overflow-hidden">
                  <motion.div
                    aria-hidden="true"
                    className="absolute inset-0 pointer-events-none z-1 mix-blend-multiply"
                    style={{ background: cardSheenGradient }}
                  />

                  <div className="relative z-2 w-full border border-[#c9a45c]/65 px-6 py-8 flex flex-col items-center justify-center text-center">
                    <div className="absolute inset-[5px] border border-[#c9a45c]/28 pointer-events-none" />

                    <div className="w-6 h-6 text-[#967231] mb-2 opacity-90">
                      <OrnamentIcon symbol="stella" className="w-full h-full" />
                    </div>

                    <p className="font-serif-luxury italic text-[1.75rem] text-[#967231] my-2">P.S.</p>
                    <p className="max-w-[28ch] font-serif-luxury italic text-[clamp(1.12rem,3.6vw,1.28rem)] leading-[1.58] text-[#241d18] mb-6">
                      {card.ps}
                    </p>
                    <p className="font-sans-luxury text-[10px] tracking-[0.22em] uppercase text-[#7a6b5d]">
                      Per {card.nome}
                    </p>

                    <button
                      type="button"
                      onClick={handleToggleFlip}
                      className="absolute bottom-3 right-3.5 inline-flex items-center gap-1.5 px-2 py-1 font-sans-luxury text-[10px] tracking-[0.14em] uppercase text-[#967231] opacity-85 hover:opacity-100 transition-opacity cursor-pointer"
                    >
                      <span aria-hidden="true">↺</span>
                      <span>Torna al fronte</span>
                    </button>
                  </div>
                </div>
              )}
            </motion.article>
          </motion.div>
        </motion.div>

        {/* Barra azioni sotto al biglietto (sempre presente nel layout, opacity da openT) */}
        <motion.div
          style={{ opacity: actionsOpacity }}
          className="w-full flex flex-wrap items-center justify-center gap-2.5 h-[42px]"
        >
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-[#0b1d17]/80 border border-[#c9a45c]/35 text-[#f4ebd8] font-sans-luxury text-[11.5px] tracking-[0.12em] uppercase hover:border-[#f0d797]/75 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Torna all'albero</span>
          </button>

          {hasPs && (
            <button
              type="button"
              onClick={handleToggleFlip}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-[#0b1d17]/80 border border-[#c9a45c]/35 text-[#f4ebd8] font-sans-luxury text-[11.5px] tracking-[0.12em] uppercase hover:border-[#f0d797]/75 transition-colors cursor-pointer"
            >
              <RotateCw className="w-3.5 h-3.5" />
              <span>{isFlipped ? "Fronte" : "Gira biglietto"}</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-gradient-to-br from-[#e2c27c] to-[#bf9445] text-[#1c1510] font-sans-luxury font-medium text-[11.5px] tracking-[0.12em] uppercase shadow-[0_8px_22px_rgba(201,164,92,0.3)] hover:brightness-105 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-60"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{isSaving ? "Preparo..." : "Salva ricordo"}</span>
          </button>
        </motion.div>
      </div>

      {/* ====================================================================
          LIVELLO TASCA FRONTALE A V (z-30) + SIGILLO + INTERAZIONE TATTILE
          ==================================================================== */}
      {!isReading && (
        <motion.div
          ref={envelopeRef}
          onPointerDown={handleEnvelopePointerDown}
          onPointerMove={handleEnvelopePointerMove}
          onPointerUp={(e) => {
            if (e.pointerId === activePointerId.current) cancelInteraction();
          }}
          onPointerCancel={(e) => {
            if (e.pointerId === activePointerId.current) cancelInteraction();
          }}
          onPointerLeave={handlePointerLeave}
          style={{
            y: envY,
            scale: envScale,
            opacity: envOpacity,
            rotateX,
            rotateY,
            willChange: "transform, opacity",
          }}
          className={`fixed inset-0 m-auto w-[min(90vw,380px)] h-[min(62vw,256px)] z-30 touch-none select-none ${
            hasOpened ? "pointer-events-none" : "pointer-events-auto cursor-grab active:cursor-grabbing"
          }`}
        >
          {/* Data sopra la busta */}
          <motion.p
            style={{ opacity: chromeOpacity }}
            className="absolute -top-9 inset-x-0 text-center font-sans-luxury text-[11px] tracking-[0.26em] uppercase text-[#f0d797]/85 pointer-events-none"
          >
            {dateLabel}
          </motion.p>

          {/* Tasca Frontale a V */}
          <div
            className="absolute inset-0 rounded-[6px] overflow-hidden pointer-events-none border-b border-x border-[#c9a45c]/50"
            style={{ clipPath: "polygon(0 0, 50% 45%, 100% 0, 100% 100%, 0 100%)" }}
          >
            <div
              className="absolute inset-0"
              style={{ backgroundColor: "#f3ead9", clipPath: "polygon(0 0, 50% 45%, 0 100%)" }}
            />
            <div
              className="absolute inset-0"
              style={{ backgroundColor: "#efe4d0", clipPath: "polygon(100% 0, 50% 45%, 100% 100%)" }}
            />
            <div
              className="absolute inset-0"
              style={{
                background: "linear-gradient(180deg, #fcf8f0 0%, #efe2cc 100%)",
                clipPath: "polygon(0 100%, 50% 44%, 100% 100%)",
                filter: "drop-shadow(0 -2px 6px rgba(0,0,0,0.09))",
              }}
            />
            <div className="absolute inset-[6px] border-b border-x border-[#c9a45c]/30 rounded-b-[4px]" />
            <motion.div className="absolute inset-0 opacity-40" style={{ background: envSheenGradient }} />

            <div className="absolute bottom-[9%] inset-x-0 px-6 text-center flex flex-col items-center gap-0.5 z-10">
              <span className="font-sans-luxury text-[9.5px] tracking-[0.28em] uppercase text-[#7a6b5d]">
                Per
              </span>
              <span className="font-script-luxury text-[clamp(1.78rem,5.8vw,2.3rem)] text-[#241d18] leading-[1.05] whitespace-nowrap">
                {card.nome}
              </span>
            </div>
          </div>

          {/* Suggerimento sotto la busta */}
          <motion.p
            style={{ opacity: chromeOpacity }}
            className="absolute -bottom-9 inset-x-0 text-center font-sans-luxury text-[12px] tracking-[0.1em] text-[#f4ebd8]/75 pointer-events-none"
          >
            Tieni premuto sul sigillo o scorri verso l'alto
          </motion.p>
        </motion.div>
      )}

      {/* ====================================================================
          LIVELLO LEMBO 3D A DOPPIA FACCIA (z-35 -> z-15)
          ==================================================================== */}
      {!isReading && (
        <motion.div
          style={{
            y: envY,
            scale: envScale,
            opacity: envOpacity,
            rotateX,
            rotateY,
            zIndex: flapBehind ? 15 : 35,
            willChange: "transform, opacity",
          }}
          className={envelopeBoxClass}
        >
          <div className="absolute top-0 inset-x-0 h-[45%]" style={{ perspective: "1100px" }}>
            <motion.div
              style={{
                rotateX: flapRotateX,
                transformOrigin: "top center",
                transformStyle: "preserve-3d",
                filter: "drop-shadow(0 5px 10px rgba(0,0,0,0.16))",
              }}
              className="relative w-full h-full"
            >
              {/* Faccia esterna */}
              <div
                className="absolute inset-0 backface-hidden border-t border-[#c9a45c]/55"
                style={{
                  background: "linear-gradient(180deg, #fcf8f0 0%, #ede0ca 100%)",
                  clipPath: "polygon(0 0, 100% 0, 50% 100%)",
                }}
              >
                <div
                  className="w-full h-full border-b border-[#c9a45c]/35"
                  style={{ clipPath: "polygon(3% 0, 97% 0, 50% 93%)" }}
                />
              </div>

              {/* Faccia interna: Foglia d'oro 24k */}
              <div
                className="absolute inset-0 backface-hidden"
                style={{
                  transform: "rotateX(180deg)",
                  background: GOLD_LINING_GRADIENT,
                  clipPath: "polygon(0 0, 100% 0, 50% 100%)",
                }}
              />
            </motion.div>
          </div>
        </motion.div>
      )}

      {/* ====================================================================
          LIVELLO SIGILLO IN CERALACCA (z-40, sempre davanti al lembo z-35)
          ==================================================================== */}
      {!isReading && (
        <motion.div
          style={{
            y: envY,
            scale: envScale,
            opacity: envOpacity,
            rotateX,
            rotateY,
            willChange: "transform, opacity",
          }}
          className="fixed inset-0 m-auto w-[min(90vw,380px)] h-[min(62vw,256px)] z-40 pointer-events-none"
        >
          <motion.button
            type="button"
            data-wax-seal
            aria-label="Tieni premuto o scorri verso l'alto per aprire il sigillo"
            onPointerDown={handleEnvelopePointerDown}
            onPointerMove={handleEnvelopePointerMove}
            onPointerUp={(e) => {
              if (e.pointerId === activePointerId.current) cancelInteraction();
            }}
            onPointerCancel={(e) => {
              if (e.pointerId === activePointerId.current) cancelInteraction();
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                soundEngine.unlockFromUserGesture();
                triggerOpen();
              }
            }}
            style={{ scale: sealScale, opacity: sealOpacity }}
            className={`absolute left-1/2 top-[44%] -translate-x-1/2 -translate-y-1/2 w-[78px] h-[78px] grid place-items-center touch-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f0d797] rounded-full ${
              hasOpened ? "pointer-events-none" : "pointer-events-auto cursor-pointer"
            }`}
          >
            <svg className="absolute inset-0 w-full h-full -rotate-90 pointer-events-none" viewBox="0 0 100 100">
              <circle cx="50" cy="50" r="44" fill="none" stroke="rgba(240,215,151,0.22)" strokeWidth="2.2" />
              <motion.circle
                cx="50"
                cy="50"
                r="44"
                fill="none"
                stroke="#f0d797"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeDasharray={RING_CIRCUMFERENCE}
                style={{
                  strokeDashoffset: ringDashOffset,
                  filter: "drop-shadow(0 0 6px rgba(240,215,151,0.85))",
                }}
              />
            </svg>

            <motion.span
              animate={
                isPressing
                  ? {
                      scale: 0.94,
                      rotate: [0, -1.4, 1.4, -0.9, 0],
                      transition: {
                        scale: { duration: 0.14 },
                        rotate: { repeat: Infinity, duration: 0.22 },
                      },
                    }
                  : {
                      scale: 1,
                      rotate: 0,
                      transition: { duration: 0.18 },
                    }
              }
              className="relative w-[58px] h-[58px] grid place-items-center shadow-[0_8px_18px_rgba(0,0,0,0.4),inset_0_2px_4px_rgba(255,255,255,0.24),inset_0_-4px_8px_rgba(0,0,0,0.45)]"
              style={{
                background: sealColor,
                borderRadius: "52% 48% 51% 49% / 49% 52% 48% 51%",
              }}
            >
              <span className="absolute inset-[5px] rounded-full border border-[#fff0d2]/25 shadow-inner" />
              <span className="relative font-serif-luxury text-[1.55rem] font-semibold text-[#fff2d6]/92 drop-shadow">
                {(card.iniziale || card.nome.slice(0, 1)).toUpperCase()}
              </span>
            </motion.span>
          </motion.button>

          {/* 18 Scintille dorate allo schiudersi */}
          {hasOpened && (
            <div className="absolute left-1/2 top-[44%] pointer-events-none">
              {Array.from({ length: 18 }).map((_, idx) => {
                const angle = (Math.PI * 2 * idx) / 18;
                const dist = 42 + (idx % 3) * 20;
                return (
                  <motion.span
                    key={idx}
                    initial={{ x: 0, y: 0, scale: 1, opacity: 1 }}
                    animate={{
                      x: Math.cos(angle) * dist,
                      y: Math.sin(angle) * dist,
                      scale: 0.15,
                      opacity: 0,
                    }}
                    transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
                    className="absolute w-1.5 h-1.5 rounded-full bg-[#f0d797] shadow-[0_0_8px_rgba(240,215,151,0.95)]"
                  />
                );
              })}
            </div>
          )}
        </motion.div>
      )}
    </motion.div>
  );
}
