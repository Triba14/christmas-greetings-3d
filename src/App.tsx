import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, animate, motion, useMotionValue, useTransform } from "framer-motion";
import { Music, RotateCcw, Sparkles as SparklesIcon, Volume2, VolumeX } from "lucide-react";
import { NATALE_CONFIG, type BigliettoFamiglia, type ColoreSigillo } from "./biglietti";
import type { IgnitionLiveState, IgnitionPhase } from "./components/ChristmasTreeScene";
import { InvitationModal } from "./components/InvitationModal";
import { soundEngine } from "./lib/sound";
import { haptics } from "./lib/haptics";

const ChristmasTreeScene = lazy(() => import("./components/ChristmasTreeScene"));

const STORAGE_KEY = "natale_2026_opened_ids_v2";
const IGNITE_RING_CIRCUMFERENCE = 2 * Math.PI * 44; // r = 44 -> 276.46

const DOCK_LIT_STYLES: Record<ColoreSigillo, { dot: string; border: string }> = {
  bordeaux: {
    dot: "bg-[#ff3b5c] shadow-[0_0_9px_rgba(255,59,92,0.95)]",
    border: "bg-[#ff3b5c]/15 text-[#ffeef2] border-[#ff6b84]/55",
  },
  blu: {
    dot: "bg-[#3b8eff] shadow-[0_0_9px_rgba(59,142,255,0.95)]",
    border: "bg-[#3b8eff]/15 text-[#ebf4ff] border-[#78b3ff]/55",
  },
  oro: {
    dot: "bg-[#f0d797] shadow-[0_0_9px_rgba(240,215,151,0.95)]",
    border: "bg-[#c9a45c]/20 text-[#fff3d1] border-[#f0d797]/55",
  },
  platino: {
    dot: "bg-[#e3eaf5] shadow-[0_0_9px_rgba(227,234,245,0.95)]",
    border: "bg-[#d8e1f0]/15 text-[#f7faff] border-[#dce6f7]/60",
  },
  prugna: {
    dot: "bg-[#d45ce0] shadow-[0_0_9px_rgba(212,92,224,0.95)]",
    border: "bg-[#c048cc]/15 text-[#fceeff] border-[#e28ceb]/55",
  },
  bosco: {
    dot: "bg-[#24f09d] shadow-[0_0_9px_rgba(36,240,157,0.95)]",
    border: "bg-[#24f09d]/15 text-[#ebfff6] border-[#5ef5b8]/55",
  },
  rame: {
    dot: "bg-[#ff9345] shadow-[0_0_9px_rgba(255,147,69,0.95)]",
    border: "bg-[#f28030]/15 text-[#fff4eb] border-[#ffb173]/55",
  },
  ottanio: {
    dot: "bg-[#26d9eb] shadow-[0_0_9px_rgba(38,217,235,0.95)]",
    border: "bg-[#1ec4d6]/15 text-[#ebfdff] border-[#6ee8f5]/55",
  },
  rosa: {
    dot: "bg-[#ff7eb3] shadow-[0_0_9px_rgba(255,126,179,0.95)]",
    border: "bg-[#f06ca3]/15 text-[#fff0f6] border-[#ffa6cb]/55",
  },
};

function loadOpenedIds(): Set<string> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed : []);
  } catch {
    return new Set();
  }
}

export function App() {
  const [openedIds, setOpenedIds] = useState<Set<string>>(() => loadOpenedIds());
  const [soundEnabled, setSoundEnabled] = useState<boolean>(NATALE_CONFIG.suoniAttiviDefault !== false);
  const [carillonOn, setCarillonOn] = useState<boolean>(false);

  // Regia accensione: "prelude" -> "igniting" -> "lit"
  const [ignitionPhase, setIgnitionPhase] = useState<IgnitionPhase>("prelude");
  const [isHoldingIgnite, setIsHoldingIgnite] = useState<boolean>(false);

  // MotionValue + Ref mutabile per 120fps senza re-render React
  const holdMV = useMotionValue(0);
  const holdDashOffset = useTransform(holdMV, [0, 1], [IGNITE_RING_CIRCUMFERENCE, 0]);
  const ignitionStateRef = useRef<IgnitionLiveState>({
    phase: "prelude",
    hold: 0,
    spiral: 0,
    climax: 0,
  });

  const [activeCard, setActiveCard] = useState<BigliettoFamiglia | null>(null);
  const [focusedCardId, setFocusedCardId] = useState<string | null>(null);
  const [macroCardId, setMacroCardId] = useState<string | null>(null);
  const [pendingDeepLinkCard, setPendingDeepLinkCard] = useState<BigliettoFamiglia | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const holdRafRef = useRef<number | null>(null);
  const holdDecayAnimRef = useRef<ReturnType<typeof animate> | null>(null);
  const igniteRafRef = useRef<number | null>(null);
  const climaxRafRef = useRef<number | null>(null);
  const carillonStartTimerRef = useRef<number | null>(null);
  const macroTimerRef = useRef<number | null>(null);
  const lastShimmerBucket = useRef<number>(-1);
  const dockBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  useEffect(() => {
    if (!focusedCardId) return;
    dockBtnRefs.current[focusedCardId]?.scrollIntoView({
      behavior: "smooth",
      inline: "center",
      block: "nearest",
    });
  }, [focusedCardId]);

  const cards = NATALE_CONFIG.BIGLIETTI;

  const notify = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    soundEngine.setEnabled(soundEnabled);
    if (!soundEnabled && carillonOn) {
      setCarillonOn(false);
    }
  }, [soundEnabled, carillonOn]);

  useEffect(() => {
    return () => {
      soundEngine.stopCarillon();
      haptics.stop();
      if (holdRafRef.current) cancelAnimationFrame(holdRafRef.current);
      holdDecayAnimRef.current?.stop();
      if (igniteRafRef.current) cancelAnimationFrame(igniteRafRef.current);
      if (climaxRafRef.current) cancelAnimationFrame(climaxRafRef.current);
      if (carillonStartTimerRef.current) window.clearTimeout(carillonStartTimerRef.current);
      if (macroTimerRef.current) window.clearTimeout(macroTimerRef.current);
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify([...openedIds]));
    } catch {
      // Ignora errori in modalità privata
    }
  }, [openedIds]);

  // Deep link (?per=mamma oppure #mamma): si apre dopo l'accensione
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const hashId = window.location.hash ? window.location.hash.replace(/^#/, "") : "";
    const targetId = (params.get("per") || hashId || "").trim().toLowerCase();
    if (!targetId) return;

    const match = cards.find((c) => c.id.toLowerCase() === targetId);
    if (match) {
      setPendingDeepLinkCard(match);
    }
  }, [cards]);

  // Coreografia a 2 tempi: Volo Macro 3D (440ms) -> Apertura Busta
  const handleSelectCard = useCallback((card: BigliettoFamiglia) => {
    if (macroTimerRef.current) {
      window.clearTimeout(macroTimerRef.current);
    }
    setFocusedCardId(card.id);
    setMacroCardId(card.id);
    soundEngine.playCameraSwoosh();

    macroTimerRef.current = window.setTimeout(() => {
      macroTimerRef.current = null;
      setActiveCard(card);
    }, 440);
  }, []);

  useEffect(() => {
    if (ignitionPhase === "lit" && pendingDeepLinkCard) {
      const target = pendingDeepLinkCard;
      const timer = window.setTimeout(() => {
        setPendingDeepLinkCard(null);
        handleSelectCard(target);
      }, 320);
      return () => window.clearTimeout(timer);
    }
  }, [ignitionPhase, pendingDeepLinkCard, handleSelectCard]);

  const closeAllCardViews = useCallback(() => {
    if (macroTimerRef.current) {
      window.clearTimeout(macroTimerRef.current);
      macroTimerRef.current = null;
    }
    setActiveCard(null);
    setMacroCardId(null);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (activeCard || macroCardId) {
        closeAllCardViews();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeCard, macroCardId, closeAllCardViews]);

  const activateCarillonIfEnabled = useCallback(() => {
    if (soundEnabled && !soundEngine.isCarillonPlaying()) {
      soundEngine.startCarillon();
      setCarillonOn(true);
    }
  }, [soundEnabled]);

  // Spirale continua da spiralStart (~0.16) a 1.0 in 2.05s senza reset
  const startIgnitionSequence = useCallback(() => {
    if (holdRafRef.current) {
      cancelAnimationFrame(holdRafRef.current);
      holdRafRef.current = null;
    }
    holdDecayAnimRef.current?.stop();
    holdDecayAnimRef.current = null;

    setIsHoldingIgnite(false);
    holdMV.set(1);

    const startSpiral = Math.max(0.16, ignitionStateRef.current.spiral);
    ignitionStateRef.current = { phase: "igniting", hold: 1, spiral: startSpiral, climax: 0 };
    setIgnitionPhase("igniting");

    haptics.spiralClimb();
    soundEngine.playIgnitionSpiralClimb();

    const startTime = performance.now();
    const duration = 1950;

    const triggerApexClimax = () => {
      haptics.apexBurst();
      soundEngine.playApexClimaxImpact();

      const climaxStart = performance.now();
      const climaxDuration = 3200;
      const tickClimax = (now: number) => {
        const c = Math.min(1, (now - climaxStart) / climaxDuration);
        ignitionStateRef.current.climax = c < 1 ? Math.max(0.002, c) : 0;
        if (c < 1) {
          climaxRafRef.current = requestAnimationFrame(tickClimax);
        } else {
          climaxRafRef.current = null;
        }
      };
      climaxRafRef.current = requestAnimationFrame(tickClimax);

      if (carillonStartTimerRef.current) {
        window.clearTimeout(carillonStartTimerRef.current);
      }
      carillonStartTimerRef.current = window.setTimeout(() => {
        carillonStartTimerRef.current = null;
        activateCarillonIfEnabled();
      }, 1350);
    };

    const tick = (now: number) => {
      const raw = Math.min(1, (now - startTime) / duration);
      // Curva fluida cubica morbida in uscita
      const eased = 1 - Math.pow(1 - raw, 2.4);
      const nextSpiral = startSpiral + (1 - startSpiral) * eased;

      ignitionStateRef.current.spiral = nextSpiral;

      if (raw < 1) {
        igniteRafRef.current = requestAnimationFrame(tick);
      } else {
        igniteRafRef.current = null;
        ignitionStateRef.current = { phase: "lit", hold: 1, spiral: 1, climax: 0.002 };
        setIgnitionPhase("lit");
        triggerApexClimax();
      }
    };

    igniteRafRef.current = requestAnimationFrame(tick);
  }, [activateCarillonIfEnabled, holdMV]);

  const handleSkipIntro = useCallback(() => {
    soundEngine.unlockFromUserGesture();
    if (holdRafRef.current) cancelAnimationFrame(holdRafRef.current);
    holdDecayAnimRef.current?.stop();
    holdDecayAnimRef.current = null;
    if (igniteRafRef.current) cancelAnimationFrame(igniteRafRef.current);
    if (climaxRafRef.current) cancelAnimationFrame(climaxRafRef.current);
    if (carillonStartTimerRef.current) {
      window.clearTimeout(carillonStartTimerRef.current);
      carillonStartTimerRef.current = null;
    }

    setIsHoldingIgnite(false);
    holdMV.set(1);
    ignitionStateRef.current = { phase: "lit", hold: 1, spiral: 1, climax: 0 };
    setIgnitionPhase("lit");
    activateCarillonIfEnabled();
  }, [activateCarillonIfEnabled, holdMV]);

  const handleReplayIgnition = useCallback(() => {
    closeAllCardViews();
    if (holdRafRef.current) cancelAnimationFrame(holdRafRef.current);
    holdDecayAnimRef.current?.stop();
    holdDecayAnimRef.current = null;
    if (igniteRafRef.current) cancelAnimationFrame(igniteRafRef.current);
    if (climaxRafRef.current) cancelAnimationFrame(climaxRafRef.current);
    if (carillonStartTimerRef.current) {
      window.clearTimeout(carillonStartTimerRef.current);
      carillonStartTimerRef.current = null;
    }
    soundEngine.stopCarillon();
    setCarillonOn(false);
    setFocusedCardId(null);
    holdMV.set(0);
    ignitionStateRef.current = { phase: "prelude", hold: 0, spiral: 0, climax: 0 };
    setIgnitionPhase("prelude");
  }, [closeAllCardViews, holdMV]);

  // Pressione continua (~900ms) con haptics e decelerazione morbida al rilascio
  const beginHoldIgnite = useCallback(
    (e?: React.PointerEvent<HTMLButtonElement>) => {
      if (ignitionStateRef.current.phase !== "prelude") return;
      if (e) {
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Ignora
        }
      }
      holdDecayAnimRef.current?.stop();
      holdDecayAnimRef.current = null;
      if (holdRafRef.current) {
        cancelAnimationFrame(holdRafRef.current);
        holdRafRef.current = null;
      }

      soundEngine.unlockFromUserGesture();
      haptics.tick();
      setIsHoldingIgnite(true);
      lastShimmerBucket.current = -1;

      const initialHold = ignitionStateRef.current.hold;
      const duration = 900;
      const start = performance.now() - initialHold * duration;

      const step = (now: number) => {
        const p = Math.min(1, (now - start) / duration);
        holdMV.set(p);
        ignitionStateRef.current.hold = p;
        ignitionStateRef.current.spiral = p * 0.16;

        const bucket = Math.floor(p * 5);
        if (bucket > lastShimmerBucket.current && p < 0.98) {
          lastShimmerBucket.current = bucket;
          haptics.holdStep(p);
          soundEngine.playIgnitionShimmer(p);
        }

        if (p >= 1) {
          holdRafRef.current = null;
          startIgnitionSequence();
          return;
        }
        holdRafRef.current = requestAnimationFrame(step);
      };

      holdRafRef.current = requestAnimationFrame(step);
    },
    [holdMV, startIgnitionSequence]
  );

  const cancelHoldIgnite = useCallback(() => {
    if (ignitionStateRef.current.phase !== "prelude") return;
    if (holdRafRef.current) {
      cancelAnimationFrame(holdRafRef.current);
      holdRafRef.current = null;
    }
    setIsHoldingIgnite(false);

    // Decadimento morbido C² sincronizzato tra anello SVG e spirale 3D
    const fromHold = ignitionStateRef.current.hold;
    if (fromHold <= 0.005) {
      holdDecayAnimRef.current?.stop();
      holdDecayAnimRef.current = null;
      holdMV.set(0);
      ignitionStateRef.current.hold = 0;
      ignitionStateRef.current.spiral = 0;
      return;
    }

    holdDecayAnimRef.current?.stop();
    holdDecayAnimRef.current = animate(holdMV, 0, {
      duration: 0.34,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (val) => {
        if (ignitionStateRef.current.phase === "prelude") {
          ignitionStateRef.current.hold = val;
          ignitionStateRef.current.spiral = val * 0.16;
        }
      },
    });
  }, [holdMV]);

  const handleMarkOpened = useCallback((card: BigliettoFamiglia) => {
    setOpenedIds((prev) => {
      const next = new Set(prev);
      next.add(card.id);
      return next;
    });
  }, []);

  const handleResetLights = () => {
    setOpenedIds(new Set());
    notify("Luci azzerate: tutti i biglietti sono pronti");
  };

  const handleToggleCarillon = () => {
    haptics.tick();
    if (carillonOn) {
      soundEngine.stopCarillon();
      setCarillonOn(false);
      notify("Carillon fermato");
    } else {
      if (!soundEnabled) {
        setSoundEnabled(true);
        soundEngine.setEnabled(true);
      }
      soundEngine.unlockFromUserGesture();
      soundEngine.startCarillon();
      setCarillonOn(true);
      notify("Carillon di Vigilia attivato");
    }
  };

  const openedCount = useMemo(
    () => cards.filter((c) => openedIds.has(c.id)).length,
    [cards, openedIds]
  );
  const allOpened = cards.length > 0 && openedCount === cards.length;
  const isModalOpen = Boolean(activeCard);
  const showLitHud = ignitionPhase === "lit" && !isModalOpen && !macroCardId;

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#040c09] select-none">
      {/* Scena 3D WebGL caricata in lazy-loading per First Paint istantaneo */}
      <Suspense
        fallback={
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,#0b2018_0%,#040c09_74%)]" />
        }
      >
        <ChristmasTreeScene
          cards={cards}
          openedIds={openedIds}
          isModalOpen={isModalOpen}
          focusedCardId={focusedCardId}
          macroCardId={macroCardId}
          ignitionPhase={ignitionPhase}
          ignitionStateRef={ignitionStateRef}
          onSelectCard={handleSelectCard}
        />
      </Suspense>

      {/* Overlay Rituale d'Ingresso ("Hold to Ignite") */}
      <AnimatePresence>
        {ignitionPhase === "prelude" && (
          <motion.div
            key="prelude-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.65 }}
            className="fixed inset-0 z-30 flex flex-col items-center justify-between pt-[max(24px,env(safe-area-inset-top))] pb-[max(24px,env(safe-area-inset-bottom))] px-6 pointer-events-none"
          >
            <div className="text-center mt-3 flex flex-col items-center">
              <h1 className="font-serif-luxury font-medium tracking-[0.04em] text-[clamp(2.35rem,6.8vw,3.35rem)] leading-[1.04] luxury-silver-title">
                {NATALE_CONFIG.titolo}
              </h1>
              <div className="mt-2.5 mb-2 flex items-center justify-center gap-2.5 w-44">
                <span className="h-px flex-1 bg-gradient-to-r from-transparent via-[#b8cde4]/50 to-transparent" />
                <span className="text-[9px] text-[#c8dcf2]/75 leading-none">✦</span>
                <span className="h-px flex-1 bg-gradient-to-r from-transparent via-[#b8cde4]/50 to-transparent" />
              </div>
              <p className="font-sans-luxury font-light text-[10.5px] tracking-[0.36em] uppercase text-[#c4d8ee]/80">
                {NATALE_CONFIG.data}
              </p>
            </div>

            <div className="flex flex-col items-center gap-4 pointer-events-auto mb-2">
              {pendingDeepLinkCard && (
                <p className="font-sans-luxury text-[10.5px] tracking-[0.22em] uppercase text-[#f0d797]/85 text-center px-3.5 py-1 rounded-full bg-[#081812]/75 border border-[#dfc07c]/30">
                  Un biglietto per {pendingDeepLinkCard.nome} ti aspetta
                </p>
              )}

              {/* Emblema Scintilla d'Oro Tattile */}
              <motion.button
                type="button"
                onPointerDown={beginHoldIgnite}
                onPointerUp={cancelHoldIgnite}
                onPointerCancel={cancelHoldIgnite}
                onLostPointerCapture={cancelHoldIgnite}
                onKeyDown={(e) => {
                  if ((e.key === " " || e.key === "Enter") && !e.repeat) {
                    e.preventDefault();
                    soundEngine.unlockFromUserGesture();
                    startIgnitionSequence();
                  }
                }}
                animate={{ scale: isHoldingIgnite ? 0.93 : 1 }}
                transition={{ type: "spring", stiffness: 340, damping: 24 }}
                aria-label="Tieni premuto per accendere l'albero"
                className="relative w-24 h-24 rounded-full grid place-items-center touch-none cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f0d797]"
              >
                <svg className="absolute inset-0 w-full h-full -rotate-90 pointer-events-none" viewBox="0 0 100 100">
                  <circle cx="50" cy="50" r="44" fill="none" stroke="rgba(240,215,151,0.24)" strokeWidth="1.8" />
                  <motion.circle
                    cx="50"
                    cy="50"
                    r="44"
                    fill="none"
                    stroke="rgba(245,217,142,0.26)"
                    strokeWidth="6"
                    strokeLinecap="round"
                    strokeDasharray={IGNITE_RING_CIRCUMFERENCE}
                    style={{ strokeDashoffset: holdDashOffset }}
                  />
                  <motion.circle
                    cx="50"
                    cy="50"
                    r="44"
                    fill="none"
                    stroke="#f5d98e"
                    strokeWidth="2.6"
                    strokeLinecap="round"
                    strokeDasharray={IGNITE_RING_CIRCUMFERENCE}
                    style={{ strokeDashoffset: holdDashOffset }}
                  />
                </svg>

                <motion.span
                  animate={
                    isHoldingIgnite
                      ? { scale: 1 }
                      : { scale: [1, 1.055, 1] }
                  }
                  transition={
                    isHoldingIgnite
                      ? { duration: 0.2 }
                      : { repeat: Infinity, duration: 2.8, ease: "easeInOut" }
                  }
                  className="w-14 h-14 rounded-full grid place-items-center bg-[radial-gradient(circle,rgba(245,217,142,0.28)_0%,rgba(12,26,20,0.72)_72%)] border border-[#e7ca87]/55 shadow-[0_0_28px_rgba(240,215,151,0.28)]"
                >
                  <SparklesIcon className="w-5 h-5 text-[#f5d98e]" />
                </motion.span>
              </motion.button>

              <p className="font-serif-luxury italic text-[1.08rem] text-[#f4ebd8]/85 text-center drop-shadow">
                Tieni premuto per accendere l'albero
              </p>

              <button
                type="button"
                onClick={handleSkipIntro}
                className="mt-1 px-3 py-1 font-sans-luxury text-[10.5px] tracking-[0.18em] uppercase text-[#f4ebd8]/45 hover:text-[#f0d797]/85 transition-colors cursor-pointer"
              >
                Salta intro
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* HUD Completo (appare dopo l'accensione dell'albero e si dissolve durante il volo macro/modale) */}
      <AnimatePresence>
        {showLitHud && (
          <>
            {/* Barra controlli: su mobile in riga pulita sopra al titolo (con contatore luci a sinistra), su desktop in alto a destra */}
            <motion.div
              key="hud-controls"
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8, transition: { duration: 0.26 } }}
              transition={{ duration: 0.6 }}
              className="fixed top-[max(10px,env(safe-area-inset-top))] inset-x-0 px-3.5 sm:inset-x-auto sm:px-0 sm:top-[max(14px,env(safe-area-inset-top))] sm:right-[max(14px,env(safe-area-inset-right))] z-30 flex items-center justify-between sm:justify-end gap-2 pointer-events-none"
            >
              {/* Contatore luci compatto in alto a sinistra solo su mobile */}
              <div
                className={`sm:hidden inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full backdrop-blur-md sm:backdrop-blur-xl pointer-events-auto border transition-all duration-500 ${
                  allOpened
                    ? "bg-[#14261e]/88 sm:bg-[#14261e]/82 border-[#f0d797]/70 shadow-[inset_0_1px_0_rgba(255,244,212,0.22),0_0_20px_rgba(240,215,151,0.28)]"
                    : "bg-[#06120e]/82 sm:bg-[#06120e]/72 border-[#dfc07c]/24 shadow-[inset_0_1px_0_rgba(247,231,192,0.12)]"
                }`}
              >
                <SparklesIcon className="w-3 h-3 text-[#f0d797]" />
                <span className="font-sans-luxury font-light text-[10px] tracking-[0.14em] uppercase text-[#f0d797]/90">
                  {allOpened ? "Tutte accese" : `${openedCount} / ${cards.length} luci`}
                </span>
                {openedCount > 0 && (
                  <button
                    type="button"
                    onClick={handleResetLights}
                    title="Azzera luci"
                    aria-label="Azzera luci"
                    className="ml-0.5 pl-1.5 border-l border-[#c9a45c]/25 text-[#f0d797]/65 hover:text-[#f0d797] transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2 pointer-events-auto">
                <button
                  type="button"
                  onClick={handleReplayIgnition}
                  aria-label="Rivivi accensione"
                  title="Rivivi accensione"
                  className="w-9 h-9 sm:w-10 sm:h-10 rounded-full grid place-items-center bg-[#06120e]/82 sm:bg-[#06120e]/70 border border-[#dfc07c]/28 text-[#f0d797]/80 backdrop-blur-md sm:backdrop-blur-xl shadow-[inset_0_1px_0_rgba(247,231,192,0.14),0_8px_24px_rgba(0,0,0,0.4)] hover:border-[#f0d797]/70 hover:text-[#fff6dd] active:scale-95 transition-all cursor-pointer"
                >
                  <SparklesIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                </button>

                <button
                  type="button"
                  onClick={handleToggleCarillon}
                  aria-label="Attiva o disattiva Carillon di Vigilia"
                  aria-pressed={carillonOn}
                  title="Carillon di Vigilia"
                  className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full grid place-items-center backdrop-blur-md sm:backdrop-blur-xl border active:scale-95 transition-all cursor-pointer ${
                    carillonOn
                      ? "bg-[#c9a45c]/22 border-[#f0d797]/75 text-[#fff4d4] shadow-[inset_0_1px_0_rgba(255,244,212,0.28),0_0_18px_rgba(240,215,151,0.32)]"
                      : "bg-[#06120e]/82 sm:bg-[#06120e]/70 border-[#dfc07c]/28 text-[#f0d797]/80 shadow-[inset_0_1px_0_rgba(247,231,192,0.14),0_8px_24px_rgba(0,0,0,0.4)] hover:border-[#f0d797]/70 hover:text-[#fff6dd]"
                  }`}
                >
                  <Music className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const next = !soundEnabled;
                    setSoundEnabled(next);
                    notify(next ? "Suoni attivati" : "Suoni disattivati");
                  }}
                  aria-label="Attiva o disattiva suoni"
                  aria-pressed={soundEnabled}
                  title="Suoni"
                  className="w-9 h-9 sm:w-10 sm:h-10 rounded-full grid place-items-center bg-[#06120e]/82 sm:bg-[#06120e]/70 border border-[#dfc07c]/28 text-[#f0d797]/85 backdrop-blur-md sm:backdrop-blur-xl shadow-[inset_0_1px_0_rgba(247,231,192,0.14),0_8px_24px_rgba(0,0,0,0.4)] hover:border-[#f0d797]/70 hover:text-[#fff6dd] active:scale-95 transition-all cursor-pointer"
                >
                  {soundEnabled ? (
                    <Volume2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                  ) : (
                    <VolumeX className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                  )}
                </button>
              </div>
            </motion.div>

            <motion.header
              key="hud-header"
              initial={{ opacity: 0, y: -14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8, transition: { duration: 0.26 } }}
              transition={{ duration: 0.7 }}
              className="fixed top-0 inset-x-0 z-20 pt-[calc(max(10px,env(safe-area-inset-top))+46px)] sm:pt-[max(20px,env(safe-area-inset-top))] px-4 text-center pointer-events-none flex flex-col items-center"
            >
              <h1 className="font-serif-luxury font-medium tracking-[0.04em] text-[clamp(2rem,6vw,3.05rem)] leading-[1.03] luxury-gold-title">
                {NATALE_CONFIG.titolo}
              </h1>
              <div className="mt-1.5 mb-1.5 sm:mt-2 flex items-center justify-center gap-2.5 w-40 sm:w-44">
                <span className="h-px flex-1 bg-gradient-to-r from-transparent via-[#dfc07c]/55 to-transparent" />
                <span className="text-[9px] text-[#e8cb88]/85 leading-none">✦</span>
                <span className="h-px flex-1 bg-gradient-to-r from-transparent via-[#dfc07c]/55 to-transparent" />
              </div>
              <p className="font-sans-luxury font-light text-[9.5px] sm:text-[10.5px] tracking-[0.34em] sm:tracking-[0.36em] uppercase text-[#ebd29a]/85">
                {NATALE_CONFIG.data}
              </p>
              <p className="font-serif-luxury italic text-[clamp(0.88rem,2.8vw,1.04rem)] text-[#f4ebd8]/68 mt-0.5 sm:mt-1">
                {NATALE_CONFIG.sottotitolo}
              </p>

              {/* Contatore luci sotto il titolo solo su desktop/tablet (su mobile è nella barra in alto) */}
              <div
                className={`hidden sm:inline-flex mt-2.5 items-center gap-2 px-3.5 py-1 rounded-full backdrop-blur-xl pointer-events-auto border transition-all duration-500 ${
                  allOpened
                    ? "bg-[#14261e]/82 border-[#f0d797]/70 shadow-[inset_0_1px_0_rgba(255,244,212,0.22),0_0_22px_rgba(240,215,151,0.28)]"
                    : "bg-[#06120e]/70 border-[#dfc07c]/24 shadow-[inset_0_1px_0_rgba(247,231,192,0.12)]"
                }`}
              >
                <SparklesIcon className="w-3 h-3 text-[#f0d797]" />
                <span className="font-sans-luxury font-light text-[10.5px] tracking-[0.16em] uppercase text-[#f0d797]/90">
                  {allOpened
                    ? "Albero tutto acceso, Felice Natale"
                    : `${openedCount} / ${cards.length} luci accese`}
                </span>
                {openedCount > 0 && (
                  <button
                    type="button"
                    onClick={handleResetLights}
                    title="Azzera luci"
                    aria-label="Azzera luci"
                    className="ml-1 pl-2 border-l border-[#c9a45c]/25 text-[#f0d797]/65 hover:text-[#f0d797] transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                  </button>
                )}
              </div>
            </motion.header>

            <motion.nav
              key="hud-dock"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 12, transition: { duration: 0.26 } }}
              transition={{ duration: 0.7, delay: 0.12 }}
              aria-label="Selezione rapida familiare"
              className="fixed bottom-[max(12px,env(safe-area-inset-bottom))] inset-x-0 z-20 flex justify-center px-3 pointer-events-none"
            >
              <div className="pointer-events-auto max-w-full flex items-center gap-1 sm:gap-1.5 px-3 sm:px-3.5 py-1.5 sm:py-2 rounded-full bg-[#06120e]/86 sm:bg-[#06120e]/76 border border-[#dfc07c]/26 backdrop-blur-md sm:backdrop-blur-xl shadow-[inset_0_1px_0_rgba(247,231,192,0.14),0_16px_42px_rgba(0,0,0,0.6)] overflow-x-auto no-scrollbar dock-edge-mask touch-pan-x">
                {cards.map((card) => {
                  const isOpened = openedIds.has(card.id);
                  const style = DOCK_LIT_STYLES[card.sigillo] || DOCK_LIT_STYLES.oro;
                  return (
                    <button
                      key={card.id}
                      ref={(el) => {
                        dockBtnRefs.current[card.id] = el;
                      }}
                      type="button"
                      onClick={() => handleSelectCard(card)}
                      className={`flex items-center gap-1.5 px-3 sm:px-3.5 py-1 sm:py-1.5 rounded-full font-serif-luxury text-[14px] sm:text-[15px] transition-all shrink-0 cursor-pointer border ${
                        isOpened
                          ? style.border
                          : "text-[#f4ebd8]/80 hover:text-[#fff6e0] hover:bg-white/5 border-transparent"
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          isOpened ? style.dot : "bg-[#c9a45c]/40"
                        }`}
                      />
                      <span>{card.nome}</span>
                    </button>
                  );
                })}
              </div>
            </motion.nav>
          </>
        )}
      </AnimatePresence>

      {/* Modale Unico Continuo GPU (Busta -> Biglietto) */}
      <AnimatePresence>
        {activeCard && (
          <InvitationModal
            key={activeCard.id}
            card={activeCard}
            dateLabel={NATALE_CONFIG.data}
            signature={NATALE_CONFIG.firma}
            onMarkOpened={handleMarkOpened}
            onClose={closeAllCardViews}
            onNotify={notify}
          />
        )}
      </AnimatePresence>

      {/* Toast discreto */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            role="status"
            aria-live="polite"
            className="fixed bottom-[max(74px,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-[#0a1a14]/92 border border-[#f0d797]/45 text-[#fbf4e4] font-sans-luxury text-[12px] tracking-[0.08em] shadow-xl whitespace-nowrap"
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default App;
