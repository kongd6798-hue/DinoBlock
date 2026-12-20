import raw from './data/domains.json';
import { domainMatches } from '../core/domain';
import type { FilterData, FilterEntry, SiteOverride } from '../core/types';

export const FILTER_DATA = raw as unknown as FilterData;

export type FilterCategory = 'ads' | 'popups' | 'privacy' | 'email' | 'livechat' | 'consent' | 'youtube';
type Category = FilterCategory;

export function entriesFor(category: Category): FilterEntry[] {
  return FILTER_DATA[category];
}

export function urlFilterFor(entry: FilterEntry): string {
  if (entry.urlFilter) return entry.urlFilter;
  if (!entry.domain) return '*';
  return entry.path ? `||${entry.domain}${entry.path}` : `||${entry.domain}^`;
}

/** Return the DNR URL condition for one curated entry. */
export function filterConditionFor(entry: FilterEntry): { urlFilter?: string; regexFilter?: string } {
  if (entry.regexFilter) return { regexFilter: entry.regexFilter };
  return { urlFilter: urlFilterFor(entry) };
}

/** Return the network categories disabled for a site override. */
export function disabledNetworkCategories(override: SiteOverride): FilterCategory[] {
  const disabled: FilterCategory[] = [];
  if (override.ads === false) {
    disabled.push('ads', 'popups');
  }
  if (override.privacy === false) disabled.push('privacy', 'email', 'livechat', 'consent');
  if (override.youtube === false) disabled.push('youtube');
  return disabled;
}

/** Site-specific content modules use the same domain matching rule as network overrides. */
export function isHostInEntries(host: string, entries: FilterEntry[]): boolean {
  return entries.some((entry) => entry.domain !== undefined && domainMatches(host, entry.domain));
}
