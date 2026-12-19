import test from 'node:test';
import assert from 'node:assert/strict';
import { AD_SELECTORS } from '../../src/filtering/selectors';
import { FILTER_DATA } from '../../src/filtering/domains';
import { buildDynamicRules, generateStaticRuleSets } from '../../src/filtering/rules';
import { createDefaultSettings } from '../../src/core/defaults';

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

test('confirmed benchmark tracker and ad domains are covered across categories', () => {
  const adDomains = FILTER_DATA.ads.map((entry) => entry.domain);
  for (const domain of [
    'adtago.s3.amazonaws.com',
    'ads30.adcolony.com',
    'ads.youtube.com',
    'ads-api.tiktok.com',
    'ads-api.twitter.com',
    'ads.pinterest.com',
    'ads.linkedin.com',
    'ads.yahoo.com',
    'samsungads.com',
    'iadsdk.apple.com',
    'auction.unityads.unity3d.com',
    'adfox.yandex.ru',
    'adsfs.oppomobile.com',
    'bdapi-ads.realmemobile.com',
    'api.ad.xiaomi.com',
  ]) {
    assert.ok(adDomains.includes(domain), `${domain} should be in ad rules`);
  }

  const privacyDomains = FILTER_DATA.privacy.map((entry) => entry.domain);
  for (const domain of [
    'click.googleanalytics.com',
    'upload.luckyorange.net',
    'freshmarketer.com',
    'stats.wp.com',
    'notify.bugsnag.com',
    'app.getsentry.com',
    'analytics.pointdrive.linkedin.com',
    'events.reddit.com',
    'analytics-sg.tiktok.com',
    'log.pinterest.com',
    'analytics.yahoo.com',
    'metrika.yandex.ru',
    'iot-logser.realme.com',
    'data.mistat.xiaomi.com',
    'metrics.data.hicloud.com',
    'click.oneplus.cn',
    'smetrics.samsung.com',
    'metrics.icloud.com',
  ]) {
    assert.ok(privacyDomains.includes(domain), `${domain} should be in privacy rules`);
  }
});

test('generic ad script path rules use precise regex filters', () => {
  const sets = generateStaticRuleSets();
  const regexRules = sets.ads.filter((rule) => rule.condition.regexFilter);
  assert.equal(regexRules.length, 2);
  for (const rule of regexRules) {
    assert.deepEqual(rule.condition.resourceTypes, ['script']);
    assert.equal(rule.condition.urlFilter, undefined);
  }
  const patterns = regexRules.map((rule) => new RegExp(rule.condition.regexFilter!, 'i'));
  assert.ok(patterns.some((pattern) => pattern.test('https://adblock.turtlecute.org/js/widget/ads.js')));
  assert.ok(patterns.some((pattern) => pattern.test('https://example.test/pagead.js?v=1')));
  assert.ok(patterns.every((pattern) => !pattern.test('https://example.test/downloads.js')));
  assert.ok(patterns.every((pattern) => !pattern.test('https://example.test/assets/loads.js')));
});

test('site ad exceptions also cover regex script rules', () => {
  const settings = createDefaultSettings();
  settings.siteOverrides['example.test'] = { ads: false };
  const dynamic = buildDynamicRules({ settings, subscriptionCache: {} });
  const regexAllow = dynamic.rules.find(
    (rule) =>
      rule.action.type === 'allow' &&
      rule.condition.initiatorDomains?.includes('example.test') &&
      typeof rule.condition.regexFilter === 'string',
  );
  assert.ok(regexAllow, 'site exception should allow the regex script rules');
});
