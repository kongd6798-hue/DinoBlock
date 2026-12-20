import test from 'node:test';
import assert from 'node:assert/strict';
import { isRejectLabel } from '../../src/content/cookies';
import { COOKIE_BUTTON_SELECTORS, COOKIE_CONTAINER_SELECTORS } from '../../src/filtering/selectors';

test('multilingual reject labels are recognized', () => {
  for (const label of [
    'Reject all',
    'Reject all cookies',
    'Decline all',
    'Only necessary',
    'Use necessary cookies only',
    'Alle ablehnen',
    'Alle Cookies ablehnen',
    'Nur notwendige Cookies',
    'Tout refuser',
    'Refuser tous les cookies',
    'Rechazar todo',
    'Rechazar todas las cookies',
    'Rejeitar tudo',
    'Alles weigeren',
    'Odrzuć wszystkie',
    'Rifiuta tutti',
    'Solo necessari',
    'Avvisa alla',
    'Hylkää kaikki',
    'Tümünü reddet',
    'I decline',
  ]) {
    assert.equal(isRejectLabel(label), true, `${label} should be a reject label`);
  }
});

test('accept and preference labels never match as reject', () => {
  for (const label of [
    'Accept all',
    'Accept cookies',
    'Allow all',
    'Manage preferences',
    'Cookies settings',
    'Save and accept',
    'Accetta tutti',
    'Alle akzeptieren',
    'Tout accepter',
  ]) {
    assert.equal(isRejectLabel(label), false, `${label} must not match`);
  }
});

test('common consent manager containers and buttons are covered', () => {
  for (const selector of ['#usercentrics-root', '#didomi-host', '#cc-main', '.cmplz-cookiebanner', '#iubenda-cs-banner']) {
    assert.ok(COOKIE_CONTAINER_SELECTORS.includes(selector), `${selector} should be a consent container`);
  }
  for (const selector of [
    'button[data-testid="uc-deny-all-button"]',
    '.didomi-continue-without-agreeing',
    '.cmplz-deny',
    '.cc-btn.cc-deny',
    '#tarteaucitronAllDenied2',
  ]) {
    assert.ok(COOKIE_BUTTON_SELECTORS.includes(selector), `${selector} should be a reject button`);
  }
});
