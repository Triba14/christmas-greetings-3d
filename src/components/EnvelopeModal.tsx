import { useCallback, useEffect, useRef, useState } from "react";
import { motion, useMotionValue, useSpring, useTransform } from "framer-motion";
import { X } from "lucide-react";
import type { BigliettoFamiglia, ColoreSigillo } from "../biglietti";
import { soundEngine } from "../lib/sound";
import { OrnamentIcon } from "./OrnamentIcon";

interface EnvelopeModalProps {
  card: BigliettoFamiglia;
  dateLabel: string;
  onClose: () => void;
  onOpened: (card: BigliettoFamiglia) => void;
}

type EnvelopeStage = "sealed" | "extracting" | "presenting";

const RING_CIRCUMFERENCE = 2 * Math.PI * 44; // r = 44 -> 276.46

const SEAL_GRADIENTS: Record<ColoreSigillo, string> = {
  bordeaux: "radial-gradient(circle at 32% 28%, #a12936 0%, #7d1924 55%, #510d14 100%)",
  oro: "radial-gradient(circle at 32% 28%, #e4c174 0%, #be9442 58%, #83601f 100%)",
  bosco: "radial-gradient(circle at 32% 28%, #2e6b50 0%, #1d4a36 58%, #0f2c1f 100%)",
};

const GOLD_LINING_GRADIENT =
  "linear-gradient(135deg, #ebd08d 0%, #c79c49 48%, #f3dca2 100%)";

export function EnvelopeModal({ card, dateLabel, onClose, onOpened }: EnvelopeModalProps) {
  const [stage, setStage] = useState<EnvelopeStage>("sealed");
  const [progress, setProgress] = useState(0);
  const [isPressing, setIsPressing] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [flapPastMid, setFlapPastMid] = useState(false);

  const envelopeRef = useRef<HTMLDivElement>(null);
  const activePointerId = useRef<number | null>(null);
  const startY = useRef(0);
  const holdStart = useRef(0);
  const rafId = useRef<number | null>(null);
  const timersRef = useRef<number[]>([]);
  const isSwiping = useRef(false);
  const openedTriggered = useRef(false);
  const lastTickBucket = useRef(-1);

  // Tilt 3D morbido su wrapper esterno (senza preserve-3d sui livelli della tasca)
  const tiltXRaw = useMotionValue(0);
  const tiltYRaw = useMotionValue(0);
  const rotateX = useSpring(tiltXRaw, { stiffness: 150, damping: 20 });
  const rotateY = useSpring(tiltYRaw, { stiffness: 150, damping: 20 });
  const sheenX = useTransform(tiltYRaw, [-8, 8], ["20%", "80%"]);
  const sheenY = useTransform(tiltXRaw, [-8, 8], ["80%", "20%"]);

  const triggerOpen = useCallback(() => {
    if (openedTriggered.current) return;
    openedTriggered.current = true;

    if (rafId.current) {
      cancelAnimationFrame(rafId.current);
      rafId.current = null;
    }

    // Atto 1 (0.00s): Rottura del sigillo + azzeramento tilt
    tiltXRaw.set(0);
    tiltYRaw.set(0);
    setIsPressing(false);
    setIsDragging(false);
    setProgress(1);

    if (navigator.vibrate) {
      navigator.vibrate([18, 24, 14]);
    }

    soundEngine.playWarmCelestaChord();
    soundEngine.playPaperRustle(0.24, 0.07);

    // Atto 2 (0.06s): Apertura lembo foderato d'oro -> poi z-index dietro il foglio
    const tFlapZ = window.setTimeout(() => setFlapPastMid(true), 240);
    const tExtract = window.setTimeout(() => setStage("extracting"), 60);

    // Atto 3 (0.32s): Secondo fruscio morbido di estrazione dalla tasca a V
    const tRustle2 = window.setTimeout(() => {
      soundEngine.playPaperRustle(0.35, 0.075);
    }, 320);

    // Atto 4 (0.98s): Crossover di piano Z — la busta scende via, il foglio si espande a centro scena
    const tPresent = window.setTimeout(() => {
      setStage("presenting");
    }, 980);

    // Passaggio di testimone impercettibile a GreetingCardModal (1.52s)
    const tDone = window.setTimeout(() => {
      onOpened(card);
    }, 1520);

    timersRef.current.push(tFlapZ, tExtract, tRustle2, tPresent, tDone);
  }, [card, onOpened, tiltXRaw, tiltYRaw]);

  useEffect(() => {
    return () => {
      if (rafId.current) cancelAnimationFrame(rafId.current);
      timersRef.current.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  const cancelInteraction = () => {
    if (rafId.current) {
      cancelAnimationFrame(rafId.current);
      rafId.current = null;
    }
    activePointerId.current = null;
    isSwiping.current = false;
    lastTickBucket.current = -1;
    if (!openedTriggered.current) {
      setIsPressing(false);
      setIsDragging(false);
      setProgress(0);
    }
  };

  const stepHold = (ts: number) => {
    if (activePointerId.current === null || isSwiping.current || openedTriggered.current) return;
    const elapsed = ts - holdStart.current;
    const nextProgress = Math.min(1, elapsed / 540);
    setProgress(nextProgress);

    const bucket = Math.floor(nextProgress * 4); // 25%, 50%, 75%
    if (bucket > lastTickBucket.current && bucket >= 1 && bucket <= 3) {
      lastTickBucket.current = bucket;
      soundEngine.playSealProgressTick(nextProgress);
    }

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
    lastTickBucket.current = -1;

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignora
    }

    const target = e.target as HTMLElement;
    if (target.closest("[data-wax-seal]")) {
      setIsPressing(true);
      rafId.current = requestAnimationFrame(stepHold);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (envelopeRef.current && stage === "sealed" && !openedTriggered.current) {
      const rect = envelopeRef.current.getBoundingClientRect();
      const nx = (e.clientX - rect.left) / rect.width - 0.5;
      const ny = (e.clientY - rect.top) / rect.height - 0.5;
      tiltYRaw.set(nx * 10);
      tiltXRaw.set(-ny * 8);
    }

    if (e.pointerId !== activePointerId.current || openedTriggered.current) return;
    const dy = startY.current - e.clientY;
    if (dy > 12) {
      isSwiping.current = true;
      setIsPressing(false);
      setIsDragging(true);
      const swipeProgress = Math.min(1, dy / 68);
      setProgress(swipeProgress);
      if (dy >= 68) {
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

  const isSealed = stage === "sealed";
  const isExtracting = stage === "extracting";
  const isPresenting = stage === "presenting";

  const flapAngle = !isSealed ? 180 : isDragging ? progress * 36 : 0;
  const sealColor = SEAL_GRADIENTS[card.sigillo] || SEAL_GRADIENTS.bordeaux;

  return (
    <motion.div
      className="fixed inset-0 z-40 flex items-center justify-center px-4 py-6 bg-[radial-gradient(circle_at_center,rgba(4,12,9,0.26)_0%,rgba(3,9,7,0.74)_100%)]"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.16 } }}
      transition={{ duration: 0.35 }}
      onClick={(e) => {
        if (e.target === e.currentTarget && isSealed && !openedTriggered.current) onClose();
      }}
    >
      {/* Bottone chiusura */}
      {isSealed && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Torna all'albero"
          className="fixed top-[max(16px,env(safe-area-inset-top))] left-[max(16px,env(safe-area-inset-left))] z-50 w-10 h-10 rounded-full grid place-items-center bg-[#091914]/75 border border-[#c9a45c]/30 text-[#f0d797]/85 hover:border-[#f0d797]/70 hover:text-[#f0d797] transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      )}

      {/* ATTO 4: Foglio Hero che si espande esattamente alle coordinate finali di GreetingCardModal */}
      {isPresenting && (
        <motion.div
          initial={{
            width: "min(82vw, 344px)",
            height: "min(56vw, 232px)",
            y: -74,
            scale: 0.98,
            opacity: 0.96,
          }}
          animate={{
            width: "min(calc(100vw - 32px), 440px)",
            height: "min(68dvh, 560px)",
            y: -28,
            scale: 1,
            opacity: 1,
          }}
          transition={{ duration: 0.52, ease: [0.22, 1, 0.36, 1] }}
          className="relative z-40 rounded-[6px] cotton-paper text-[#241d18] p-3.5 flex overflow-hidden shadow-[0_30px_72px_rgba(0,0,0,0.65)]"
        >
          <div className="relative z-2 w-full border border-[#c9a45c]/65 px-5 sm:px-7 pt-6 pb-11 flex flex-col items-center text-center">
            <div className="absolute inset-[5px] border border-[#c9a45c]/28 pointer-events-none" />
            <div className="w-7 h-7 text-[#967231] mb-2.5 opacity-90">
              <OrnamentIcon symbol={card.simbolo} className="w-full h-full" />
            </div>
            <p className="font-sans-luxury text-[10px] tracking-[0.24em] uppercase text-[#7a6b5d] mb-3.5">
              {dateLabel}
            </p>
            <h2 className="font-serif-luxury italic font-medium text-[clamp(1.45rem,4.6vw,1.8rem)] text-[#241d18]">
              {card.saluto || `Per ${card.nome},`}
            </h2>
          </div>
        </motion.div>
      )}

      {/* Busta Couture + Foglio in estrazione (Atti 1-3, poi scende via in Atto 4) */}
      <motion.div
        className={`w-full max-w-[400px] flex flex-col items-center gap-5 ${
          isPresenting ? "fixed inset-0 m-auto justify-center pointer-events-none" : ""
        }`}
        initial={{ y: 22, scale: 0.94, opacity: 0 }}
        animate={{ y: 0, scale: 1, opacity: 1 }}
        transition={{ type: "spring", stiffness: 220, damping: 24 }}
      >
        {/* Data superiore */}
        <motion.p
          animate={{ opacity: isSealed && !openedTriggered.current ? 1 : 0, y: isSealed ? 0 : -8 }}
          transition={{ duration: 0.25 }}
          className="font-sans-luxury text-[11px] tracking-[0.26em] uppercase text-[#f0d797]/85"
        >
          {dateLabel}
        </motion.p>

        {/* Tilt wrapper 3D */}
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
          animate={
            isPresenting
              ? { y: 260, scale: 0.89, opacity: 0 }
              : isExtracting
                ? { y: 88, scale: 0.97, opacity: 1 }
                : { y: 0, scale: 1, opacity: 1 }
          }
          transition={{
            duration: isPresenting ? 0.45 : 0.64,
            ease: [0.22, 1, 0.36, 1],
            delay: isExtracting ? 0.22 : 0,
          }}
          className="relative w-[min(90vw,380px)] h-[min(62vw,258px)] touch-none select-none cursor-grab active:cursor-grabbing"
        >
          {/* LIVELLO z-10: Retro busta con fodera interna in foglia d'oro 24k nella metà superiore */}
          <div
            className="absolute inset-0 rounded-[6px] z-10 overflow-hidden shadow-[0_28px_60px_rgba(0,0,0,0.62)] border border-[#c9a45c]/45"
            style={{ background: "linear-gradient(160deg, #eadec8 0%, #dbc9ad 100%)" }}
          >
            {/* Fodera oro 24k visibile quando il lembo si apre */}
            <div
              className="absolute inset-x-0 top-0 h-[55%]"
              style={{ background: GOLD_LINING_GRADIENT }}
            />
            <div
              className="absolute inset-x-0 top-0 h-[55%]"
              style={{
                background:
                  "radial-gradient(ellipse at 50% 0%, rgba(255,250,232,0.35), rgba(85,58,15,0.22) 85%)",
              }}
            />
            {/* Ombra morbida nella tasca */}
            <div
              className="absolute inset-x-0 top-[44%] h-10 pointer-events-none"
              style={{ background: "linear-gradient(180deg, rgba(40,26,10,0.22), transparent)" }}
            />
          </div>

          {/* LIVELLO z-20: Vero Foglio in Carta Cotone che esce dalla tasca a V */}
          {!isPresenting && (
            <motion.div
              initial={{ y: 12, scale: 0.95 }}
              animate={
                isExtracting
                  ? { y: -162, scale: 1 }
                  : { y: 12, scale: 0.95 }
              }
              transition={{
                duration: 0.66,
                ease: [0.22, 1, 0.36, 1],
                delay: isExtracting ? 0.24 : 0,
              }}
              className="absolute inset-x-[4.5%] top-[8%] h-[88%] rounded-[5px] cotton-paper border border-[#c9a45c]/60 z-20 p-3 flex pointer-events-none shadow-[0_12px_32px_rgba(0,0,0,0.32)]"
            >
              <div className="relative w-full h-full border border-[#c9a45c]/60 px-4 pt-4 pb-3 flex flex-col items-center text-center overflow-hidden">
                <div className="absolute inset-[4px] border border-[#c9a45c]/25 pointer-events-none" />
                <div className="w-6 h-6 text-[#967231] mb-1.5 opacity-90">
                  <OrnamentIcon symbol={card.simbolo} className="w-full h-full" />
                </div>
                <p className="font-sans-luxury text-[9px] tracking-[0.22em] uppercase text-[#7a6b5d] mb-2">
                  {dateLabel}
                </p>
                <p className="font-serif-luxury italic font-medium text-[1.28rem] text-[#241d18]">
                  {card.saluto || `Per ${card.nome},`}
                </p>
              </div>
            </motion.div>
          )}

          {/* LIVELLO z-30: Tasca Frontale a V (lascia scoperta la parte alta da cui esce il foglio) */}
          <div
            className="absolute inset-0 rounded-[6px] overflow-hidden z-30 pointer-events-none border-b border-x border-[#c9a45c]/50"
            style={{ clipPath: "polygon(0 0, 50% 45%, 100% 0, 100% 100%, 0 100%)" }}
          >
            {/* Piega sinistra */}
            <div
              className="absolute inset-0"
              style={{
                backgroundColor: "#f3ead9",
                clipPath: "polygon(0 0, 50% 45%, 0 100%)",
              }}
            />
            {/* Piega destra */}
            <div
              className="absolute inset-0"
              style={{
                backgroundColor: "#efe4d0",
                clipPath: "polygon(100% 0, 50% 45%, 100% 100%)",
              }}
            />
            {/* Tasca inferiore trapezoidale con nome destinatario ben distanziato */}
            <div
              className="absolute inset-0"
              style={{
                background: "linear-gradient(180deg, #fcf8f0 0%, #efe2cc 100%)",
                clipPath: "polygon(0 100%, 50% 44%, 100% 100%)",
                filter: "drop-shadow(0 -2px 6px rgba(0,0,0,0.09))",
              }}
            />

            {/* Sottile filetto oro sui bordi interni della busta */}
            <div className="absolute inset-[6px] border-b border-x border-[#c9a45c]/30 rounded-b-[4px]" />

            {/* Sheen sottile */}
            <motion.div
              className="absolute inset-0 opacity-40"
              style={{
                background: useTransform(
                  [sheenX, sheenY],
                  ([x, y]) =>
                    `radial-gradient(circle 190px at ${x} ${y}, rgba(240,215,151,0.28), transparent 70%)`
                ),
              }}
            />

            {/* Nome destinatario centrato in basso, completamente libero dal sigillo */}
            <div className="absolute bottom-[10%] inset-x-0 text-center flex flex-col items-center gap-0.5 z-10">
              <span className="font-sans-luxury text-[9.5px] tracking-[0.28em] uppercase text-[#7a6b5d]">
                Per
              </span>
              <span className="font-script-luxury text-[clamp(2rem,6.5vw,2.45rem)] text-[#241d18] leading-[1.05]">
                {card.nome}
              </span>
            </div>
          </div>

          {/* LIVELLO z-35 -> z-14: Lembo Superiore 3D a Doppia Faccia (Carta Cotone / Foglia d'Oro) */}
          <div
            className="absolute top-0 inset-x-0 h-[45%] pointer-events-none"
            style={{
              perspective: "1100px",
              zIndex: flapPastMid ? 14 : 35,
            }}
          >
            <motion.div
              animate={{ rotateX: flapAngle }}
              transition={
                isDragging
                  ? { duration: 0 }
                  : { duration: 0.52, ease: [0.22, 1, 0.36, 1] }
              }
              style={{
                transformOrigin: "top center",
                transformStyle: "preserve-3d",
                filter: "drop-shadow(0 5px 10px rgba(0,0,0,0.16))",
              }}
              className="relative w-full h-full"
            >
              {/* Faccia esterna del lembo */}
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

              {/* Faccia interna del lembo: Foglia d'oro 24k */}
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

          {/* LIVELLO z-40: Sigillo in ceralacca 3D centrato esattamente sulla punta del lembo (top: 44%) */}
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
              !isSealed || openedTriggered.current
                ? { scale: 1.32, opacity: 0 }
                : isPressing
                  ? {
                      scale: 0.95,
                      rotate: [0, -1.5, 1.5, -1, 0],
                      transition: { repeat: Infinity, duration: 0.2 },
                    }
                  : { scale: 1, opacity: 1 }
            }
            transition={{ duration: 0.28 }}
            className="absolute left-1/2 top-[44%] -translate-x-1/2 -translate-y-1/2 w-[78px] h-[78px] z-40 grid place-items-center touch-none cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f0d797] rounded-full"
          >
            <svg className="absolute inset-0 w-full h-full -rotate-90 pointer-events-none" viewBox="0 0 100 100">
              <circle cx="50" cy="50" r="44" fill="none" stroke="rgba(240,215,151,0.22)" strokeWidth="2.2" />
              <circle
                cx="50"
                cy="50"
                r="44"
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
            </span>
          </motion.button>

          {/* 22 Scintille dorate allo schiudersi */}
          {openedTriggered.current && !isPresenting && (
            <div className="absolute left-1/2 top-[44%] z-40 pointer-events-none">
              {Array.from({ length: 22 }).map((_, idx) => {
                const angle = (Math.PI * 2 * idx) / 22;
                const dist = 42 + (idx % 4) * 18;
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
                    transition={{ duration: 0.68, ease: [0.22, 1, 0.36, 1] }}
                    className="absolute w-1.5 h-1.5 rounded-full bg-[#f0d797] shadow-[0_0_8px_rgba(240,215,151,0.95)]"
                  />
                );
              })}
            </div>
          )}
        </motion.div>

        {/* Suggerimento inferiore */}
        <motion.p
          animate={{ opacity: isSealed && !openedTriggered.current ? 1 : 0, y: isSealed ? 0 : 8 }}
          transition={{ duration: 0.25 }}
          className="font-sans-luxury text-[12px] tracking-[0.1em] text-[#f4ebd8]/75 text-center"
        >
          Tieni premuto sul sigillo o scorri verso l'alto
        </motion.p>
      </motion.div>
    </motion.div>
  );
}
