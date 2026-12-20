import type {
  ReleaseAsset,
  ReleaseInfo,
  UpdateChannel,
  UpdateState,
  UpdateStatus,
} from './types';

export const GITHUB_REPO = 'kongd6798-hue/DinoBlock';
export const GITHUB_RELEASES_API = `https://api.github.com/repos/${GITHUB_REPO}/releases?per_page=30`;
export const GITHUB_REPO_URL = `https://github.com/${GITHUB_REPO}`;
export const GITHUB_RELEASES_URL = `${GITHUB_REPO_URL}/releases`;
export const GITHUB_RELEASE_PAGE_PREFIX = `${GITHUB_RELEASES_URL}/tag/`;
export const GITHUB_RELEASE_DOWNLOAD_PREFIX = `${GITHUB_RELEASES_URL}/download/`;

const RELEASE_PAGE_PATH = `/${GITHUB_REPO}/releases/`;
const RELEASE_DOWNLOAD_PATH = `/${GITHUB_REPO}/releases/download/`;
const MAX_NOTES_LENGTH = 12_000;
const MAX_ERROR_LENGTH = 300;
const MAX_RELEASES = 30;
const RATE_LIMIT_FALLBACK_MS = 15 * 60 * 1000;
const CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;

export type UpdateErrorCode = 'offline' | 'rate_limited' | 'invalid_response' | 'http_error' | 'timeout';

export class UpdateError extends Error {
  code: UpdateErrorCode;
  retryAt: number | null;

  constructor(code: UpdateErrorCode, message: string, retryAt: number | null = null) {
    super(message);
    this.name = 'UpdateError';
    this.code = code;
    this.retryAt = retryAt;
  }
}

export interface ParsedVersion {
  major: number;
  minor: number;
  patch: number;
  prerelease: string[];
}

export interface FetchResponseLike {
  ok: boolean;
  status: number;
  headers: { get(name: string): string | null };
  json(): Promise<unknown>;
}

export type FetchLike = (
  input: string,
  init?: {
    method?: string;
    headers?: Record<string, string>;
    cache?: string;
    credentials?: string;
    redirect?: string;
    referrerPolicy?: string;
    signal?: AbortSignal;
  },
) => Promise<FetchResponseLike>;

export interface GithubFetchOptions {
  etag?: string | null;
  now?: number;
  signal?: AbortSignal;
}

export interface GithubFetchResult {
  notModified: boolean;
  releases: ReleaseInfo[];
  etag: string | null;
}

export interface ReleaseEvaluation {
  status: 'available' | 'up_to_date';
  latest: ReleaseInfo | null;
}

export type UpdateActionKind = 'managed-update-started' | 'open-download' | 'open-release' | 'none';

export interface UpdateAction {
  action: UpdateActionKind;
  url?: string;
  messageKey: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseVersion(input: string): ParsedVersion | null {
  if (typeof input !== 'string') return null;
  const match = /^v?(\d{1,6})\.(\d{1,6})\.(\d{1,6})(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/.exec(
    input.trim(),
  );
  if (!match) return null;
  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3]);
  if (![major, minor, patch].every((part) => Number.isSafeInteger(part) && part >= 0)) return null;
  return {
    major,
    minor,
    patch,
    prerelease: match[4] ? match[4].split('.') : [],
  };
}

function comparePrerelease(a: string[], b: string[]): number {
  if (a.length === 0 && b.length === 0) return 0;
  if (a.length === 0) return 1;
  if (b.length === 0) return -1;
  const length = Math.max(a.length, b.length);
  for (let index = 0; index < length; index += 1) {
    const left = a[index];
    const right = b[index];
    if (left === undefined) return -1;
    if (right === undefined) return 1;
    const leftNumeric = /^\d+$/.test(left);
    const rightNumeric = /^\d+$/.test(right);
    if (leftNumeric && rightNumeric) {
      const diff = Number(left) - Number(right);
      if (diff !== 0) return diff < 0 ? -1 : 1;
    } else if (leftNumeric !== rightNumeric) {
      return leftNumeric ? -1 : 1;
    } else if (left !== right) {
      return left < right ? -1 : 1;
    }
  }
  return 0;
}

/** Compare two semantic versions. Returns -1, 0, or 1. Invalid versions sort before valid ones. */
export function compareVersions(left: string, right: string): number {
  const a = parseVersion(left);
  const b = parseVersion(right);
  if (!a && !b) return 0;
  if (!a) return -1;
  if (!b) return 1;
  if (a.major !== b.major) return a.major < b.major ? -1 : 1;
  if (a.minor !== b.minor) return a.minor < b.minor ? -1 : 1;
  if (a.patch !== b.patch) return a.patch < b.patch ? -1 : 1;
  return comparePrerelease(a.prerelease, b.prerelease);
}

function isSafeHttpsUrl(value: unknown): value is string {
  if (typeof value !== 'string' || value.length === 0 || value.length > 2048) return false;
  try {
    const url = new URL(value);
    return (
      url.protocol === 'https:' &&
      url.hostname === 'github.com' &&
      url.port === '' &&
      url.username === '' &&
      url.password === ''
    );
  } catch {
    return false;
  }
}

export function isOfficialReleaseUrl(value: unknown): value is string {
  if (!isSafeHttpsUrl(value)) return false;
  try {
    const url = new URL(value);
    return url.pathname.startsWith(RELEASE_PAGE_PATH) && !url.pathname.includes('..');
  } catch {
    return false;
  }
}

export function isOfficialAssetUrl(value: unknown): value is string {
  if (!isSafeHttpsUrl(value)) return false;
  try {
    const url = new URL(value);
    return url.pathname.startsWith(RELEASE_DOWNLOAD_PATH) && !url.pathname.includes('..');
  } catch {
    return false;
  }
}

function normalizeDigest(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const match = /^sha256:([a-f0-9]{64})$/i.exec(value.trim());
  return match?.[1] ? `sha256:${match[1].toLowerCase()}` : null;
}

function normalizeAsset(raw: unknown, version: string): ReleaseAsset | null {
  if (!Array.isArray(raw)) return null;
  const candidates: Array<{ name: string; url: string; size: number; digest: string | null }> = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    if (typeof item.name !== 'string' || !/\.zip$/i.test(item.name)) continue;
    if (!isOfficialAssetUrl(item.browser_download_url)) continue;
    candidates.push({
      name: item.name.slice(0, 160),
      url: item.browser_download_url,
      size: typeof item.size === 'number' && Number.isFinite(item.size) && item.size >= 0 ? item.size : 0,
      digest: normalizeDigest(item.digest),
    });
  }
  const preferred = candidates.find((asset) => asset.name.toLowerCase() === `dinoblock-${version}.zip`);
  return preferred ?? candidates[0] ?? null;
}

/** Convert one GitHub release object into validated release metadata. Invalid objects return null. */
export function normalizeGithubRelease(raw: unknown): ReleaseInfo | null {
  if (!isRecord(raw)) return null;
  if (raw.draft === true) return null;
  if (typeof raw.tag_name !== 'string') return null;
  const parsed = parseVersion(raw.tag_name);
  if (!parsed) return null;
  const version = `${parsed.major}.${parsed.minor}.${parsed.patch}${
    parsed.prerelease.length ? `-${parsed.prerelease.join('.')}` : ''
  }`;
  const tag = raw.tag_name.trim();
  const url = isOfficialReleaseUrl(raw.html_url)
    ? raw.html_url
    : `${GITHUB_RELEASE_PAGE_PREFIX}${encodeURIComponent(tag)}`;
  return {
    version,
    tag,
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 200) : `DinoBlock v${version}`,
    url,
    notes: typeof raw.body === 'string' ? raw.body.slice(0, MAX_NOTES_LENGTH) : '',
    publishedAt: typeof raw.published_at === 'string' ? raw.published_at.slice(0, 40) : '',
    prerelease: raw.prerelease === true || parsed.prerelease.length > 0,
    asset: normalizeAsset(raw.assets, version),
  };
}

export function normalizeGithubReleases(payload: unknown): ReleaseInfo[] {
  if (!Array.isArray(payload)) {
    throw new UpdateError('invalid_response', 'GitHub returned an unexpected release list.');
  }
  const byVersion = new Map<string, ReleaseInfo>();
  for (const item of payload.slice(0, MAX_RELEASES)) {
    const release = normalizeGithubRelease(item);
    if (!release) continue;
    const existing = byVersion.get(release.version);
    if (!existing || compareVersions(release.version, existing.version) > 0) {
      byVersion.set(release.version, release);
    }
  }
  if (payload.length > 0 && byVersion.size === 0) {
    throw new UpdateError('invalid_response', 'GitHub returned no releases with a valid version tag.');
  }
  return [...byVersion.values()].sort((a, b) => compareVersions(b.version, a.version));
}

export function pickBestRelease(releases: ReleaseInfo[], channel: UpdateChannel): ReleaseInfo | null {
  let best: ReleaseInfo | null = null;
  for (const release of releases) {
    if (release.prerelease && channel === 'stable') continue;
    if (!parseVersion(release.version)) continue;
    if (!best || compareVersions(release.version, best.version) > 0) best = release;
  }
  return best;
}

export function evaluateReleases(
  releases: ReleaseInfo[],
  currentVersion: string,
  channel: UpdateChannel,
): ReleaseEvaluation {
  const latest = pickBestRelease(releases, channel);
  const current = parseVersion(currentVersion);
  if (!latest || !current) return { status: 'up_to_date', latest };
  return { status: compareVersions(latest.version, currentVersion) > 0 ? 'available' : 'up_to_date', latest };
}

function retryAtFromHeaders(headers: FetchResponseLike['headers'], now: number): number {
  const reset = headers.get('x-ratelimit-reset');
  if (reset && /^\d+$/.test(reset.trim())) {
    const timestamp = Number(reset.trim()) * 1000;
    if (Number.isFinite(timestamp) && timestamp > now) return timestamp;
  }
  const retryAfter = headers.get('retry-after');
  if (retryAfter && /^\d+$/.test(retryAfter.trim())) {
    return now + Number(retryAfter.trim()) * 1000;
  }
  return now + RATE_LIMIT_FALLBACK_MS;
}

/** Fetch public release metadata from the official GitHub Releases API. */
export async function fetchGithubReleases(
  fetchImpl: FetchLike,
  options: GithubFetchOptions = {},
): Promise<GithubFetchResult> {
  const now = options.now ?? Date.now();
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (options.etag) headers['If-None-Match'] = options.etag;

  let response: FetchResponseLike;
  try {
    response = await fetchImpl(GITHUB_RELEASES_API, {
      method: 'GET',
      headers,
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      signal: options.signal,
    });
  } catch (error) {
    if (options.signal?.aborted) {
      throw new UpdateError('timeout', 'The update check timed out.');
    }
    throw new UpdateError('offline', error instanceof Error ? error.message.slice(0, MAX_ERROR_LENGTH) : 'GitHub could not be reached.');
  }

  if (response.status === 304) {
    return { notModified: true, releases: [], etag: options.etag ?? null };
  }
  if (response.status === 403 || response.status === 429) {
    const remaining = response.headers.get('x-ratelimit-remaining');
    if (response.status === 429 || remaining === '0') {
      throw new UpdateError(
        'rate_limited',
        'GitHub rate limit reached. Try again later.',
        retryAtFromHeaders(response.headers, now),
      );
    }
  }
  if (!response.ok) {
    throw new UpdateError('http_error', `GitHub returned HTTP ${response.status}.`);
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new UpdateError('invalid_response', 'GitHub returned an invalid JSON response.');
  }
  const releases = normalizeGithubReleases(payload);
  return {
    notModified: false,
    releases,
    etag: response.headers.get('etag'),
  };
}

function sanitizeStoredRelease(raw: unknown): ReleaseInfo | null {
  if (!isRecord(raw)) return null;
  const version = typeof raw.version === 'string' ? raw.version : '';
  const parsed = parseVersion(version);
  if (!parsed) return null;
  const tag = typeof raw.tag === 'string' ? raw.tag : `v${version}`;
  const assetRaw = isRecord(raw.asset) ? raw.asset : null;
  const asset: ReleaseAsset | null =
    assetRaw &&
    typeof assetRaw.name === 'string' &&
    isOfficialAssetUrl(assetRaw.url) &&
    assetRaw.name.toLowerCase().endsWith('.zip')
      ? {
          name: assetRaw.name.slice(0, 160),
          url: assetRaw.url,
          size: typeof assetRaw.size === 'number' && assetRaw.size >= 0 ? assetRaw.size : 0,
          digest: normalizeDigest(assetRaw.digest),
        }
      : null;
  return {
    version: `${parsed.major}.${parsed.minor}.${parsed.patch}${
      parsed.prerelease.length ? `-${parsed.prerelease.join('.')}` : ''
    }`,
    tag: tag.slice(0, 120),
    name: typeof raw.name === 'string' ? raw.name.slice(0, 200) : `DinoBlock v${version}`,
    url: isOfficialReleaseUrl(raw.url)
      ? raw.url
      : `${GITHUB_RELEASE_PAGE_PREFIX}${encodeURIComponent(tag)}`,
    notes: typeof raw.notes === 'string' ? raw.notes.slice(0, MAX_NOTES_LENGTH) : '',
    publishedAt: typeof raw.publishedAt === 'string' ? raw.publishedAt.slice(0, 40) : '',
    prerelease: raw.prerelease === true || parsed.prerelease.length > 0,
    asset,
  };
}

export function createDefaultUpdateState(currentVersion: string, channel: UpdateChannel = 'stable'): UpdateState {
  return {
    channel,
    status: 'idle',
    currentVersion,
    latest: null,
    checkedAt: null,
    error: null,
    retryAt: null,
    dismissedVersion: null,
  };
}

export function isUpdateAvailable(state: UpdateState, currentVersion?: string): boolean {
  if (!state.latest) return false;
  if (state.channel === 'stable' && state.latest.prerelease) return false;
  const installed = currentVersion ?? state.currentVersion;
  return compareVersions(state.latest.version, installed) > 0;
}

/** Normalize persisted update state and re-check it against the installed version and channel. */
export function normalizeUpdateState(
  raw: unknown,
  currentVersion: string,
  channel: UpdateChannel,
): UpdateState {
  const defaults = createDefaultUpdateState(currentVersion, channel);
  if (!isRecord(raw)) return defaults;
  const rawChannel: UpdateChannel = raw.channel === 'development' ? 'development' : 'stable';
  if (rawChannel !== channel) return defaults;

  const latest = sanitizeStoredRelease(raw.latest);
  const statuses: UpdateStatus[] = ['idle', 'up_to_date', 'available', 'error', 'rate_limited', 'offline'];
  let status: UpdateStatus =
    typeof raw.status === 'string' && statuses.includes(raw.status as UpdateStatus)
      ? (raw.status as UpdateStatus)
      : 'idle';
  if (latest && channel === 'stable' && latest.prerelease) {
    return {
      ...defaults,
      checkedAt: typeof raw.checkedAt === 'number' ? raw.checkedAt : null,
      dismissedVersion: typeof raw.dismissedVersion === 'string' ? raw.dismissedVersion : null,
    };
  }
  if (latest) {
    status = compareVersions(latest.version, currentVersion) > 0 ? 'available' : 'up_to_date';
  } else if (status === 'available' || status === 'up_to_date') {
    status = 'idle';
  }
  return {
    channel,
    status,
    currentVersion,
    latest,
    checkedAt: typeof raw.checkedAt === 'number' && Number.isFinite(raw.checkedAt) ? raw.checkedAt : null,
    error: typeof raw.error === 'string' ? raw.error.slice(0, MAX_ERROR_LENGTH) : null,
    retryAt: typeof raw.retryAt === 'number' && Number.isFinite(raw.retryAt) ? raw.retryAt : null,
    dismissedVersion: typeof raw.dismissedVersion === 'string' ? raw.dismissedVersion.slice(0, 80) : null,
  };
}

export function updateStateAfterFailure(
  previous: UpdateState,
  error: unknown,
  currentVersion: string,
  channel: UpdateChannel,
): UpdateState {
  const now = Date.now();
  const latest = previous.latest
    ? channel === 'stable' && previous.latest.prerelease
      ? null
      : previous.latest
    : null;
  const available = Boolean(latest && parseVersion(latest.version) && compareVersions(latest.version, currentVersion) > 0);
  if (error instanceof UpdateError) {
    if (error.code === 'rate_limited') {
      return {
        ...previous,
        channel,
        currentVersion,
        status: 'rate_limited',
        latest,
        checkedAt: now,
        error: error.message.slice(0, MAX_ERROR_LENGTH),
        retryAt: error.retryAt ?? now + RATE_LIMIT_FALLBACK_MS,
      };
    }
    return {
      ...previous,
      channel,
      currentVersion,
      status: error.code === 'offline' || error.code === 'timeout' ? 'offline' : available ? 'available' : 'error',
      latest,
      checkedAt: now,
      error: error.message.slice(0, MAX_ERROR_LENGTH),
      retryAt: null,
    };
  }
  return {
    ...previous,
    channel,
    currentVersion,
    status: available ? 'available' : 'error',
    latest,
    checkedAt: now,
    error: (error instanceof Error ? error.message : String(error)).slice(0, MAX_ERROR_LENGTH),
    retryAt: null,
  };
}

export function shouldRunScheduledCheck(state: UpdateState, now = Date.now()): boolean {
  if (state.status === 'checking') return false;
  if (state.retryAt !== null && state.retryAt > now) return false;
  if (state.checkedAt !== null && now - state.checkedAt < CHECK_INTERVAL_MS) return false;
  return true;
}

/**
 * Decide the real update action for the installation channel.
 * Chrome can update managed installations. Unpacked installations must use the official download.
 */
export function chooseUpdateAction(
  installType: string,
  chromeCheckStatus: string,
  release: ReleaseInfo,
): UpdateAction {
  const unpacked = installType === 'development';
  if (!unpacked && chromeCheckStatus === 'update_available') {
    return { action: 'managed-update-started', messageKey: 'popupUpdateManaged' };
  }
  if (release.asset) {
    return {
      action: 'open-download',
      url: release.asset.url,
      messageKey: unpacked ? 'popupUpdateUnpackedHelp' : 'popupUpdateFallbackHelp',
    };
  }
  return {
    action: 'open-release',
    url: release.url,
    messageKey: unpacked ? 'popupUpdateUnpackedHelp' : 'popupUpdateFallbackHelp',
  };
}
