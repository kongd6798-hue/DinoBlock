import { emptyStats, statsTotal } from './defaults';
import { RULESET_CATEGORY, type StaticRulesetId, DYNAMIC_ID_RANGES } from '../filtering/rules';
import type { RuleCategory, Stats, StatCounter } from './types';

export { statsTotal };

export function sanitizeStats(raw: unknown): Stats {
  const out = emptyStats();
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return out;
  const record = raw as Record<string, unknown>;
  for (const key of Object.keys(out) as StatCounter[]) {
    const value = record[key];
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
      out[key] = Math.min(Math.floor(value), Number.MAX_SAFE_INTEGER);
    }
  }
  return out;
}

export function addStats(a: Stats, b: Partial<Stats>): Stats {
  const out: Stats = { ...a };
  for (const key of Object.keys(out) as StatCounter[]) {
    const value = b[key];
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
      out[key] = Math.min(out[key] + Math.floor(value), Number.MAX_SAFE_INTEGER);
    }
  }
  return out;
}

export interface ObservedEvent {
  ads?: number;
  trackers?: number;
  cookies?: number;
  distractions?: number;
  youtube?: number;
  cosmetic?: number;
}

/** Turn a matched DNR rule into stat increments. Unknown rules never change counters. */
export function eventForMatchedRule(
  rulesetId: string,
  ruleId: number,
  ruleMeta: Record<string, RuleCategory>,
): ObservedEvent | null {
  if (rulesetId !== '_dynamic') {
    if (!(rulesetId in RULESET_CATEGORY)) return null;
    const category = RULESET_CATEGORY[rulesetId as StaticRulesetId];
    if (category === 'ads') return { ads: 1 };
    if (category === 'trackers') return { trackers: 1 };
    if (category === 'youtube') return { ads: 1, youtube: 1 };
    if (category === 'distractions') return { distractions: 1 };
    return null;
  }
  const meta = ruleMeta[String(ruleId)];
  if (!meta) return null; // allow rules and unclassified dynamic rules are not counted
  if (meta === 'ads') return { ads: 1 };
  if (meta === 'trackers') return { trackers: 1 };
  if (meta === 'distractions') return { distractions: 1 };
  if (meta === 'youtube') return { ads: 1, youtube: 1 };
  return null;
}

export function isCountedDynamicRuleId(ruleId: number): boolean {
  return (
    (ruleId >= DYNAMIC_ID_RANGES.custom.start && ruleId <= DYNAMIC_ID_RANGES.custom.end) ||
    (ruleId >= DYNAMIC_ID_RANGES.subscription.start && ruleId <= DYNAMIC_ID_RANGES.subscription.end)
  );
}

/** Merge a content-script batch. Only positive finite integers are accepted. */
export function eventForContentBatch(batch: {
  ads?: unknown;
  youtube?: unknown;
  distractions?: unknown;
  cookies?: unknown;
}): ObservedEvent {
  const clean = (value: unknown): number => {
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return 0;
    return Math.min(Math.floor(value), 10_000);
  };
  const ads = clean(batch.ads);
  const youtube = Math.min(clean(batch.youtube), ads);
  return {
    ads,
    youtube,
    cosmetic: ads,
    distractions: clean(batch.distractions),
    cookies: clean(batch.cookies),
  };
}
