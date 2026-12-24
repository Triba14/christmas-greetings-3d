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

function CardCornerFlourishes() {
  return (
    <div aria-hidden="true" className="pointer-events-none">
      <span className="absolute top-2.5 left-2.5 w-3.5 h-3.5 border-t border-l border-[#c59b45]/75" />
      <span className="absolute top-2.5 right-2.5 w-3.5 h-3.5 border-t border-r border-[#c59b45]/75" />
      <span className="absolute bottom-2.5 left-2.5 w-3.5 h-3.5 border-b border-l border-[#c59b45]/75" />
      <span className="absolute bottom-2.5 right-2.5 w-3.5 h-3.5 border-b border-r border-[#c59b45]/75" />
    </div>
  );
}

/** Curva quintica C²: velocità e accelerazione nulle agli estremi, zero strappi */
function smootherstep(t: number, edge0: number, edge1: number): number {
  const u = Math.max(0, Math.min(1, (t - edge0) / (edge1 - edge0)));
  return u * u * u * (u * (u * 6 - 15) + 10);
}

let paperGrainInitialized = false;
function ensurePaperGrainBitmap() {
  if (paperGrainInitialized || typeof document === "undefined") return;
  paperGrainInitialized = true;
  try {
    const size = 96;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let seed = 48271;
    const nextRand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < 620; i++) {
      const x = Math.floor(nextRand() * size);
      const y = Math.floor(nextRand() * size);
      const dark = nextRand() > 0.45;
      ctx.fillStyle = dark ? "rgba(120, 95, 65, 0.032)" : "rgba(255, 255, 255, 0.045)";
      ctx.fillRect(x, y, 1, 1);
    }

    const dataUrl = canvas.toDataURL("image/png");
    document.documentElement.style.setProperty("--paper-grain", `url("${dataUrl}")`);
  } catch {
    // Fallback silenzioso senza grana
  }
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
  const [isPressing, setIsPressing] = useState(false);
  const [isFlipped, setIsFlipped] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const envelopeRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const activePointerId = useRef<number | null>(null);
  const startY = useRef(0);
  const holdStart = useRef(0);
  const rafId = useRef<number | null>(null);
  const openedTriggered = useRef(false);
  const markedOpenedRef = useRef(false);
  const isPressingRef = useRef(false);
  const holdProgressRef = useRef(0);
  const swipeProgressRef = useRef(0);
  const lastMoveYRef = useRef(0);
  const lastMoveTimeRef = useRef(0);
  const velocityYRef = useRef(0);
  const lastTickBucket = useRef(-1);
  const rustle2Played = useRef(false);
  const midSlidePlayed = useRef(false);
  const settleHapticPlayed = useRef(false);
  const hasGyroDataRef = useRef(false);
  const prefersReducedMotion = useMemo(
    () =>
      typeof window !== "undefined" &&
      Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches),
    []
  );
  const masterAnimRef = useRef<ReturnType<typeof animate> | null>(null);
  const progressDecayAnimRef = useRef<ReturnType<typeof animate> | null>(null);
  const pullDecayAnimRef = useRef<ReturnType<typeof animate> | null>(null);

  // MotionValues puri per gesture e timeline unica 0 -> 1
  const gestureProgress = useMotionValue(0);
  const ringDashOffset = useTransform(gestureProgress, [0, 1], [RING_CIRCUMFERENCE, 0]);
  const pullY = useMotionValue(0);
  const introT = useMotionValue(prefersReducedMotion ? 1 : 0);

  const openT = useMotionValue(0);

  // Tilt 3D condiviso (busta in stato chiuso, poi biglietto in lettura)
  const tiltXRaw = useMotionValue(0);
  const tiltYRaw = useMotionValue(0);
  const rotateX = useSpring(tiltXRaw, { stiffness: 145, damping: 22 });
  const rotateY = useSpring(tiltYRaw, { stiffness: 145, damping: 22 });

  const sheenOffsetX = useTransform(rotateY, [-6, 6], [-48, 48]);
  const sheenOffsetY = useTransform(rotateX, [-6, 6], [48, -48]);
  const cardSheenY = useTransform(
    [sheenOffsetY, openT],
    ([sy, t]) =>
      Number(sy) +
      92 * Math.sin(smootherstep(Number(t), 0.18, 0.96) * Math.PI) -
      24 * (1 - smootherstep(Number(t), 0.18, 0.96))
  );

  // Trasformazioni 100% GPU della Busta (lockstep sub-pixel + arrivo 3D + rinculo fisico)
  const envY = useTransform(
    openT,
    (t) => 82 * smootherstep(t, 0.16, 0.56) + 170 * smootherstep(t, 0.48, 0.9)
  );
  const envYCombined = useTransform(
    [envY, pullY, introT],
    ([ey, py, it]) => Number(ey) + Number(py) + (1 - Number(it)) * 24
  );
  const envScale = useTransform(openT, (t) => 1 - 0.1 * smootherstep(t, 0.18, 0.9));
  const envScaleCombined = useTransform(
    [envScale, introT],
    ([es, it]) => Number(es) * (0.89 + 0.11 * Number(it))
  );
  const envRotateX = useTransform(
    [rotateX, introT, gestureProgress, openT],
    ([rx, it, gp, t]) => {
      const tv = Number(t);
      const arrival = (1 - Number(it)) * 7.5;
      const charge = Number(gp) * 3.4 * (1 - smootherstep(tv, 0, 0.16));
      const recoil = 11.5 * smootherstep(tv, 0.14, 0.84);
      return Number(rx) + arrival + charge + recoil;
    }
  );
  const envOpacity = useTransform(openT, (t) => 1 - smootherstep(t, 0.54, 0.88));
  const chromeOpacity = useTransform(openT, (t) => 1 - smootherstep(t, 0.0, 0.18));

  // Lembo 3D a doppia faccia: scatto rapido di rilascio ceralacca + riflesso oro 24k
  const flapRotateX = useTransform(openT, (t) => {
    const u = Math.max(0, Math.min(1, (t - 0.015) / 0.365));
    return 180 * (1 - Math.pow(1 - u, 2.75));
  });
  const flapZ = useTransform(flapRotateX, (deg) => (deg >= 90 ? 15 : 35));
  const flapOuterShade = useTransform(flapRotateX, [0, 90], [0, 0.22]);
  const flapGoldGleam = useTransform(flapRotateX, [90, 134, 180], [0.45, 0.85, 0.06]);
  const throatGlowOpacity = useTransform(
    openT,
    (t) => smootherstep(t, 0.015, 0.2) * (1 - smootherstep(t, 0.44, 0.76))
  );

  // Sigillo: fessura luminosa crescente in tensione
  const crackOpacity = useTransform(gestureProgress, [0.1, 0.95], [0, 0.95]);
  const crackLength = useTransform(gestureProgress, [0.08, 0.95], [0, 1]);

  // Unico vero Biglietto su curva di Bézier quadratica continua C² + arco 3D di estrazione
  const cardZ = useTransform(openT, (t) => (t >= 0.56 ? 45 : 20));
  const cardY = useTransform(openT, (t) => {
    const u = smootherstep(t, 0.16, 0.98);
    const oneMinusU = 1 - u;
    return 142 * oneMinusU * oneMinusU - 430 * u * oneMinusU;
  });
  const cardYCombined = useTransform([cardY, pullY, introT], ([cy, py, it]) => {
    const f = 0.89 + 0.11 * Number(it);
    return Number(cy) * f + Number(py) + (1 - Number(it)) * 24;
  });
  const cardScale = useTransform(openT, (t) => 0.74 + 0.26 * smootherstep(t, 0.22, 0.98));
  const cardScaleCombined = useTransform(
    [cardScale, introT],
    ([cs, it]) => Number(cs) * (0.89 + 0.11 * Number(it))
  );
  const cardRotateX = useTransform(
    [rotateX, introT, gestureProgress, openT],
    ([rx, it, gp, t]) => {
      const tv = Number(t);
      const arrival = (1 - Number(it)) * 7.5;
      const charge = Number(gp) * 3.4 * (1 - smootherstep(tv, 0, 0.16));
      const extractArc =
        5.5 * smootherstep(tv, 0.04, 0.24) * (1 - smootherstep(tv, 0.24, 0.5)) -
        5.2 * Math.sin(smootherstep(tv, 0.3, 0.98) * Math.PI);
      return Number(rx) + arrival + charge + extractArc;
    }
  );
  const cardClip = useTransform(openT, (t) => {
    if (t >= 0.78) return "none";
    const topPct = 14 * (1 - smootherstep(t, 0.08, 0.28));
    const bottomPct =
      54 * (1 - smootherstep(t, 0.22, 0.78)) - 22 * smootherstep(t, 0.62, 0.96);
    const padPct = 14 * smootherstep(t, 0.22, 0.56);
    return `inset(${topPct - padPct}% ${-padPct}% ${bottomPct}% ${-padPct}%)`;
  });
  const bodyOpacity = useTransform(openT, (t) => smootherstep(t, 0.56, 0.94));
  const actionsOpacity = useTransform(openT, (t) => smootherstep(t, 0.72, 1.0));

  useMotionValueEvent(openT, "change", (t) => {
    if (t >= 0.22 && !rustle2Played.current) {
      rustle2Played.current = true;
      soundEngine.playPaperRustle(0.35, 0.075);
      soundEngine.playEnvelopeSlidePulse(0.9);
      haptics.iosMilestoneTick();
    }
    if (t >= 0.56 && !midSlidePlayed.current) {
      midSlidePlayed.current = true;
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
    progressDecayAnimRef.current?.stop();
    progressDecayAnimRef.current = null;
    pullDecayAnimRef.current?.stop();

    tiltXRaw.set(0);
    tiltYRaw.set(0);
    gestureProgress.set(1);
    isPressingRef.current = false;
    setIsPressing(false);
    setHasOpened(true);

    haptics.sealBreak();
    soundEngine.playWaxCrackSnap();
    soundEngine.playEnvelopeSlidePulse(1.1);
    soundEngine.playWarmCelestaChord();
    soundEngine.playPaperRustle(0.24, 0.07);

    // Riporta a zero la leggera trazione verso l'alto in continuità C¹ con openT
    pullDecayAnimRef.current = animate(pullY, 0, {
      duration: 0.32,
      ease: [0.22, 1, 0.36, 1],
    });

    masterAnimRef.current = animate(openT, 1, {
      duration: prefersReducedMotion ? 0.9 : 1.58,
      ease: "linear",
      onComplete: () => {
        setIsReading(true);
        if (!markedOpenedRef.current) {
          markedOpenedRef.current = true;
          onMarkOpened(card);
        }
      },
    });
  }, [card, gestureProgress, onMarkOpened, openT, prefersReducedMotion, pullY, tiltXRaw, tiltYRaw]);

  useEffect(() => {
    ensurePaperGrainBitmap();
    const introAnim = prefersReducedMotion
      ? null
      : animate(introT, 1, { duration: 0.48, ease: [0.22, 1, 0.36, 1] });
    return () => {
      introAnim?.stop();
      if (rafId.current) cancelAnimationFrame(rafId.current);
      masterAnimRef.current?.stop();
      progressDecayAnimRef.current?.stop();
      pullDecayAnimRef.current?.stop();
      if (openedTriggered.current && !markedOpenedRef.current) {
        markedOpenedRef.current = true;
        onMarkOpened(card);
      }
      haptics.stop();
    };
  }, [card, introT, onMarkOpened, prefersReducedMotion]);

  // Giroscopio in modalità lettura
  useEffect(() => {
    if (!isReading || prefersReducedMotion || !window.DeviceOrientationEvent) return;
    const onOrientation = (e: DeviceOrientationEvent) => {
      if (e.gamma === null || e.beta === null) return;
      hasGyroDataRef.current = true;
      const nx = Math.max(-5, Math.min(5, e.gamma * 0.16));
      const ny = Math.max(-5, Math.min(5, (e.beta - 45) * 0.12));
      tiltYRaw.set(nx);
      tiltXRaw.set(-ny);
    };
    window.addEventListener("deviceorientation", onOrientation, { passive: true });
    return () => window.removeEventListener("deviceorientation", onOrientation);
  }, [isReading, prefersReducedMotion, tiltXRaw, tiltYRaw]);

  const cancelInteraction = () => {
    if (rafId.current) {
      cancelAnimationFrame(rafId.current);
      rafId.current = null;
    }
    activePointerId.current = null;
    holdProgressRef.current = 0;
    swipeProgressRef.current = 0;
    velocityYRef.current = 0;
    lastTickBucket.current = -1;
    if (!openedTriggered.current) {
      isPressingRef.current = false;
      setIsPressing(false);
      progressDecayAnimRef.current?.stop();
      progressDecayAnimRef.current = animate(gestureProgress, 0, {
        duration: 0.26,
        ease: [0.22, 1, 0.36, 1],
      });
      pullDecayAnimRef.current?.stop();
      pullDecayAnimRef.current = animate(pullY, 0, {
        duration: 0.28,
        ease: [0.22, 1, 0.36, 1],
      });
    }
  };

  const stepHold = (ts: number) => {
    if (activePointerId.current === null || openedTriggered.current) return;
    const elapsed = ts - holdStart.current;
    holdProgressRef.current = Math.min(1, elapsed / 540);
    const combined = Math.max(holdProgressRef.current, swipeProgressRef.current);
    gestureProgress.set(combined);

    const bucket = Math.floor(combined * 6);
    if (bucket > lastTickBucket.current && bucket >= 1 && bucket <= 5) {
      lastTickBucket.current = bucket;
      haptics.sealHoldStep(combined);
      soundEngine.playSealProgressTick(combined);
    }

    if (combined >= 1) {
      activePointerId.current = null;
      triggerOpen();
      return;
    }
    rafId.current = requestAnimationFrame(stepHold);
  };

  const handleEnvelopePointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (openedTriggered.current || activePointerId.current !== null) return;
    soundEngine.unlockFromUserGesture();
    progressDecayAnimRef.current?.stop();
    pullDecayAnimRef.current?.stop();

    const now = performance.now();
    activePointerId.current = e.pointerId;
    startY.current = e.clientY;
    lastMoveYRef.current = e.clientY;
    lastMoveTimeRef.current = now;
    velocityYRef.current = 0;
    holdStart.current = now;
    holdProgressRef.current = 0;
    swipeProgressRef.current = 0;
    lastTickBucket.current = -1;

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignora
    }

    const target = e.target as HTMLElement;
    if (target.closest("[data-wax-seal]")) {
      haptics.tick(12);
      isPressingRef.current = true;
      setIsPressing(true);
      rafId.current = requestAnimationFrame(stepHold);
    } else {
      haptics.tick(8);
    }
  };

  const handleEnvelopePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (e.pointerType === "mouse" && envelopeRef.current && !openedTriggered.current) {
      const rect = envelopeRef.current.getBoundingClientRect();
      const nx = (e.clientX - rect.left) / rect.width - 0.5;
      const ny = (e.clientY - rect.top) / rect.height - 0.5;
      tiltYRaw.set(nx * 10);
      tiltXRaw.set(-ny * 8);
    }

    if (e.pointerId !== activePointerId.current || openedTriggered.current) return;

    const now = performance.now();
    const dtMs = Math.max(1, now - lastMoveTimeRef.current);
    const instVelY = (e.clientY - lastMoveYRef.current) / dtMs;
    velocityYRef.current = velocityYRef.current * 0.55 + instVelY * 0.45;
    lastMoveYRef.current = e.clientY;
    lastMoveTimeRef.current = now;

    const dy = startY.current - e.clientY;
    if (dy < -28) {
      cancelInteraction();
      return;
    }

    if (dy > 4) {
      if (!isPressingRef.current) {
        isPressingRef.current = true;
        setIsPressing(true);
      }

      const sp = Math.min(1, (dy - 4) / 62);
      swipeProgressRef.current = sp;
      pullY.set(-16 * Math.pow(sp, 0.85));

      const combined = Math.max(holdProgressRef.current, sp);
      gestureProgress.set(combined);

      const bucket = Math.floor(combined * 6);
      if (bucket > lastTickBucket.current && bucket >= 1 && bucket <= 5 && combined < 0.98) {
        lastTickBucket.current = bucket;
        haptics.sealHoldStep(combined);
        soundEngine.playSealProgressTick(combined);
      }

      if (combined >= 1) {
        activePointerId.current = null;
        if (rafId.current) cancelAnimationFrame(rafId.current);
        rafId.current = null;
        triggerOpen();
      }
    }
  };

  const handleEnvelopePointerUp = (e: React.PointerEvent<HTMLElement>) => {
    if (e.pointerId !== activePointerId.current) return;
    if (!openedTriggered.current) {
      const dy = startY.current - e.clientY;
      const isUpwardFlick = dy >= 26 && velocityYRef.current < -0.3;
      if (isUpwardFlick || swipeProgressRef.current >= 0.72) {
        if (rafId.current) cancelAnimationFrame(rafId.current);
        rafId.current = null;
        activePointerId.current = null;
        triggerOpen();
        return;
      }
    }
    cancelInteraction();
  };

  const handleCardPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isReading || prefersReducedMotion || !cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    const nx = Math.max(-0.5, Math.min(0.5, (e.clientX - rect.left) / rect.width - 0.5));
    const ny = Math.max(-0.5, Math.min(0.5, (e.clientY - rect.top) / rect.height - 0.5));
    const factorX = e.pointerType === "mouse" ? 10 : 7;
    const factorY = e.pointerType === "mouse" ? 8 : 5.5;
    tiltYRaw.set(nx * factorX);
    tiltXRaw.set(-ny * factorY);
  };

  const handleCardPointerEnd = () => {
    if (!hasGyroDataRef.current) {
      tiltXRaw.set(0);
      tiltYRaw.set(0);
    }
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
      const { exportCardPng } = await import("../lib/exportCardPng");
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
      role="dialog"
      aria-modal="true"
      aria-label={`Biglietto di Natale per ${card.nome}`}
      className="fixed inset-0 z-40 flex items-center justify-center px-3.5 sm:px-4 pt-[max(14px,env(safe-area-inset-top))] pb-[max(18px,env(safe-area-inset-bottom))] bg-[radial-gradient(circle_at_center,rgba(4,12,9,0.26)_0%,rgba(3,9,7,0.74)_100%)] overflow-y-auto"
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
            transformPerspective: 1200,
            y: envYCombined,
            scale: envScaleCombined,
            opacity: envOpacity,
            rotateX: envRotateX,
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
            <motion.div
              aria-hidden="true"
              className="absolute inset-0 pointer-events-none"
              style={{
                opacity: throatGlowOpacity,
                background:
                  "radial-gradient(ellipse at 50% 34%, rgba(255,241,196,0.78) 0%, rgba(226,184,96,0.28) 48%, transparent 78%)",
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
      <motion.div
        className="relative w-full max-w-[440px] flex flex-col items-center gap-3 sm:gap-4 my-auto"
        style={{
          zIndex: cardZ,
          pointerEvents: isReading ? "auto" : "none",
        }}
      >
        <motion.div
          ref={cardRef}
          onPointerMove={handleCardPointerMove}
          onPointerUp={handleCardPointerEnd}
          onPointerCancel={handleCardPointerEnd}
          onPointerLeave={handlePointerLeave}
          style={{
            y: cardYCombined,
            scale: cardScaleCombined,
            clipPath: isReading ? undefined : cardClip,
            willChange: "transform",
          }}
          className="w-full perspective-1400 touch-manipulation"
        >
          <motion.div
            style={{ rotateX: cardRotateX, rotateY }}
            className="w-full preserve-3d"
          >
            <motion.article
              aria-label={`Biglietto di auguri per ${card.nome}`}
              animate={{ rotateY: isFlipped ? 180 : 0 }}
              transition={{ type: "spring", stiffness: 135, damping: 20, mass: 0.9 }}
              className="relative w-full preserve-3d"
            >
              {/* FRONTE */}
              <div
                className={`relative w-full min-h-[min(60dvh,500px)] sm:min-h-[min(68dvh,548px)] rounded-[6px] cotton-paper text-[#241d18] p-3 sm:p-3.5 backface-hidden flex overflow-hidden ${
                  isFlipped ? "pointer-events-none" : "pointer-events-auto"
                }`}
              >
                <motion.div
                  aria-hidden="true"
                  className="absolute -inset-24 pointer-events-none z-1"
                  style={{
                    x: sheenOffsetX,
                    y: cardSheenY,
                    background:
                      "radial-gradient(circle, rgba(255,244,214,0.34) 0%, rgba(201,164,92,0.08) 42%, transparent 70%)",
                  }}
                />

                <div className="relative z-2 w-full border border-[#c9a45c]/65 px-4 sm:px-7 pt-5 sm:pt-6 pb-10 sm:pb-11 flex flex-col items-center text-center">
                  <div className="absolute inset-[5px] border border-[#c9a45c]/28 pointer-events-none" />
                  <CardCornerFlourishes />

                  <div className="w-7 h-7 text-[#967231] mb-2 opacity-90 drop-shadow-[0_1px_0_rgba(255,255,255,0.8)]">
                    <OrnamentIcon symbol={card.simbolo} className="w-full h-full" />
                  </div>

                  <p className="font-sans-luxury text-[10px] tracking-[0.24em] uppercase text-[#7a6b5d] mb-3">
                    {dateLabel}
                  </p>

                  <h2 className="font-serif-luxury italic font-medium text-[clamp(1.42rem,4.6vw,1.8rem)] text-[#241d18] letterpress-ink mb-3">
                    {card.saluto || `Per ${card.nome},`}
                  </h2>

                  <motion.div
                    style={{ opacity: bodyOpacity }}
                    className="w-full max-w-[34ch] text-left text-[clamp(0.98rem,3.3vw,1.14rem)] leading-[1.58] sm:leading-[1.62] text-[#4e4238] space-y-2.5 sm:space-y-3 mb-4 sm:mb-5"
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
                      style={{ willChange: "clip-path" }}
                      initial={{ clipPath: "inset(-18% 100% -28% 0)" }}
                      animate={
                        isReading
                          ? { clipPath: "inset(-18% 0% -28% 0)" }
                          : { clipPath: "inset(-18% 100% -28% 0)" }
                      }
                      transition={{ duration: 1.15, ease: [0.22, 1, 0.36, 1] }}
                    >
                      <span className="inline-block font-script-luxury text-[clamp(1.75rem,5.5vw,2.2rem)] text-[#241d18] letterpress-ink leading-tight px-2 py-1">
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
                      className="absolute bottom-2.5 right-3 inline-flex items-center gap-1.5 px-2 py-1 font-sans-luxury text-[10px] tracking-[0.14em] uppercase text-[#967231] opacity-85 hover:opacity-100 transition-opacity cursor-pointer"
                    >
                      <span>Gira per il P.S.</span>
                      <span aria-hidden="true">↻</span>
                    </motion.button>
                  )}
                </div>
              </div>

              {/* RETRO (P.S.) */}
              {hasPs && (
                <div
                  className={`absolute inset-0 rounded-[6px] cotton-paper text-[#241d18] p-3 sm:p-3.5 backface-hidden-back flex overflow-hidden ${
                    isFlipped ? "pointer-events-auto" : "pointer-events-none"
                  }`}
                >
                  <motion.div
                    aria-hidden="true"
                    className="absolute -inset-24 pointer-events-none z-1"
                    style={{
                      x: sheenOffsetX,
                      y: sheenOffsetY,
                      background:
                        "radial-gradient(circle, rgba(255,244,214,0.34) 0%, rgba(201,164,92,0.08) 42%, transparent 70%)",
                    }}
                  />

                  <div className="relative z-2 w-full border border-[#c9a45c]/65 px-5 sm:px-6 py-7 sm:py-8 flex flex-col items-center justify-center text-center">
                    <div className="absolute inset-[5px] border border-[#c9a45c]/28 pointer-events-none" />
                    <CardCornerFlourishes />

                    <div className="w-6 h-6 text-[#967231] mb-2 opacity-90 drop-shadow-[0_1px_0_rgba(255,255,255,0.8)]">
                      <OrnamentIcon symbol="stella" className="w-full h-full" />
                    </div>

                    <p className="font-serif-luxury italic text-[1.75rem] text-[#967231] my-2">P.S.</p>
                    <p className="max-w-[28ch] font-serif-luxury italic text-[clamp(1.08rem,3.6vw,1.28rem)] leading-[1.58] text-[#241d18] mb-6">
                      {card.ps}
                    </p>
                    <p className="font-sans-luxury text-[10px] tracking-[0.22em] uppercase text-[#7a6b5d]">
                      Per {card.nome}
                    </p>

                    <button
                      type="button"
                      onClick={handleToggleFlip}
                      className="absolute bottom-2.5 right-3 inline-flex items-center gap-1.5 px-2 py-1 font-sans-luxury text-[10px] tracking-[0.14em] uppercase text-[#967231] opacity-85 hover:opacity-100 transition-opacity cursor-pointer"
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
          style={{ opacity: actionsOpacity, pointerEvents: isReading ? "auto" : "none" }}
          className="w-full flex flex-wrap items-center justify-center gap-2 sm:gap-2.5"
        >
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 sm:py-2.5 rounded-full bg-[#0b1d17]/80 border border-[#c9a45c]/35 text-[#f4ebd8] font-sans-luxury text-[10.5px] sm:text-[11.5px] tracking-[0.1em] sm:tracking-[0.12em] uppercase hover:border-[#f0d797]/75 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Torna all'albero</span>
          </button>

          {hasPs && (
            <button
              type="button"
              onClick={handleToggleFlip}
              className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 sm:py-2.5 rounded-full bg-[#0b1d17]/80 border border-[#c9a45c]/35 text-[#f4ebd8] font-sans-luxury text-[10.5px] sm:text-[11.5px] tracking-[0.1em] sm:tracking-[0.12em] uppercase hover:border-[#f0d797]/75 transition-colors cursor-pointer"
            >
              <RotateCw className="w-3.5 h-3.5" />
              <span>{isFlipped ? "Fronte" : "Gira biglietto"}</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving}
            className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 sm:py-2.5 rounded-full bg-gradient-to-br from-[#e2c27c] to-[#bf9445] text-[#1c1510] font-sans-luxury font-medium text-[10.5px] sm:text-[11.5px] tracking-[0.1em] sm:tracking-[0.12em] uppercase shadow-[0_8px_22px_rgba(201,164,92,0.3)] hover:brightness-105 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-60"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{isSaving ? "Preparo..." : "Salva ricordo"}</span>
          </button>
        </motion.div>
      </motion.div>

      {/* ====================================================================
          LIVELLO TASCA FRONTALE A V (z-30) + SIGILLO + INTERAZIONE TATTILE
          ==================================================================== */}
      {!isReading && (
        <motion.div
          ref={envelopeRef}
          onPointerDown={handleEnvelopePointerDown}
          onPointerMove={handleEnvelopePointerMove}
          onPointerUp={handleEnvelopePointerUp}
          onPointerCancel={(e) => {
            if (e.pointerId === activePointerId.current) cancelInteraction();
          }}
          onPointerLeave={handlePointerLeave}
          style={{
            transformPerspective: 1200,
            y: envYCombined,
            scale: envScaleCombined,
            opacity: envOpacity,
            rotateX: envRotateX,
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
              }}
            />
            <svg
              aria-hidden="true"
              className="absolute inset-0 w-full h-full pointer-events-none"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
            >
              <path
                d="M 0 0 L 50 45 L 100 0"
                fill="none"
                stroke="rgba(145,112,58,0.22)"
                strokeWidth="0.6"
              />
              <path
                d="M 0 100 L 50 44 L 100 100"
                fill="none"
                stroke="rgba(145,112,58,0.28)"
                strokeWidth="0.8"
              />
              <path
                d="M 0 100.7 L 50 44.7 L 100 100.7"
                fill="none"
                stroke="rgba(255,252,245,0.75)"
                strokeWidth="0.6"
              />
            </svg>
            <div className="absolute inset-[6px] border-b border-x border-[#c9a45c]/30 rounded-b-[4px]" />
            <motion.div
              className="absolute -inset-24 opacity-60 pointer-events-none"
              style={{
                x: sheenOffsetX,
                y: sheenOffsetY,
                background:
                  "radial-gradient(circle, rgba(255,244,214,0.34) 0%, rgba(201,164,92,0.08) 42%, transparent 70%)",
              }}
            />

            <div className="absolute bottom-[9%] inset-x-0 px-6 text-center flex flex-col items-center gap-0.5 z-10">
              <span className="font-sans-luxury text-[9.5px] tracking-[0.28em] uppercase text-[#7a6b5d]">
                Per
              </span>
              <span className="font-script-luxury text-[clamp(1.78rem,5.8vw,2.3rem)] text-[#241d18] letterpress-ink leading-[1.05] whitespace-nowrap">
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
            transformPerspective: 1200,
            y: envYCombined,
            scale: envScaleCombined,
            opacity: envOpacity,
            rotateX: envRotateX,
            rotateY,
            zIndex: flapZ,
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
                <motion.div
                  aria-hidden="true"
                  className="absolute inset-0 bg-[#2a1c0d] pointer-events-none"
                  style={{ opacity: flapOuterShade }}
                />
              </div>

              {/* Faccia interna: Foglia d'oro 24k con riflesso speculare */}
              <div
                className="absolute inset-0 backface-hidden"
                style={{
                  transform: "rotateX(180deg)",
                  background: GOLD_LINING_GRADIENT,
                  clipPath: "polygon(0 0, 100% 0, 50% 100%)",
                }}
              >
                <motion.div
                  aria-hidden="true"
                  className="absolute inset-0 pointer-events-none"
                  style={{
                    opacity: flapGoldGleam,
                    background:
                      "linear-gradient(125deg, transparent 16%, rgba(255,252,235,0.82) 48%, transparent 80%)",
                  }}
                />
              </div>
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
            transformPerspective: 1200,
            y: envYCombined,
            scale: envScaleCombined,
            opacity: envOpacity,
            rotateX: envRotateX,
            rotateY,
            willChange: "transform, opacity",
          }}
          className="fixed inset-0 m-auto w-[min(90vw,380px)] h-[min(62vw,256px)] z-40 pointer-events-none"
        >
          {!hasOpened && (
            <button
              type="button"
              data-wax-seal
              aria-label="Tieni premuto o scorri verso l'alto per aprire il sigillo"
              onPointerDown={handleEnvelopePointerDown}
              onPointerMove={handleEnvelopePointerMove}
              onPointerUp={handleEnvelopePointerUp}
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
              className="absolute left-1/2 top-[44%] -translate-x-1/2 -translate-y-1/2 w-[78px] h-[78px] grid place-items-center touch-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f0d797] rounded-full pointer-events-auto cursor-pointer"
            >
              <svg className="absolute inset-0 w-full h-full -rotate-90 pointer-events-none" viewBox="0 0 100 100">
                <circle cx="50" cy="50" r="44" fill="none" stroke="rgba(240,215,151,0.22)" strokeWidth="2.2" />
                <motion.circle
                  cx="50"
                  cy="50"
                  r="44"
                  fill="none"
                  stroke="rgba(240,215,151,0.28)"
                  strokeWidth="6"
                  strokeLinecap="round"
                  strokeDasharray={RING_CIRCUMFERENCE}
                  style={{ strokeDashoffset: ringDashOffset }}
                />
                <motion.circle
                  cx="50"
                  cy="50"
                  r="44"
                  fill="none"
                  stroke="#f0d797"
                  strokeWidth="2.6"
                  strokeLinecap="round"
                  strokeDasharray={RING_CIRCUMFERENCE}
                  style={{ strokeDashoffset: ringDashOffset }}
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
                className="relative w-[62px] h-[62px] grid place-items-center shadow-[0_10px_22px_rgba(0,0,0,0.52),inset_0_2px_3px_rgba(255,255,255,0.34),inset_0_-4px_8px_rgba(0,0,0,0.55)]"
                style={{
                  background: sealColor,
                  borderRadius: "53% 47% 52% 48% / 48% 53% 47% 52%",
                }}
              >
                <span className="absolute inset-[6px] rounded-full border border-[#fff2d6]/30 shadow-[inset_0_2px_5px_rgba(0,0,0,0.52),0_1px_0_rgba(255,245,220,0.25)]" />
                <span className="absolute inset-[9px] rounded-full border border-[#ffeab8]/18" />
                <span
                  className="relative font-serif-luxury text-[1.58rem] font-semibold text-[#fff2d6]/95"
                  style={{
                    textShadow: "0 1px 2px rgba(0,0,0,0.68), 0 -0.5px 0 rgba(255,248,230,0.38)",
                  }}
                >
                  {(card.iniziale || card.nome.slice(0, 1)).toUpperCase()}
                </span>

                {/* Fessura dorata crescente sotto tensione */}
                <svg viewBox="0 0 62 62" className="absolute inset-0 w-full h-full pointer-events-none" aria-hidden="true">
                  <motion.path
                    d="M 34 3 L 28 22 L 36 39 L 26 59"
                    fill="none"
                    stroke="#fff0c4"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    style={{ opacity: crackOpacity, pathLength: crackLength }}
                  />
                </svg>
              </motion.span>
            </button>
          )}

          {/* Frattura fisica della ceralacca in due metà + frammenti + onda d'urto dorata */}
          {hasOpened && (
            <div className="absolute left-1/2 top-[44%] -translate-x-1/2 -translate-y-1/2 w-[62px] h-[62px] pointer-events-none">
              {!prefersReducedMotion && (
                <motion.div
                  initial={{ scale: 0.58, opacity: 0.9 }}
                  animate={{ scale: 2.35, opacity: 0 }}
                  transition={{ duration: 0.52, ease: [0.16, 1, 0.3, 1] }}
                  className="absolute -inset-2 rounded-full border border-[#f8e1a6]/80"
                />
              )}

              {/* Metà sinistra */}
              <motion.div
                initial={{ x: 0, y: 0, rotate: 0, scale: 1, opacity: 1 }}
                animate={{
                  x: prefersReducedMotion ? -8 : -28,
                  y: prefersReducedMotion ? 4 : 18,
                  rotate: prefersReducedMotion ? -8 : -25,
                  scale: 0.84,
                  opacity: [1, 0.95, 0],
                }}
                transition={{ duration: 0.48, times: [0, 0.52, 1], ease: [0.18, 0.9, 0.3, 1] }}
                className="absolute inset-0 grid place-items-center shadow-[0_10px_22px_rgba(0,0,0,0.52),inset_0_2px_3px_rgba(255,255,255,0.34),inset_0_-4px_8px_rgba(0,0,0,0.55)]"
                style={{
                  background: sealColor,
                  borderRadius: "53% 47% 52% 48% / 48% 53% 47% 52%",
                  clipPath: "polygon(0% 0%, 55% 0%, 45% 35%, 58% 63%, 42% 100%, 0% 100%)",
                }}
              >
                <span className="absolute inset-[6px] rounded-full border border-[#fff2d6]/30 shadow-[inset_0_2px_5px_rgba(0,0,0,0.52),0_1px_0_rgba(255,245,220,0.25)]" />
                <span
                  className="relative font-serif-luxury text-[1.58rem] font-semibold text-[#fff2d6]/95"
                  style={{
                    textShadow: "0 1px 2px rgba(0,0,0,0.68), 0 -0.5px 0 rgba(255,248,230,0.38)",
                  }}
                >
                  {(card.iniziale || card.nome.slice(0, 1)).toUpperCase()}
                </span>
              </motion.div>

              {/* Metà destra */}
              <motion.div
                initial={{ x: 0, y: 0, rotate: 0, scale: 1, opacity: 1 }}
                animate={{
                  x: prefersReducedMotion ? 8 : 30,
                  y: prefersReducedMotion ? 4 : 15,
                  rotate: prefersReducedMotion ? 8 : 27,
                  scale: 0.84,
                  opacity: [1, 0.95, 0],
                }}
                transition={{ duration: 0.48, times: [0, 0.52, 1], ease: [0.18, 0.9, 0.3, 1] }}
                className="absolute inset-0 grid place-items-center shadow-[0_10px_22px_rgba(0,0,0,0.52),inset_0_2px_3px_rgba(255,255,255,0.34),inset_0_-4px_8px_rgba(0,0,0,0.55)]"
                style={{
                  background: sealColor,
                  borderRadius: "53% 47% 52% 48% / 48% 53% 47% 52%",
                  clipPath: "polygon(55% 0%, 100% 0%, 100% 100%, 42% 100%, 58% 63%, 45% 35%)",
                }}
              >
                <span className="absolute inset-[6px] rounded-full border border-[#fff2d6]/30 shadow-[inset_0_2px_5px_rgba(0,0,0,0.52),0_1px_0_rgba(255,245,220,0.25)]" />
                <span
                  className="relative font-serif-luxury text-[1.58rem] font-semibold text-[#fff2d6]/95"
                  style={{
                    textShadow: "0 1px 2px rgba(0,0,0,0.68), 0 -0.5px 0 rgba(255,248,230,0.38)",
                  }}
                >
                  {(card.iniziale || card.nome.slice(0, 1)).toUpperCase()}
                </span>
              </motion.div>

              {/* 6 Schegge di ceralacca + 14 Scintille dorate */}
              {!prefersReducedMotion && (
                <div className="absolute left-1/2 top-1/2 pointer-events-none">
                  {Array.from({ length: 6 }).map((_, idx) => {
                    const angle = (Math.PI * 2 * idx) / 6 + 0.35;
                    const dist = 34 + (idx % 3) * 15;
                    return (
                      <motion.span
                        key={`chip-${idx}`}
                        initial={{ x: 0, y: 0, rotate: 0, scale: 1, opacity: 1 }}
                        animate={{
                          x: Math.cos(angle) * dist,
                          y: Math.sin(angle) * dist + 12,
                          rotate: idx % 2 === 0 ? 135 : -135,
                          scale: 0.25,
                          opacity: [1, 0.9, 0],
                        }}
                        transition={{ duration: 0.54, times: [0, 0.5, 1], ease: [0.22, 1, 0.36, 1] }}
                        className="absolute w-2 h-1.5"
                        style={{
                          background: sealColor,
                          borderRadius: "58% 42% 60% 40%",
                        }}
                      />
                    );
                  })}
                  {Array.from({ length: 14 }).map((_, idx) => {
                    const angle = (Math.PI * 2 * idx) / 14 + (idx % 2) * 0.14;
                    const dist = 38 + ((idx * 19) % 44);
                    const dur = 0.48 + (idx % 4) * 0.06;
                    return (
                      <motion.span
                        key={`spark-${idx}`}
                        initial={{ x: 0, y: 0, scale: 1, opacity: 1 }}
                        animate={{
                          x: Math.cos(angle) * dist,
                          y: Math.sin(angle) * dist,
                          scale: 0.12,
                          opacity: 0,
                        }}
                        transition={{ duration: dur, ease: [0.22, 1, 0.36, 1] }}
                        className={`absolute rounded-full ${
                          idx % 2 === 0 ? "w-1.5 h-1.5 bg-[#fff2c6]" : "w-1 h-1 bg-[#f0d797]"
                        }`}
                      />
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </motion.div>
      )}
    </motion.div>
  );
}
