import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultSettings } from '../../src/core/defaults';
import { normalizeSettings, mergeSettingsPatch, sanitizeSiteOverride } from '../../src/core/settings';
import { computeEffective } from '../../src/content/state';

test('fingerprinting protection is disabled by default', () => {
  const settings = createDefaultSettings();
  assert.equal(settings.fingerprinting.enabled, false);
});

test('fingerprinting protection can be enabled and disabled per site', () => {
  const base = createDefaultSettings();
  const enabled = normalizeSettings({ ...base, fingerprinting: { enabled: true } });
  assert.equal(enabled.fingerprinting.enabled, true);

  const effective = computeEffective(enabled, 'example.com');
  assert.equal(effective.fingerprinting, true);

  const patched = mergeSettingsPatch(enabled, {
    siteOverrides: { 'example.com': { fingerprinting: false } },
  });
  assert.equal(computeEffective(patched, 'example.com').fingerprinting, false);
  assert.equal(computeEffective(patched, 'unrelated.test').fingerprinting, true);
  assert.deepEqual(sanitizeSiteOverride({ fingerprinting: false }), { fingerprinting: false });
});

test('master switch disables optional fingerprinting protection', () => {
  const settings = normalizeSettings({
    ...createDefaultSettings(),
    enabled: false,
    fingerprinting: { enabled: true },
  });
  assert.equal(computeEffective(settings, 'example.com').fingerprinting, false);
});
