/**
 * Optional page-world fingerprinting protection.
 *
 * Runs only when the user enables the experimental feature. It adds small,
 * deterministic noise to canvas and audio readbacks. It does not hide WebGL,
 * fonts, screen metrics, or Privacy Sandbox APIs.
 *
 * It also installs navigator.globalPrivacyControl only when the user enables
 * the separate Global Privacy Control setting.
 */

const MARKER = 'dinoblockFingerprint';
const EVENT = 'dinoblock:fingerprint';
const GPC_MARKER = 'dinoblockGpc';
const GPC_EVENT = 'dinoblock:gpc';

let enabled = false;
let patched = false;
let gpcPatched = false;
let seed = 0;

function hash32(value: number): number {
  let x = value >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return (x ^ (x >>> 16)) >>> 0;
}

function randomSeed(): number {
  try {
    const bytes = new Uint32Array(1);
    crypto.getRandomValues(bytes);
    return bytes[0] ?? 1;
  } catch {
    return (Math.random() * 0xffffffff) >>> 0 || 1;
  }
}

function shiftChannel(value: number, bit: number): number {
  if (value === 0) return 1;
  if (value === 255) return 254;
  return value + ((bit & 1) ? 1 : -1);
}

function patchCanvas(): void {
  if (typeof CanvasRenderingContext2D === 'undefined') return;
  const proto = CanvasRenderingContext2D.prototype;
  const original = proto.getImageData;
  if (typeof original !== 'function') return;

  proto.getImageData = function patchedGetImageData(
    this: CanvasRenderingContext2D,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    settings?: ImageDataSettings,
  ): ImageData {
    const image = original.call(this, sx, sy, sw, sh, settings);
    const data = image.data;
    const pixels = Math.floor(data.length / 4);
    const step = Math.max(1, Math.floor(pixels / 100_000));
    const salt =
      Math.imul(Math.floor(sx) || 0, 73856093) ^
      Math.imul(Math.floor(sy) || 0, 19349663) ^
      Math.imul(Math.floor(sw) || 0, 83492791) ^
      Math.imul(Math.floor(sh) || 0, 297121507);
    for (let pixel = 0; pixel < pixels; pixel += step) {
      const offset = pixel * 4;
      if (data[offset + 3] === 0) continue;
      const hash = hash32(seed ^ salt ^ Math.imul(pixel + 1, 0x9e3779b1));
      data[offset] = shiftChannel(data[offset] ?? 0, hash);
      data[offset + 1] = shiftChannel(data[offset + 1] ?? 0, hash >>> 1);
      data[offset + 2] = shiftChannel(data[offset + 2] ?? 0, hash >>> 2);
    }
    return image;
  } as typeof proto.getImageData;
}

function patchAudio(): void {
  if (typeof AudioBuffer === 'undefined') return;
  const proto = AudioBuffer.prototype;
  const original = proto.getChannelData;
  if (typeof original !== 'function') return;
  const perturbed = new WeakSet<Float32Array>();

  proto.getChannelData = function patchedGetChannelData(
    this: AudioBuffer,
    channel: number,
  ): Float32Array {
    const data = original.call(this, channel);
    if (perturbed.has(data)) return data;
    perturbed.add(data);
    const step = Math.max(1, Math.floor(data.length / 100_000));
    const salt = Math.imul(channel + 1, 0x85ebca6b);
    for (let index = 0; index < data.length; index += step) {
      const hash = hash32(seed ^ salt ^ Math.imul(index + 1, 0xc2b2ae35));
      const delta = ((hash & 0xffff) / 0xffff - 0.5) * 1e-6 || 1e-7;
      const value = (data[index] ?? 0) + delta;
      data[index] = Math.max(-1, Math.min(1, value));
    }
    return data;
  } as typeof proto.getChannelData;
}

function enable(): void {
  if (enabled) return;
  enabled = true;
  seed = randomSeed();
  if (patched) return;
  patched = true;
  patchCanvas();
  patchAudio();
}

function installGpc(): void {
  if (gpcPatched) return;
  gpcPatched = true;
  const readValue = (): boolean | undefined => {
    try {
      return document.documentElement?.dataset[GPC_MARKER] === '1' ? true : undefined;
    } catch {
      return undefined;
    }
  };
  const globals = globalThis as unknown as Record<string, { prototype?: object } | undefined>;
  const targets: object[] = [];
  for (const name of ['Navigator', 'WorkerNavigator']) {
    const ctor = globals[name];
    if (ctor?.prototype) targets.push(ctor.prototype);
  }
  for (const target of targets) {
    try {
      Object.defineProperty(target as object, 'globalPrivacyControl', {
        configurable: true,
        enumerable: true,
        get: readValue,
      });
    } catch {
      // Ignore a browser that forbids redefining the property.
    }
  }
}

window.addEventListener(EVENT, (event) => {
  const detail = (event as CustomEvent<{ enabled?: unknown }>).detail;
  if (detail?.enabled === true) enable();
});

window.addEventListener(GPC_EVENT, (event) => {
  const detail = (event as CustomEvent<{ enabled?: unknown }>).detail;
  if (detail?.enabled === true) installGpc();
});

try {
  if (document.documentElement?.dataset[MARKER] === '1') enable();
  if (document.documentElement?.dataset[GPC_MARKER] === '1') installGpc();
} catch {
  // Ignore pages without a normal document element.
}
