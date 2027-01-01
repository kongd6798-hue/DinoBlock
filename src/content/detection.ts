export const DETECTION_EVENT = 'dinoblock:detection';

/**
 * Tell the page-world helper whether detection resistance is active on this page.
 * The helper keeps the state in memory, so no page-visible DOM marker is written.
 */
export function applyDetectionResistance(enabled: boolean): void {
  try {
    window.dispatchEvent(new CustomEvent(DETECTION_EVENT, { detail: { enabled } }));
  } catch {
    // Ignore pages that reject custom events.
  }
}
