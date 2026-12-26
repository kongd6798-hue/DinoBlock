import { domainMatches, findSiteOverrideKey } from '../core/domain';
import type { CookieMode, Settings } from '../core/types';
import { DISTRACTION_GROUPS } from '../filtering/selectors';

export interface EffectiveState {
  host: string;
  siteEnabled: boolean;
  ads: boolean;
  adsDisplay: boolean;
  adsPopups: boolean;
  adsSponsored: boolean;
  youtube: boolean;
  youtubeBlockRequests: boolean;
  youtubeHide: boolean;
  youtubeSkip: boolean;
  cookieMode: CookieMode;
  distractions: boolean;
  distractionCategories: Record<string, boolean>;
  privacy: boolean;
  fingerprinting: boolean;
  gpc: boolean;
  detectionResistance: boolean;
  referrerTrim: boolean;
}

export function isYouTubeHost(host: string): boolean {
  return (
    domainMatches(host, 'youtube.com') ||
    domainMatches(host, 'youtu.be') ||
    domainMatches(host, 'youtube-nocookie.com')
  );
}

export function computeEffective(settings: Settings, host: string): EffectiveState {
  const key = findSiteOverrideKey(host, settings.siteOverrides);
  const override = key ? settings.siteOverrides[key] : undefined;
  const siteEnabled = settings.enabled && override?.enabled !== false;

  const ads = siteEnabled && settings.ads.enabled && override?.ads !== false;
  const youtube = siteEnabled && settings.youtube.enabled && override?.youtube !== false && isYouTubeHost(host);
  const distractions = siteEnabled && settings.distractions.enabled && override?.distractions !== false;
  const cookieMode: CookieMode =
    siteEnabled && override?.cookies !== false && settings.cookies.mode === 'auto'
      ? 'auto'
      : 'disabled';

  const distractionCategories: Record<string, boolean> = {};
  for (const category of Object.keys(DISTRACTION_GROUPS)) {
    distractionCategories[category] =
      distractions && Boolean(settings.distractions[category as keyof Settings['distractions']]);
  }

  return {
    host,
    siteEnabled,
    ads,
    adsDisplay: ads && settings.ads.categories.display,
    adsPopups: ads && settings.ads.categories.popups,
    adsSponsored: ads && settings.ads.categories.sponsored,
    youtube,
    youtubeBlockRequests: youtube && settings.youtube.blockAdRequests,
    youtubeHide: youtube && settings.youtube.hideAdSlots,
    youtubeSkip: youtube && settings.youtube.autoSkip,
    cookieMode,
    distractions,
    distractionCategories,
    privacy: siteEnabled && settings.privacy.enabled && override?.privacy !== false,
    fingerprinting:
      siteEnabled && settings.fingerprinting.enabled && override?.fingerprinting !== false,
    gpc: siteEnabled && settings.gpc.enabled,
    detectionResistance:
      siteEnabled &&
      settings.detectionResistance.enabled &&
      override?.detectionResistance !== false,
    referrerTrim: siteEnabled && settings.referrer.trimCrossSite && override?.referrer !== false,
  };
}
