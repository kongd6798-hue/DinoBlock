/**
 * Pure helpers for the packaged YouTube page-world script.
 *
 * YouTube delivers in-stream ads as metadata inside its own InnerTube JSON
 * (adPlacements, playerAds, adSlots, adBreakHeartbeatParams). Removing those
 * fields before the player reads them stops the ad from being scheduled at all.
 * Nothing here touches the video stream, the player UI, or normal video data.
 */

export const YOUTUBE_AD_FIELDS = [
  'adPlacements',
  'playerAds',
  'adSlots',
  'adBreakHeartbeatParams',
] as const;

/** InnerTube response containers that may hold a player response. */
const CHILD_CONTAINERS = [
  'playerResponse',
  'reelWatchSequenceResponse',
  'unserializedPrefetchData',
  'watchEndpoint',
  'endpoint',
] as const;

const MAX_DEPTH = 4;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** Shorts ad entries carry command.reelWatchEndpoint.adClientParams.isAd = true. */
export function isYouTubeShortsAdEntry(entry: unknown): boolean {
  if (!isRecord(entry)) return false;
  const command = entry.command;
  if (!isRecord(command)) return false;
  const reel = command.reelWatchEndpoint;
  if (!isRecord(reel)) return false;
  const params = reel.adClientParams;
  if (!isRecord(params)) return false;
  return params.isAd === true;
}

/**
 * Delete ad metadata in place from a parsed YouTube response.
 * Returns true only when something was actually removed.
 */
export function pruneYouTubeAdFields(value: unknown, depth = 0): boolean {
  if (!isRecord(value) || depth > MAX_DEPTH) return false;
  let changed = false;

  if (Array.isArray(value)) {
    for (const item of value) {
      if (pruneYouTubeAdFields(item, depth + 1)) changed = true;
    }
    return changed;
  }

  const record = value as Record<string, unknown>;
  for (const field of YOUTUBE_AD_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(record, field)) {
      delete record[field];
      changed = true;
    }
  }

  for (const key of CHILD_CONTAINERS) {
    if (Object.prototype.hasOwnProperty.call(record, key)) {
      if (pruneYouTubeAdFields(record[key], depth + 1)) changed = true;
    }
  }

  if (Array.isArray(record.entries)) {
    const entries = record.entries;
    const kept = entries.filter((entry) => !isYouTubeShortsAdEntry(entry));
    if (kept.length !== entries.length) {
      record.entries = kept;
      changed = true;
    }
    if (pruneYouTubeAdFields(record.entries, depth + 1)) changed = true;
  }

  return changed;
}

const CONTEXT_RE = /"contentPlaybackContext":(\s*)\{(?!\s*\})/;

/**
 * Tell InnerTube that a player request is an inline playback request without
 * ads. YouTube then returns no ad metadata and no 80%-of-ad fake buffering.
 * Returns null when the body is not a player request or is already marked.
 */
export function addInlinePlaybackNoAd(body: string): string | null {
  if (!body.includes('"contentPlaybackContext"')) return null;
  if (body.includes('"isInlinePlaybackNoAd"')) return null;
  if (!CONTEXT_RE.test(body)) return null;
  return body.replace(CONTEXT_RE, '"contentPlaybackContext":$1{"isInlinePlaybackNoAd":true,');
}

/** Player requests that accept the contentPlaybackContext flag. */
export function isYouTubePlayerRequestUrl(url: string): boolean {
  return /\/youtubei\/v1\/(?:player|get_watch)(?:[/?#]|$)/.test(url);
}

/** InnerTube responses that can carry ad metadata or Shorts ad entries. */
export function isYouTubePlayerResponseUrl(url: string): boolean {
  return /\/youtubei\/v1\/(?:player|get_watch|next|browse|search|playlist|reel)(?:[/?#]|$)/.test(url);
}
