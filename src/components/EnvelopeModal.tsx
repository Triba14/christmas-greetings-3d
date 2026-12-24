import { useCallback, useEffect, useRef, useState } from "react";
import { motion, useMotionValue, useSpring, useTransform } from "framer-motion";
import { X } from "lucide-react";
import type { BigliettoFamiglia, ColoreSigillo } from "../biglietti";
import { soundEngine } from "../lib/sound";

interface EnvelopeModalProps {
  card: BigliettoFamiglia;
  dateLabel: string;
  onClose: () => void;
  onOpened: (card: BigliettoFamiglia) => void;
}

const RING_CIRCUMFERENCE = 2 * Math.PI * 45; // r = 45 -> 282.74

const SEAL_GRADIENTS: Record<ColoreSigillo, string> = {
  bordeaux: "radial-gradient(circle at 32% 28%, #a12936 0%, #7d1924 55%, #510d14 100%)",
  oro: "radial-gradient(circle at 32% 28%, #e4c174 0%, #be9442 58%, #83601f 100%)",
  bosco: "radial-gradient(circle at 32% 28%, #2e6b50 0%, #1d4a36 58%, #0f2c1f 100%)",
};

export function EnvelopeModal({ card, dateLabel, onClose, onOpened }: EnvelopeModalProps) {
  const [progress, setProgress] = useState(0);
  const [isPressing, setIsPressing] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isOpening, setIsOpening] = useState(false);

  const envelopeRef = useRef<HTMLDivElement>(null);
  const activePointerId = useRef<number | null>(null);
  const startY = useRef(0);
  const holdStart = useRef(0);
  const rafId = useRef<number | null>(null);
  const isSwiping = useRef(false);
  const openedTriggered = useRef(false);

  // Tilt 3D morbido con Framer Motion
  const tiltXRaw = useMotionValue(0);
  const tiltYRaw = useMotionValue(0);
  const rotateX = useSpring(tiltXRaw, { stiffness: 150, damping: 20 });
  const rotateY = useSpring(tiltYRaw, { stiffness: 150, damping: 20 });
  const sheenX = useTransform(tiltYRaw, [-8, 8], ["20%", "80%"]);
  const sheenY = useTransform(tiltXRaw, [-8, 8], ["80%", "20%"]);

  const triggerOpen = useCallback(() => {
    if (openedTriggered.current) return;
    openedTriggered.current = true;
    setIsOpening(true);
    setIsPressing(false);
    setIsDragging(false);
    setProgress(1);

    if (rafId.current) {
      cancelAnimationFrame(rafId.current);
      rafId.current = null;
    }

    if (navigator.vibrate) {
      navigator.vibrate([18, 24, 14]);
    }

    soundEngine.playWarmCelestaChord();
    soundEngine.playPaperRustle(0.32, 0.09);

    window.setTimeout(() => {
      onOpened(card);
    }, 860);
  }, [card, onOpened]);

  useEffect(() => {
    return () => {
      if (rafId.current) cancelAnimationFrame(rafId.current);
    };
  }, []);

  const cancelInteraction = () => {
    if (rafId.current) {
      cancelAnimationFrame(rafId.current);
      rafId.current = null;
    }
    activePointerId.current = null;
    isSwiping.current = false;
    if (!openedTriggered.current) {
      setIsPressing(false);
      setIsDragging(false);
      setProgress(0);
    }
  };

  const stepHold = (ts: number) => {
    if (activePointerId.current === null || isSwiping.current || openedTriggered.current) return;
    const elapsed = ts - holdStart.current;
    const nextProgress = Math.min(1, elapsed / 600);
    setProgress(nextProgress);

    if (nextProgress >= 1) {
      activePointerId.current = null;
      triggerOpen();
      return;
    }
    rafId.current = requestAnimationFrame(stepHold);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (openedTriggered.current || activePointerId.current !== null) return;
    soundEngine.ensureContext();
    activePointerId.current = e.pointerId;
    startY.current = e.clientY;
    holdStart.current = performance.now();
    isSwiping.current = false;

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignora
    }

    const target = e.target as HTMLElement;
    if (target.closest("[data-wax-seal]")) {
      setIsPressing(true);
      soundEngine.playSealProgressTick(0.2);
      rafId.current = requestAnimationFrame(stepHold);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    // Tilt 3D gentile su tutta la busta
    if (envelopeRef.current && !isOpening) {
      const rect = envelopeRef.current.getBoundingClientRect();
      const nx = (e.clientX - rect.left) / rect.width - 0.5;
      const ny = (e.clientY - rect.top) / rect.height - 0.5;
      tiltYRaw.set(nx * 12);
      tiltXRaw.set(-ny * 10);
    }

    if (e.pointerId !== activePointerId.current || openedTriggered.current) return;
    const dy = startY.current - e.clientY;
    if (dy > 14) {
      isSwiping.current = true;
      setIsPressing(false);
      setIsDragging(true);
      const swipeProgress = Math.min(1, dy / 74);
      setProgress(swipeProgress);
      if (dy >= 74) {
        activePointerId.current = null;
        if (rafId.current) cancelAnimationFrame(rafId.current);
        triggerOpen();
      }
    }
  };

  const handlePointerLeave = () => {
    tiltXRaw.set(0);
    tiltYRaw.set(0);
  };

  const flapAngle = isOpening ? 178 : isDragging ? progress * 118 : 0;
  const sealColor = SEAL_GRADIENTS[card.sigillo] || SEAL_GRADIENTS.bordeaux;

  return (
    <motion.div
      className="fixed inset-0 z-40 flex items-center justify-center px-4 py-6 bg-[radial-gradient(circle_at_center,rgba(4,12,9,0.26)_0%,rgba(3,9,7,0.74)_100%)]"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.35 }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !isOpening) onClose();
      }}
    >
      {/* Bottone chiusura */}
      <button
        type="button"
        onClick={onClose}
        aria-label="Torna all'albero"
        className="fixed top-[max(16px,env(safe-area-inset-top))] left-[max(16px,env(safe-area-inset-left))] z-50 w-10 h-10 rounded-full grid place-items-center bg-[#091914]/75 border border-[#c9a45c]/30 text-[#f0d797]/85 hover:border-[#f0d797]/70 hover:text-[#f0d797] transition-colors cursor-pointer"
      >
        <X className="w-4 h-4" />
      </button>

      <motion.div
        className="w-full max-w-[390px] flex flex-col items-center gap-6"
        initial={{ y: 24, scale: 0.94, opacity: 0 }}
        animate={{ y: 0, scale: 1, opacity: 1 }}
        exit={{ y: -16, scale: 0.96, opacity: 0 }}
        transition={{ type: "spring", stiffness: 220, damping: 24 }}
      >
        <p className="font-sans-luxury text-[11px] tracking-[0.26em] uppercase text-[#f0d797]/85">
          {dateLabel}
        </p>

        {/* Busta 3D */}
        <motion.div
          ref={envelopeRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={(e) => {
            if (e.pointerId === activePointerId.current) cancelInteraction();
          }}
          onPointerCancel={(e) => {
            if (e.pointerId === activePointerId.current) cancelInteraction();
          }}
          onPointerLeave={handlePointerLeave}
          style={{ rotateX, rotateY }}
          className="relative w-[min(88vw,356px)] h-[min(60vw,242px)] perspective-1100 preserve-3d touch-none select-none cursor-grab active:cursor-grabbing"
        >
          {/* Cartoncino interno che scivola fuori */}
          <motion.div
            animate={{ y: isOpening ? "-76%" : "0%" }}
            transition={{ type: "spring", stiffness: 120, damping: 18, delay: isOpening ? 0.16 : 0 }}
            className="absolute inset-x-[5%] top-[10%] h-[82%] rounded-[4px] cotton-paper border border-[#c9a45c]/55 z-2 flex items-center justify-center pointer-events-none"
          >
            <div className="absolute inset-2.5 border border-[#c9a45c]/35" />
            <span className="font-script-luxury text-[1.75rem] text-[#967231]/80">Per te</span>
          </motion.div>

          {/* Retro busta */}
          <div
            className="absolute inset-0 rounded-[5px] z-1 shadow-[0_26px_56px_rgba(0,0,0,0.62)]"
            style={{ background: "linear-gradient(160deg, #eadec8 0%, #dbc9ad 100%)" }}
          />

          {/* Fronte busta con tasche */}
          <div className="absolute inset-0 rounded-[5px] overflow-hidden z-3 border border-[#c9a45c]/50 pointer-events-none">
            <div
              className="absolute inset-0"
              style={{
                backgroundColor: "#f3ead9",
                clipPath: "polygon(0 0, 52% 52%, 0 100%)",
              }}
            />
            <div
              className="absolute inset-0"
              style={{
                backgroundColor: "#efe4d0",
                clipPath: "polygon(100% 0, 48% 52%, 100% 100%)",
              }}
            />
            <div
              className="absolute inset-0"
              style={{
                background: "linear-gradient(180deg, #fbf6ed 0%, #efe3ce 100%)",
                clipPath: "polygon(0 100%, 50% 45%, 100% 100%)",
                filter: "drop-shadow(0 -2px 5px rgba(0,0,0,0.08))",
              }}
            />

            {/* Sheen sottile sulla busta */}
            <motion.div
              className="absolute inset-0 opacity-40"
              style={{
                background: useTransform(
                  [sheenX, sheenY],
                  ([x, y]) =>
                    `radial-gradient(circle 180px at ${x} ${y}, rgba(240,215,151,0.28), transparent 70%)`
                ),
              }}
            />

            <div className="absolute bottom-[14%] inset-x-0 text-center flex flex-col items-center gap-0.5 z-4">
              <span className="font-sans-luxury text-[9.5px] tracking-[0.25em] uppercase text-[#7a6b5d]">
                Per
              </span>
              <span className="font-script-luxury text-[clamp(1.95rem,6.5vw,2.35rem)] text-[#241d18] leading-tight">
                {card.nome}
              </span>
            </div>
          </div>

          {/* Lembo superiore 3D */}
          <motion.div
            animate={{ rotateX: flapAngle }}
            transition={
              isDragging
                ? { duration: 0 }
                : { type: "spring", stiffness: 135, damping: 18 }
            }
            style={{
              transformOrigin: "top center",
              zIndex: isOpening ? 1 : 4,
              filter: "drop-shadow(0 5px 10px rgba(0,0,0,0.16))",
            }}
            className="absolute top-0 inset-x-0 h-[58%] pointer-events-none"
          >
            <div
              className="w-full h-full border-t border-[#c9a45c]/55"
              style={{
                background: "linear-gradient(180deg, #fbf6ed 0%, #ede0ca 100%)",
                clipPath: "polygon(0 0, 100% 0, 50% 100%)",
              }}
            />
          </motion.div>

          {/* Sigillo in ceralacca 3D interattivo */}
          <motion.button
            type="button"
            data-wax-seal
            aria-label="Tieni premuto o scorri verso l'alto per aprire il sigillo"
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                soundEngine.ensureContext();
                triggerOpen();
              }
            }}
            animate={
              isOpening
                ? { scale: 1.35, opacity: 0 }
                : isPressing
                  ? {
                      scale: 0.96,
                      rotate: [0, -1.5, 1.5, -1, 0],
                      transition: { repeat: Infinity, duration: 0.2 },
                    }
                  : { scale: 1, opacity: 1 }
            }
            transition={{ duration: 0.32 }}
            className="absolute left-1/2 top-[52%] -translate-x-1/2 -translate-y-1/2 w-[84px] h-[84px] z-6 grid place-items-center touch-none cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f0d797] rounded-full"
          >
            <svg className="absolute inset-0 w-full h-full -rotate-90 pointer-events-none" viewBox="0 0 100 100">
              <circle cx="50" cy="50" r="45" fill="none" stroke="rgba(240,215,151,0.2)" strokeWidth="2.2" />
              <circle
                cx="50"
                cy="50"
                r="45"
                fill="none"
                stroke="#f0d797"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeDasharray={RING_CIRCUMFERENCE}
                strokeDashoffset={RING_CIRCUMFERENCE * (1 - progress)}
                style={{ filter: "drop-shadow(0 0 6px rgba(240,215,151,0.85))" }}
              />
            </svg>

            <span
              className="relative w-[64px] h-[64px] grid place-items-center shadow-[0_8px_18px_rgba(0,0,0,0.4),inset_0_2px_4px_rgba(255,255,255,0.24),inset_0_-4px_8px_rgba(0,0,0,0.45)]"
              style={{
                background: sealColor,
                borderRadius: "52% 48% 51% 49% / 49% 52% 48% 51%",
              }}
            >
              <span className="absolute inset-[6px] rounded-full border border-[#fff0d2]/25 shadow-inner" />
              <span className="relative font-serif-luxury text-[1.65rem] font-semibold text-[#fff2d6]/90 drop-shadow">
                {(card.iniziale || card.nome.slice(0, 1)).toUpperCase()}
              </span>
            </span>
          </motion.button>

          {/* Scintille dorate allo schiudersi */}
          {isOpening && (
            <div className="absolute left-1/2 top-[52%] z-7 pointer-events-none">
              {Array.from({ length: 16 }).map((_, idx) => {
                const angle = (Math.PI * 2 * idx) / 16;
                const dist = 46 + (idx % 3) * 20;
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
                    transition={{ duration: 0.72, ease: [0.22, 1, 0.36, 1] }}
                    className="absolute w-1.5 h-1.5 rounded-full bg-[#f0d797] shadow-[0_0_8px_rgba(240,215,151,0.95)]"
                  />
                );
              })}
            </div>
          )}
        </motion.div>

        <p className="font-sans-luxury text-[12px] tracking-[0.1em] text-[#f4ebd8]/75 text-center">
          Tieni premuto sul sigillo o scorri verso l'alto
        </p>
      </motion.div>
    </motion.div>
  );
}
