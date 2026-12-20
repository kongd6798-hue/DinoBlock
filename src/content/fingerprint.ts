const MARKER = 'dinoblockFingerprint';
const EVENT = 'dinoblock:fingerprint';
const GPC_MARKER = 'dinoblockGpc';
const GPC_EVENT = 'dinoblock:gpc';

/**
 * Tell the page-world helper whether optional fingerprinting protection is active.
 * The helper only enables protection. A page cannot turn it off without a reload.
 */
export function applyFingerprintProtection(enabled: boolean): void {
  const root = document.documentElement;
  if (!root) return;
  if (enabled) {
    root.dataset[MARKER] = '1';
    window.dispatchEvent(new CustomEvent(EVENT, { detail: { enabled: true } }));
  } else {
    delete root.dataset[MARKER];
  }
}

/**
 * Tell the page-world helper whether the user enabled Global Privacy Control.
 * The JavaScript signal is installed only after the user turns the setting on.
 */
export function applyGpcPreference(enabled: boolean): void {
  const root = document.documentElement;
  if (!root) return;
  if (enabled) {
    root.dataset[GPC_MARKER] = '1';
    window.dispatchEvent(new CustomEvent(GPC_EVENT, { detail: { enabled: true } }));
  } else {
    delete root.dataset[GPC_MARKER];
  }
}
