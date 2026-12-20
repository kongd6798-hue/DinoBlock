import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultSettings } from '../../src/core/defaults';
import { mergeSettingsPatch } from '../../src/core/settings';
import { installPopupGuard, shouldBlockPopup } from '../../src/core/scriptlet-guard';
import { SCRIPTLET_SITES, scriptletRegistration } from '../../src/core/scriptlets';

const adHost = (host: string): boolean => host === 'popads.net' || host === 'adsterra.com';

test('popup guard blocks ad popunders and unactivated cross-site popups', () => {
  assert.equal(shouldBlockPopup('https://exe.io/abc', 'https://popads.net/x', true, adHost), true);
  assert.equal(shouldBlockPopup('https://exe.io/abc', 'https://adsterra.com/x', false, adHost), true);
  assert.equal(shouldBlockPopup('https://exe.io/abc', 'https://random.example/offer', false, adHost), true);
  assert.equal(shouldBlockPopup('https://exe.io/abc', 'https://random.example/offer', true, adHost), false);
});

test('popup guard preserves normal popups, login, OAuth, payment, and same-site links', () => {
  assert.equal(shouldBlockPopup('https://exe.io/abc', 'https://accounts.google.com/o/oauth2/auth', false, adHost), false);
  assert.equal(shouldBlockPopup('https://exe.io/abc', 'https://paypal.com/checkout', false, adHost), false);
  assert.equal(shouldBlockPopup('https://exe.io/abc', 'https://login.microsoftonline.com/common', false, adHost), false);
  assert.equal(shouldBlockPopup('https://exe.io/abc', 'https://exe.io/next', false, adHost), false);
  assert.equal(shouldBlockPopup('https://www.exe.io/abc', 'https://exe.io/next', false, adHost), false);
  assert.equal(shouldBlockPopup('https://exe.io/abc', 'about:blank', false, adHost), false);
  assert.equal(shouldBlockPopup('https://exe.io/abc', 'javascript:void(0)', true, adHost), false);
});

test('installed guard delegates allowed popups and restores the original function', () => {
  const calls: Array<{ url?: string | URL; target?: string; features?: string }> = [];
  const env = {
    currentUrl: () => 'https://exe.io/abc',
    userActive: () => true,
    open: (url?: string | URL, target?: string, features?: string) => {
      calls.push({ url, target, features });
      return { opened: true };
    },
    isAdHost: adHost,
  };
  const restore = installPopupGuard(env);

  assert.deepEqual(env.open('https://example.com/page', '_blank', 'noopener'), { opened: true });
  assert.equal(calls.length, 1);
  assert.equal(env.open('https://popads.net/popunder', '_blank'), null);
  assert.equal(calls.length, 1, 'ad popunder must not reach the original window.open');
  restore();
  assert.equal(calls.length, 1);
  env.open('https://popads.net/after-restore', '_blank');
  assert.equal(calls.length, 2, 'uninstall must restore original behavior');
});

test('scriptlet registrations are narrow, exact HTTPS hosts, and honor opt-outs', () => {
  const defaults = createDefaultSettings();
  assert.equal(defaults.scriptlets.enabled, true);
  const registration = scriptletRegistration(defaults);
  assert.equal(registration.hosts.length, SCRIPTLET_SITES.length * 2);
  assert.ok(registration.matches.every((pattern) => /^https:\/\/(?:www\.)?[a-z0-9.-]+\/\*$/.test(pattern)));
  assert.ok(registration.matches.includes('https://exe.io/*'));
  assert.ok(registration.matches.includes('https://www.exe.io/*'));

  const disabled = mergeSettingsPatch(defaults, { scriptlets: { enabled: false } });
  assert.deepEqual(scriptletRegistration(disabled), { matches: [], hosts: [] });

  const siteOff = mergeSettingsPatch(defaults, { siteOverrides: { 'exe.io': { scriptlets: false } } });
  assert.ok(!scriptletRegistration(siteOff).matches.includes('https://exe.io/*'));
  assert.ok(!scriptletRegistration(siteOff).matches.includes('https://www.exe.io/*'));
  assert.ok(scriptletRegistration(siteOff).matches.includes('https://shrinkme.io/*'));

  // Site overrides normalize www.example.com to example.com, so one entry covers both hosts.
  const wwwOff = mergeSettingsPatch(defaults, { siteOverrides: { 'www.exe.io': { scriptlets: false } } });
  assert.ok(!scriptletRegistration(wwwOff).matches.includes('https://exe.io/*'));
  assert.ok(!scriptletRegistration(wwwOff).matches.includes('https://www.exe.io/*'));
  assert.ok(scriptletRegistration(wwwOff).matches.includes('https://shrinkme.io/*'));

  const sitePaused = mergeSettingsPatch(defaults, { siteOverrides: { 'exe.io': { enabled: false } } });
  assert.ok(!scriptletRegistration(sitePaused).matches.includes('https://exe.io/*'));

  const masterOff = mergeSettingsPatch(defaults, { enabled: false });
  assert.deepEqual(scriptletRegistration(masterOff), { matches: [], hosts: [] });
});
