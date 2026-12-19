const MARKER = 'dinoblockFingerprint';
const EVENT = 'dinoblock:fingerprint';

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
