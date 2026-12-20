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

test('new privacy controls have safe defaults and normalize correctly', () => {
  const defaults = createDefaultSettings();
  assert.equal(defaults.privacy.emailTracking, true);
  assert.equal(defaults.privacy.liveChat, false);
  assert.equal(defaults.privacy.consentManagers, false);
  assert.equal(defaults.gpc.enabled, false);

  const patched = mergeSettingsPatch(defaults, {
    privacy: { liveChat: true, consentManagers: true },
    gpc: { enabled: true },
  });
  assert.equal(patched.privacy.emailTracking, true);
  assert.equal(patched.privacy.liveChat, true);
  assert.equal(patched.privacy.consentManagers, true);
  assert.equal(patched.gpc.enabled, true);
  assert.equal(computeEffective(patched, 'example.com').gpc, true);
});

test('GPC is off on a paused site and with the master switch off', () => {
  const enabled = mergeSettingsPatch(createDefaultSettings(), {
    gpc: { enabled: true },
    siteOverrides: { 'paused.test': { enabled: false } },
  });
  assert.equal(computeEffective(enabled, 'paused.test').gpc, false);
  assert.equal(computeEffective(enabled, 'example.com').gpc, true);
  const masterOff = normalizeSettings({ ...createDefaultSettings(), enabled: false, gpc: { enabled: true } });
  assert.equal(computeEffective(masterOff, 'example.com').gpc, false);
});

test('master switch disables optional fingerprinting protection', () => {
  const settings = normalizeSettings({
    ...createDefaultSettings(),
    enabled: false,
    fingerprinting: { enabled: true },
  });
  assert.equal(computeEffective(settings, 'example.com').fingerprinting, false);
});
