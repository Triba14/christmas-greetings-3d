import { useEffect, useMemo, useRef, useState } from "react";
import { motion, useMotionValue, useSpring, useTransform } from "framer-motion";
import { ArrowLeft, Download, RotateCw } from "lucide-react";
import type { BigliettoFamiglia } from "../biglietti";
import { soundEngine } from "../lib/sound";
import { exportCardPng } from "../lib/exportCardPng";
import { OrnamentIcon } from "./OrnamentIcon";

interface GreetingCardModalProps {
  card: BigliettoFamiglia;
  dateLabel: string;
  signature: string;
  onClose: () => void;
  onNotify: (message: string) => void;
}

export function GreetingCardModal({
  card,
  dateLabel,
  signature,
  onClose,
  onNotify,
}: GreetingCardModalProps) {
  const [isFlipped, setIsFlipped] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);

  // Tilt 3D + riflesso gold-foil
  const tiltXRaw = useMotionValue(0);
  const tiltYRaw = useMotionValue(0);
  const tiltX = useSpring(tiltXRaw, { stiffness: 140, damping: 22 });
  const tiltY = useSpring(tiltYRaw, { stiffness: 140, damping: 22 });

  const sheenX = useTransform(tiltY, [-6, 6], ["18%", "82%"]);
  const sheenY = useTransform(tiltX, [-6, 6], ["82%", "18%"]);
  const sheenGradient = useTransform(
    [sheenX, sheenY],
    ([x, y]) =>
      `radial-gradient(circle 280px at ${x} ${y}, rgba(240,215,151,0.26) 0%, rgba(201,164,92,0.07) 42%, transparent 74%)`
  );

  const paragraphs = useMemo(
    () =>
      String(card.messaggio || "")
        .split(/\n\s*\n/)
        .map((p) => p.trim())
        .filter(Boolean),
    [card.messaggio]
  );

  const hasPs = Boolean(card.ps && card.ps.trim());

  useEffect(() => {
    if (!window.DeviceOrientationEvent) return;
    const onOrientation = (e: DeviceOrientationEvent) => {
      if (e.gamma === null || e.beta === null) return;
      const nx = Math.max(-5, Math.min(5, e.gamma * 0.16));
      const ny = Math.max(-5, Math.min(5, (e.beta - 45) * 0.12));
      tiltYRaw.set(nx);
      tiltXRaw.set(-ny);
    };
    window.addEventListener("deviceorientation", onOrientation, { passive: true });
    return () => window.removeEventListener("deviceorientation", onOrientation);
  }, [tiltXRaw, tiltYRaw]);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    tiltYRaw.set(nx * 10);
    tiltXRaw.set(-ny * 8);
  };

  const handlePointerLeave = () => {
    tiltXRaw.set(0);
    tiltYRaw.set(0);
  };

  const handleToggleFlip = () => {
    if (!hasPs) return;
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

  return (
    <motion.div
      className="fixed inset-0 z-40 flex items-center justify-center px-4 py-5 bg-[radial-gradient(circle_at_center,rgba(4,12,9,0.26)_0%,rgba(3,9,7,0.74)_100%)] overflow-y-auto"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.38 }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        className="w-full max-w-[440px] flex flex-col items-center gap-4 my-auto"
        initial={{ y: 28, scale: 0.94, opacity: 0 }}
        animate={{ y: 0, scale: 1, opacity: 1 }}
        exit={{ y: 18, scale: 0.95, opacity: 0 }}
        transition={{ type: "spring", stiffness: 200, damping: 24 }}
      >
        <div
          ref={cardRef}
          onPointerMove={handlePointerMove}
          onPointerLeave={handlePointerLeave}
          className="w-full perspective-1400"
        >
          <motion.div
            style={{ rotateX: tiltX, rotateY: tiltY }}
            className="w-full preserve-3d"
          >
            <motion.article
              aria-label={`Biglietto di auguri per ${card.nome}`}
              animate={{ rotateY: isFlipped ? 180 : 0 }}
              transition={{ type: "spring", stiffness: 120, damping: 18 }}
              className="relative w-full preserve-3d"
            >
              {/* FRONTE */}
              <div className="relative w-full min-h-[min(68dvh,560px)] rounded-[6px] cotton-paper text-[#241d18] p-3.5 backface-hidden flex overflow-hidden">
                <motion.div
                  aria-hidden="true"
                  className="absolute inset-0 pointer-events-none z-1 mix-blend-multiply"
                  style={{ background: sheenGradient }}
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

                  <div className="w-full max-w-[34ch] text-left text-[clamp(1.02rem,3.3vw,1.14rem)] leading-[1.62] text-[#4e4238] space-y-3 mb-5">
                    {paragraphs.map((p, idx) => (
                      <motion.p
                        key={idx}
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.55, delay: 0.18 + idx * 0.14 }}
                        className={idx === 0 ? "drop-cap-letter" : ""}
                      >
                        {p}
                      </motion.p>
                    ))}
                  </div>

                  {/* Firma calligrafica animata */}
                  <div className="mt-auto w-full flex flex-col items-center pt-1">
                    <motion.div
                      initial={{ clipPath: "inset(0 100% 0 0)" }}
                      animate={{ clipPath: "inset(0 0% 0 0)" }}
                      transition={{ duration: 1.25, delay: 0.45, ease: [0.22, 1, 0.36, 1] }}
                    >
                      <span className="inline-block font-script-luxury text-[clamp(1.8rem,5.5vw,2.2rem)] text-[#241d18] leading-tight px-2">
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
                        animate={{ pathLength: 1 }}
                        transition={{ duration: 0.95, delay: 1.0, ease: [0.22, 1, 0.36, 1] }}
                      />
                    </svg>
                  </div>

                  {hasPs && (
                    <button
                      type="button"
                      onClick={handleToggleFlip}
                      className="absolute bottom-3 right-3.5 inline-flex items-center gap-1.5 px-2 py-1 font-sans-luxury text-[10px] tracking-[0.14em] uppercase text-[#967231] opacity-85 hover:opacity-100 transition-opacity cursor-pointer"
                    >
                      <span>Gira per il P.S.</span>
                      <span aria-hidden="true">↻</span>
                    </button>
                  )}
                </div>
              </div>

              {/* RETRO (P.S.) */}
              {hasPs && (
                <div className="absolute inset-0 rounded-[6px] cotton-paper text-[#241d18] p-3.5 backface-hidden-back flex overflow-hidden">
                  <motion.div
                    aria-hidden="true"
                    className="absolute inset-0 pointer-events-none z-1 mix-blend-multiply"
                    style={{ background: sheenGradient }}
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
        </div>

        {/* Barra azioni */}
        <div className="w-full flex flex-wrap items-center justify-center gap-2.5">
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
        </div>
      </motion.div>
    </motion.div>
  );
}
