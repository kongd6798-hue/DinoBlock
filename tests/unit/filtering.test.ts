import test from 'node:test';
import assert from 'node:assert/strict';
import { AD_SELECTORS } from '../../src/filtering/selectors';
import { FILTER_DATA } from '../../src/filtering/domains';
import { generateStaticRuleSets } from '../../src/filtering/rules';

test('benchmark cosmetic ad boxes are covered', () => {
  for (const selector of ['.adsbox', '.pub_300x250', '.text-ad', '#ad']) {
    assert.ok(AD_SELECTORS.includes(selector), `${selector} should be hidden`);
  }
});

test('video, sticky, and affiliate cosmetic ad containers are covered', () => {
  for (const selector of [
    '.video-ad-container',
    '.player-ad-wrapper',
    '.ad-video-slot',
    '.ima-ad-container',
    '.sticky-ad-container',
    '.anchor-ad',
    '.sticky-footer-ad',
    '.bottom-ad-unit',
    '.affiliate-ad',
    '.affiliate-link-container',
    '.partner-links',
    '.sponsored-links',
  ]) {
    assert.ok(AD_SELECTORS.includes(selector), `${selector} should be hidden`);
  }
});

test('benchmark browser tracker domains are covered', () => {
  const privacyDomains = FILTER_DATA.privacy.map((entry) => entry.domain);
  for (const domain of [
    'cdn.mxpnl.com',
    'static.cloudflareinsights.com',
    's.pinimg.com',
    'www.redditstatic.com',
    'browser.sentry-cdn.com',
    'cdn.logrocket.io',
    'www.datadoghq-browser-agent.com',
  ]) {
    assert.ok(privacyDomains.includes(domain), `${domain} should be in privacy rules`);
  }
  const adDomains = FILTER_DATA.ads.map((entry) => entry.domain);
  assert.ok(adDomains.includes('an.yandex.ru'), 'an.yandex.ru should be in ad rules');
  assert.ok(FILTER_DATA.privacy.some((entry) => entry.domain === 'openfpcdn.io'), 'FingerprintJS CDN should be in privacy rules');
});

test('privacy rules include targeted beacon and analytics path rules', () => {
  const sets = generateStaticRuleSets();
  const collect = sets.privacy.find((rule) => rule.condition.urlFilter === '/analytics/collect');
  assert.ok(collect, '/analytics/collect should be in privacy rules');
  assert.equal(collect.action.type, 'block');
  assert.equal(collect.condition.domainType, 'thirdParty');
  assert.ok(collect.condition.resourceTypes?.includes('ping'));
  assert.ok(collect.condition.resourceTypes?.includes('xmlhttprequest'));
  assert.ok(collect.condition.resourceTypes?.includes('image'));

  const matomoJs = sets.privacy.find((rule) => rule.condition.urlFilter === '/matomo.js');
  assert.ok(matomoJs, '/matomo.js should be in privacy rules');
  assert.deepEqual(matomoJs.condition.resourceTypes, ['script']);
  assert.equal(matomoJs.condition.domainType, 'thirdParty');

  const matomoPhp = sets.privacy.find((rule) => rule.condition.urlFilter === '/matomo.php');
  assert.ok(matomoPhp, '/matomo.php should be in privacy rules');
  assert.ok(matomoPhp.condition.resourceTypes?.includes('ping'));
});
