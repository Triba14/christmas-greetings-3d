import { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Music, RotateCcw, Sparkles as SparklesIcon, Volume2, VolumeX } from "lucide-react";
import { NATALE_CONFIG, type BigliettoFamiglia } from "./biglietti";
import { ChristmasTreeScene } from "./components/ChristmasTreeScene";
import { EnvelopeModal } from "./components/EnvelopeModal";
import { GreetingCardModal } from "./components/GreetingCardModal";
import { soundEngine } from "./lib/sound";

const STORAGE_KEY = "natale_2026_opened_ids_v2";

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
  const [envelopeCard, setEnvelopeCard] = useState<BigliettoFamiglia | null>(null);
  const [openCard, setOpenCard] = useState<BigliettoFamiglia | null>(null);
  const [focusedCardId, setFocusedCardId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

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
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify([...openedIds]));
    } catch {
      // Ignora errori in modalità privata
    }
  }, [openedIds]);

  // Deep link (?per=mamma oppure #mamma)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const hashId = window.location.hash ? window.location.hash.replace(/^#/, "") : "";
    const targetId = (params.get("per") || hashId || "").trim().toLowerCase();
    if (!targetId) return;

    const match = cards.find((c) => c.id.toLowerCase() === targetId);
    if (match) {
      const timer = window.setTimeout(() => {
        setFocusedCardId(match.id);
        setEnvelopeCard(match);
      }, 360);
      return () => window.clearTimeout(timer);
    }
  }, [cards]);

  // Chiusura rapida con ESC
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (openCard) setOpenCard(null);
      else if (envelopeCard) setEnvelopeCard(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [openCard, envelopeCard]);

  const handleSelectCard = useCallback((card: BigliettoFamiglia) => {
    setFocusedCardId(card.id);
    setEnvelopeCard(card);
  }, []);

  const handleEnvelopeOpened = useCallback((card: BigliettoFamiglia) => {
    setOpenedIds((prev) => {
      const next = new Set(prev);
      next.add(card.id);
      return next;
    });
    setEnvelopeCard(null);
    setOpenCard(card);
  }, []);

  const handleResetLights = () => {
    setOpenedIds(new Set());
    notify("Luci azzerate: tutti i biglietti sono pronti");
  };

  const handleToggleCarillon = () => {
    if (carillonOn) {
      soundEngine.stopCarillon();
      setCarillonOn(false);
      notify("Carillon fermato");
    } else {
      if (!soundEnabled) {
        setSoundEnabled(true);
        soundEngine.setEnabled(true);
      }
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
  const isModalOpen = Boolean(envelopeCard || openCard);

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#040c09] select-none">
      {/* Scena 3D WebGL a pieno schermo */}
      <ChristmasTreeScene
        cards={cards}
        openedIds={openedIds}
        isModalOpen={isModalOpen}
        focusedCardId={focusedCardId}
        onSelectCard={handleSelectCard}
      />

      {/* Controlli Audio + Carillon in alto a destra */}
      <div className="fixed top-[max(14px,env(safe-area-inset-top))] right-[max(14px,env(safe-area-inset-right))] z-30 flex items-center gap-2">
        <button
          type="button"
          onClick={handleToggleCarillon}
          aria-label="Attiva o disattiva Carillon di Vigilia"
          aria-pressed={carillonOn}
          title="Carillon di Vigilia"
          className={`w-10 h-10 rounded-full grid place-items-center backdrop-blur-md border transition-all cursor-pointer ${
            carillonOn
              ? "bg-[#c9a45c]/25 border-[#f0d797]/75 text-[#fff4d4] shadow-[0_0_16px_rgba(240,215,151,0.35)]"
              : "bg-[#091914]/65 border-[#c9a45c]/30 text-[#f0d797]/80 hover:border-[#f0d797]/70 hover:text-[#f0d797]"
          }`}
        >
          <Music className="w-4 h-4" />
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
          className="w-10 h-10 rounded-full grid place-items-center bg-[#091914]/65 border border-[#c9a45c]/30 text-[#f0d797]/85 backdrop-blur-md hover:border-[#f0d797]/70 hover:text-[#f0d797] transition-colors cursor-pointer"
        >
          {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
        </button>
      </div>

      {/* Header Editoriale (pointer-events-none per non bloccare la rotazione 3D) */}
      <header className="fixed top-0 inset-x-0 z-20 pt-[max(18px,env(safe-area-inset-top))] px-4 text-center pointer-events-none">
        <p className="font-sans-luxury text-[10.5px] sm:text-[11px] tracking-[0.28em] uppercase text-[#f0d797]/80 mb-1">
          {NATALE_CONFIG.data}
        </p>
        <h1 className="font-serif-luxury font-medium text-[clamp(1.9rem,5.5vw,2.7rem)] leading-[1.06] text-[#fbf4e4] drop-shadow-[0_2px_22px_rgba(240,215,151,0.22)]">
          {NATALE_CONFIG.titolo}
        </h1>
        <p className="font-serif-luxury italic text-[clamp(0.95rem,3vw,1.1rem)] text-[#f4ebd8]/75 mt-1">
          {NATALE_CONFIG.sottotitolo}
        </p>

        <div
          className={`mt-2.5 inline-flex items-center gap-2 px-3.5 py-1 rounded-full backdrop-blur-md pointer-events-auto border transition-all duration-500 ${
            allOpened
              ? "bg-[#1a2e25]/80 border-[#f0d797]/75 shadow-[0_0_20px_rgba(240,215,151,0.3)]"
              : "bg-[#091914]/65 border-[#c9a45c]/25"
          }`}
        >
          <SparklesIcon className="w-3 h-3 text-[#f0d797]" />
          <span className="font-sans-luxury text-[11px] tracking-[0.12em] uppercase text-[#f0d797]/90">
            {allOpened
              ? "Albero tutto acceso · Buon Natale"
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
      </header>

      {/* Family Dock in basso */}
      <nav
        aria-label="Selezione rapida familiare"
        className="fixed bottom-[max(14px,env(safe-area-inset-bottom))] inset-x-0 z-20 flex justify-center px-3 pointer-events-none"
      >
        <div className="pointer-events-auto max-w-full flex items-center gap-1.5 px-2.5 py-2 rounded-full bg-[#071510]/75 border border-[#c9a45c]/28 backdrop-blur-xl shadow-[0_14px_38px_rgba(0,0,0,0.55)] overflow-x-auto no-scrollbar">
          {cards.map((card) => {
            const isOpened = openedIds.has(card.id);
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => handleSelectCard(card)}
                className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full font-serif-luxury text-[15px] transition-all shrink-0 cursor-pointer ${
                  isOpened
                    ? "bg-[#c9a45c]/20 text-[#fff3d1] border border-[#f0d797]/50"
                    : "text-[#f4ebd8]/80 hover:text-[#fff6e0] hover:bg-white/5 border border-transparent"
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    isOpened
                      ? "bg-[#f0d797] shadow-[0_0_8px_rgba(240,215,151,0.95)]"
                      : "bg-[#c9a45c]/40"
                  }`}
                />
                <span>{card.nome}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Modali Framer Motion */}
      <AnimatePresence>
        {envelopeCard && (
          <EnvelopeModal
            key={`env-${envelopeCard.id}`}
            card={envelopeCard}
            dateLabel={NATALE_CONFIG.data}
            onClose={() => setEnvelopeCard(null)}
            onOpened={handleEnvelopeOpened}
          />
        )}

        {openCard && (
          <GreetingCardModal
            key={`card-${openCard.id}`}
            card={openCard}
            dateLabel={NATALE_CONFIG.data}
            signature={NATALE_CONFIG.firma}
            onClose={() => setOpenCard(null)}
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
