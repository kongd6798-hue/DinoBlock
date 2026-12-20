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

test('new protection controls have safe defaults and normalize site exceptions', () => {
  const defaults = createDefaultSettings();
  assert.equal(defaults.scriptlets.enabled, true);
  assert.equal(defaults.queryCleaning.enabled, false);
  assert.deepEqual(defaults.updates, { channel: 'stable', autoCheck: true });

  const patched = mergeSettingsPatch(defaults, {
    scriptlets: { enabled: false },
    queryCleaning: { enabled: true },
    updates: { channel: 'development', autoCheck: false },
    siteOverrides: { 'example.com': { scriptlets: false, queryCleaning: false } },
  });
  assert.equal(patched.scriptlets.enabled, false);
  assert.equal(patched.queryCleaning.enabled, true);
  assert.equal(patched.updates.channel, 'development');
  assert.equal(patched.updates.autoCheck, false);
  assert.deepEqual(patched.siteOverrides['example.com'], { scriptlets: false, queryCleaning: false });
  assert.deepEqual(sanitizeSiteOverride({ scriptlets: false, queryCleaning: false }), { scriptlets: false, queryCleaning: false });
});

test('master switch disables optional fingerprinting protection', () => {
  const settings = normalizeSettings({
    ...createDefaultSettings(),
    enabled: false,
    fingerprinting: { enabled: true },
  });
  assert.equal(computeEffective(settings, 'example.com').fingerprinting, false);
});
