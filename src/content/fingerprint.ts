export const FINGERPRINT_EVENT = 'dinoblock:fingerprint';
export const GPC_EVENT = 'dinoblock:gpc';

/**
 * Tell the page-world helper whether optional fingerprinting protection is active.
 * State stays in memory; no page-visible DOM marker is written.
 */
export function applyFingerprintProtection(enabled: boolean): void {
  try {
    window.dispatchEvent(new CustomEvent(FINGERPRINT_EVENT, { detail: { enabled } }));
  } catch {
    // Ignore pages that reject custom events.
  }
}

/**
 * Tell the page-world helper whether the user enabled Global Privacy Control.
 * State stays in memory; no page-visible DOM marker is written.
 */
export function applyGpcPreference(enabled: boolean): void {
  try {
    window.dispatchEvent(new CustomEvent(GPC_EVENT, { detail: { enabled } }));
  } catch {
    // Ignore pages that reject custom events.
  }
}
