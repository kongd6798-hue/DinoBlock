import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultSettings } from '../../src/core/defaults';
import { mergeSettingsPatch } from '../../src/core/settings';
import {
  REMOVABLE_TRACKING_PARAMS,
  trackingParamUrlFilters,
} from '../../src/core/query-cleaning';
import { buildDynamicRules, DYNAMIC_ID_RANGES, validateRuleSet } from '../../src/filtering/rules';

test('tracking parameter allowlist is reviewed and excludes login, checkout, and navigation keys', () => {
  for (const key of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'fbclid', 'gclid', 'msclkid']) {
    assert.ok((REMOVABLE_TRACKING_PARAMS as readonly string[]).includes(key), `${key} should be removable`);
  }
  for (const key of ['session', 'token', 'code', 'state', 'redirect', 'return', 'next', 'cart', 'checkout', 'order', 'aff', 'affiliate', 'ref', 'X-Amz-Signature', 'sig', 'expires']) {
    assert.ok(!(REMOVABLE_TRACKING_PARAMS as readonly string[]).includes(key), `${key} must be preserved`);
  }
});

test('query cleaning is off by default and adds validated main-frame redirect rules when enabled', () => {
  const defaults = createDefaultSettings();
  assert.equal(defaults.queryCleaning.enabled, false);
  const off = buildDynamicRules({ settings: defaults, subscriptionCache: {} });
  assert.equal(off.rules.some((rule) => rule.action.type === 'redirect'), false);

  const enabled = mergeSettingsPatch(defaults, { queryCleaning: { enabled: true } });
  const built = buildDynamicRules({ settings: enabled, subscriptionCache: {} });
  const redirects = built.rules.filter((rule) => rule.action.type === 'redirect');
  assert.equal(redirects.length, REMOVABLE_TRACKING_PARAMS.length * 2);
  assert.equal(trackingParamUrlFilters().length, redirects.length);
  assert.ok(validateRuleSet(built.rules, { maxRules: 30_000 }).ok);
  for (const rule of redirects) {
    assert.ok(rule.id >= DYNAMIC_ID_RANGES.queryCleaning.start && rule.id <= DYNAMIC_ID_RANGES.queryCleaning.end);
    assert.deepEqual(rule.condition.resourceTypes, ['main_frame']);
    assert.match(rule.condition.urlFilter ?? '', /^[?&][a-z0-9_-]+=$/i);
    assert.ok(rule.action.redirect?.transform?.queryTransform?.removeParams?.includes('utm_source'));
    assert.ok(rule.action.redirect?.transform?.queryTransform?.removeParams?.includes('fbclid'));
    assert.ok(rule.action.redirect?.transform?.queryTransform?.removeParams?.includes('gclid'));
  }
  const filters = redirects.map((rule) => rule.condition.urlFilter);
  assert.ok(filters.includes('?utm_source='));
  assert.ok(filters.includes('&utm_source='));
  assert.ok(filters.includes('?fbclid='));
  assert.ok(filters.includes('&gclid='));
});

test('query cleaning honors site exceptions, paused sites, and the master switch', () => {
  const enabled = mergeSettingsPatch(createDefaultSettings(), {
    queryCleaning: { enabled: true },
    siteOverrides: {
      'example.com': { queryCleaning: false },
      'paused.test': { enabled: false },
    },
  });
  const built = buildDynamicRules({ settings: enabled, subscriptionCache: {} });
  const redirects = built.rules.filter((rule) => rule.action.type === 'redirect');
  assert.ok(redirects.length > 0);
  for (const rule of redirects) {
    assert.deepEqual([...(rule.condition.excludedRequestDomains ?? [])].sort(), ['example.com', 'paused.test']);
  }
  assert.ok(validateRuleSet(built.rules, { maxRules: 30_000 }).ok);

  const masterOff = mergeSettingsPatch(enabled, { enabled: false });
  assert.equal(buildDynamicRules({ settings: masterOff, subscriptionCache: {} }).rules.length, 0);
});
