/**
 * ============================================================================
 *  Haptics Cross-Platform (Android navigator.vibrate + iOS Safari Taptic Switch)
 * ============================================================================
 */

let iosLabelEl: HTMLLabelElement | null = null;
let iosInputEl: HTMLInputElement | null = null;

function ensureIosHapticSwitch() {
  if (typeof document === "undefined" || iosLabelEl) return;

  // Deve restare nel viewport con dimensione >= 1px e opacity > 0, altrimenti iOS Safari 18 lo esclude dal Taptic Engine
  const container = document.createElement("div");
  container.setAttribute("aria-hidden", "true");
  container.style.position = "fixed";
  container.style.top = "0";
  container.style.left = "0";
  container.style.width = "2px";
  container.style.height = "2px";
  container.style.opacity = "0.001";
  container.style.pointerEvents = "none";
  container.style.overflow = "hidden";
  container.style.zIndex = "-1";

  const label = document.createElement("label");
  const input = document.createElement("input");
  input.type = "checkbox";
  input.setAttribute("switch", "");
  input.tabIndex = -1;

  label.appendChild(input);
  container.appendChild(label);
  document.body.appendChild(container);

  iosLabelEl = label;
  iosInputEl = input;
}

function triggerIosTapticTick() {
  try {
    ensureIosHapticSwitch();
    if (iosLabelEl) {
      iosLabelEl.click();
    } else if (iosInputEl) {
      iosInputEl.click();
    }
  } catch {
    // Ignora su browser non compatibili
  }
}

function canVibrate(): boolean {
  return typeof navigator !== "undefined" && typeof navigator.vibrate === "function";
}

export const haptics = {
  tick(ms = 12) {
    if (canVibrate()) {
      navigator.vibrate(ms);
    }
    triggerIosTapticTick();
  },

  holdStep(progress: number) {
    const ms = 10 + Math.round(progress * 12);
    if (canVibrate()) {
      navigator.vibrate(ms);
    }
    triggerIosTapticTick();
  },

  /** Crescendo tattile quando tieni premuto sul sigillo in ceralacca */
  sealHoldStep(progress: number) {
    const ms = 12 + Math.round(progress * 16);
    if (canVibrate()) {
      navigator.vibrate(ms);
    }
    triggerIosTapticTick();
  },

  /** Micro-scatti tattili da carta cotone mentre sfili/scorri la busta verso l'alto */
  envelopeSlideStep(progress: number) {
    const ms = 10 + Math.round(progress * 12);
    if (canVibrate()) {
      navigator.vibrate(ms);
    }
    triggerIosTapticTick();
  },

  /**
   * Pattern ritmico in crescendo di 18 impulsi accelerati lungo i ~2.0s della spirale,
   * culminante nell'impulso finale da 55ms all'accensione della Stella di Betlemme.
   */
  spiralClimb() {
    if (canVibrate()) {
      navigator.vibrate([
        14, 92, 14, 86, 15, 80, 15, 74, 16, 68, 17, 62, 18, 57, 19, 52, 20, 48,
        22, 44, 24, 40, 26, 36, 28, 32, 32, 28, 55,
      ]);
    }
    triggerIosTapticTick();
  },

  /**
   * Coreografia aptica completa (~1.2s) sincronizzata con rottura ceralacca,
   * apertura lembo e sfilamento della lettera in carta cotone dalla busta.
   */
  sealBreak() {
    if (canVibrate()) {
      navigator.vibrate([
        // 1. Rottura sigillo in ceralacca
        32, 24, 48,
        // 2. Sfilamento morbido della carta cotone dalla tasca
        150, 14, 46, 15, 44, 16, 42, 18, 40, 20,
        // 3. Assestamento finale del biglietto in primo piano
        155, 24, 34, 16,
      ]);
    }
    triggerIosTapticTick();
  },

  /** Tocco tattile morbido per le fasi chiave dello sfilamento su iOS */
  iosMilestoneTick() {
    triggerIosTapticTick();
  },

  /** Feedback tattile quando si gira il biglietto fronte/retro (P.S.) */
  cardFlip() {
    if (canVibrate()) {
      navigator.vibrate([14, 22, 18]);
    }
    triggerIosTapticTick();
  },

  apexBurst() {
    if (canVibrate()) {
      navigator.vibrate([45, 28, 85, 35, 30]);
    }
    triggerIosTapticTick();
  },

  stop() {
    if (canVibrate()) {
      navigator.vibrate(0);
    }
  },
};
