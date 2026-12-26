import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultSettings } from '../../src/core/defaults';
import { mergeSettingsPatch, normalizeSettings, sanitizeSiteOverride } from '../../src/core/settings';
import { computeEffective } from '../../src/content/state';
import {
  DETECTION_BAIT_SELECTORS,
  DETECTION_FAKE_HEIGHT,
  DETECTION_FAKE_STYLE,
  DETECTION_FAKE_WIDTH,
  isDetectionBait,
} from '../../src/core/detection';
import {
  DYNAMIC_ID_RANGES,
  buildDynamicRules,
  validateDnrRule,
  validateRuleSet,
} from '../../src/filtering/rules';

test('detection bait list covers common probes and ignores normal elements', () => {
  assert.ok(DETECTION_BAIT_SELECTORS.includes('.adsbox'));
  assert.ok(DETECTION_BAIT_SELECTORS.includes('.pub_300x250'));
  assert.ok(DETECTION_BAIT_SELECTORS.includes('#ad-banner'));
  for (const selector of [
    '.ad-slot',
    '.ad-unit',
    '.adbox-300x250',
    '.adbox-468x60',
    '.ad300x250',
    '.ad-widget',
    '#ad7280',
    '#ad-placement',
  ]) {
    assert.ok(DETECTION_BAIT_SELECTORS.includes(selector), `missing bait selector ${selector}`);
  }
  assert.equal(isDetectionBait({ matches: (selector) => selector.includes('.adsbox') }), true);
  assert.equal(isDetectionBait({ matches: () => false }), false);
  assert.equal(isDetectionBait(null), false);
  assert.equal(isDetectionBait({ matches: () => { throw new Error('bad selector'); } }), false);
  assert.equal(DETECTION_FAKE_WIDTH, 300);
  assert.equal(DETECTION_FAKE_HEIGHT, 250);
  assert.equal(DETECTION_FAKE_STYLE.display, 'block');
  assert.equal(DETECTION_FAKE_STYLE.visibility, 'visible');
});

test('detection resistance and referrer trimming have safe defaults and site exceptions', () => {
  const defaults = createDefaultSettings();
  assert.equal(defaults.detectionResistance.enabled, true);
  assert.equal(defaults.referrer.trimCrossSite, false);

  const patched = mergeSettingsPatch(defaults, {
    detectionResistance: { enabled: false },
    referrer: { trimCrossSite: true },
    siteOverrides: { 'example.com': { detectionResistance: false, referrer: false } },
  });
  assert.equal(patched.detectionResistance.enabled, false);
  assert.equal(patched.referrer.trimCrossSite, true);
  assert.deepEqual(patched.siteOverrides['example.com'], {
    detectionResistance: false,
    referrer: false,
  });
  assert.deepEqual(sanitizeSiteOverride({ detectionResistance: false, referrer: false }), {
    detectionResistance: false,
    referrer: false,
  });

  const enabled = mergeSettingsPatch(createDefaultSettings(), {
    siteOverrides: {
      'no-detect.test': { detectionResistance: false },
      'no-referrer.test': { referrer: false },
      'paused.test': { enabled: false },
    },
  });
  assert.equal(computeEffective(enabled, 'example.com').detectionResistance, true);
  assert.equal(computeEffective(enabled, 'example.com').referrerTrim, false);
  assert.equal(computeEffective(enabled, 'no-detect.test').detectionResistance, false);
  assert.equal(computeEffective(enabled, 'no-referrer.test').referrerTrim, false);

  const withRef = mergeSettingsPatch(enabled, { referrer: { trimCrossSite: true } });
  assert.equal(computeEffective(withRef, 'example.com').referrerTrim, true);
  assert.equal(computeEffective(withRef, 'no-referrer.test').referrerTrim, false);
  assert.equal(computeEffective(withRef, 'paused.test').referrerTrim, false);

  const masterOff = normalizeSettings({
    ...withRef,
    enabled: false,
    detectionResistance: { enabled: true },
  });
  assert.equal(computeEffective(masterOff, 'example.com').detectionResistance, false);
  assert.equal(computeEffective(masterOff, 'example.com').referrerTrim, false);
});

test('cross-site referrer trimming creates one narrow rule only when enabled', () => {
  const defaults = createDefaultSettings();
  const off = buildDynamicRules({ settings: defaults, subscriptionCache: {} });
  assert.equal(
    off.rules.some((rule) => rule.id === DYNAMIC_ID_RANGES.referrer.start),
    false,
  );

  const enabled = mergeSettingsPatch(defaults, {
    referrer: { trimCrossSite: true },
    siteOverrides: {
      'keep.test': { referrer: false },
      'paused.test': { enabled: false },
    },
  });
  const built = buildDynamicRules({ settings: enabled, subscriptionCache: {} });
  const rule = built.rules.find((candidate) => candidate.id === DYNAMIC_ID_RANGES.referrer.start);
  assert.ok(rule, 'referrer rule should exist');
  assert.equal(rule.action.type, 'modifyHeaders');
  assert.deepEqual(rule.action.requestHeaders, [{ header: 'Referer', operation: 'remove' }]);
  assert.equal(rule.condition.domainType, 'thirdParty');
  assert.equal(rule.condition.resourceTypes?.includes('main_frame'), false);
  assert.deepEqual(rule.condition.excludedInitiatorDomains, ['keep.test', 'paused.test']);
  assert.deepEqual(validateDnrRule(rule), []);
  assert.ok(validateRuleSet(built.rules).ok);

  const noExceptions = buildDynamicRules({
    settings: mergeSettingsPatch(defaults, { referrer: { trimCrossSite: true } }),
    subscriptionCache: {},
  });
  const plain = noExceptions.rules.find(
    (candidate) => candidate.id === DYNAMIC_ID_RANGES.referrer.start,
  );
  assert.equal(plain?.condition.excludedInitiatorDomains, undefined);
});

test('rule validation allows header removal without a value and still requires set values', () => {
  const base = {
    id: 1,
    priority: 1,
    condition: { urlFilter: '*', resourceTypes: ['image'] },
  };
  assert.deepEqual(
    validateDnrRule({
      ...base,
      action: { type: 'modifyHeaders', requestHeaders: [{ header: 'Referer', operation: 'remove' }] },
    }),
    [],
  );
  assert.ok(
    validateDnrRule({
      ...base,
      action: { type: 'modifyHeaders', requestHeaders: [{ header: 'Referer', operation: 'set' }] },
    }).length > 0,
  );
});
