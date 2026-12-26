const MARKER = 'dinoblockDetection';
const EVENT = 'dinoblock:detection';

/**
 * Tell the page-world helper whether detection resistance is active on this page.
 * The helper only fakes metrics for hidden bait elements while the marker is set.
 */
export function applyDetectionResistance(enabled: boolean): void {
  const root = document.documentElement;
  if (!root) return;
  if (enabled) {
    root.dataset[MARKER] = '1';
    window.dispatchEvent(new CustomEvent(EVENT, { detail: { enabled: true } }));
  } else {
    delete root.dataset[MARKER];
  }
}
