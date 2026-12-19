import test from 'node:test';
import assert from 'node:assert/strict';
import { AD_SELECTORS } from '../../src/filtering/selectors';
import { FILTER_DATA } from '../../src/filtering/domains';

test('benchmark cosmetic ad boxes are covered', () => {
  for (const selector of ['.adsbox', '.pub_300x250', '.text-ad', '#ad']) {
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
});
