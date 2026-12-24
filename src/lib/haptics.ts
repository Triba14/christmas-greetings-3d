/**
 * ============================================================================
 *  Haptics Cross-Platform (Android navigator.vibrate + iOS Safari Taptic Switch)
 * ============================================================================
 */

let iosLabelEl: HTMLLabelElement | null = null;
let iosInputEl: HTMLInputElement | null = null;

function ensureIosHapticSwitch() {
  if (typeof document === "undefined" || iosLabelEl) return;

  const container = document.createElement("div");
  container.setAttribute("aria-hidden", "true");
  container.style.position = "fixed";
  container.style.opacity = "0";
  container.style.pointerEvents = "none";
  container.style.width = "0";
  container.style.height = "0";
  container.style.overflow = "hidden";
  container.style.left = "-9999px";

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

  sealBreak() {
    if (canVibrate()) {
      navigator.vibrate([18, 24, 16]);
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
