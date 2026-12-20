import test from 'node:test';
import assert from 'node:assert/strict';
import { AD_SELECTORS } from '../../src/filtering/selectors';
import { FILTER_DATA } from '../../src/filtering/domains';
import { buildDynamicRules, enabledStaticRulesets, generateStaticRuleSets, validateRuleSet } from '../../src/filtering/rules';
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

test('new benchmark categories are covered by bundled rules', () => {
  const adDomains = FILTER_DATA.ads.map((entry) => entry.domain);
  for (const domain of [
    'applovin.com',
    'vungle.com',
    'inmobi.com',
    'indexexchange.com',
    'stackadapt.com',
    'pangleglobal.com',
    'dai.google.com',
    'g.jwpsrv.com',
    'fwmrm.net',
    'ads-api.x.com',
    'ads.vk.com',
  ]) {
    assert.ok(adDomains.includes(domain), `${domain} should be in ad rules`);
  }
  const privacyDomains = FILTER_DATA.privacy.map((entry) => entry.domain);
  for (const domain of [
    'posthog.com',
    'snowplowanalytics.com',
    'fpjs.io',
    'crwdcntrl.net',
    'ingest.sentry.io',
    'browser-intake-datadoghq.com',
    'coinimp.com',
    'graph.facebook.com',
    'pixel.quora.com',
    'ad.mail.ru',
    'dynamicyield.com',
    'launchdarkly.com',
    'anrdoezrs.net',
    'linksynergy.com',
    'awin1.com',
    'skimresources.com',
    'viglink.com',
    'telemetry.microsoft.com',
    'logs.roku.com',
    'ads-api.vivo.com',
    'firebase-settings.crashlytics.com',
  ]) {
    assert.ok(privacyDomains.includes(domain), `${domain} should be in privacy rules`);
  }
  for (const domain of ['list-manage.com', 'track.hubspot.com', 'a.klaviyo.com', 'customer.io']) {
    assert.ok(FILTER_DATA.email.some((entry) => entry.domain === domain), `${domain} should be in email rules`);
  }
  assert.ok(FILTER_DATA.livechat.some((entry) => entry.domain === 'widget.intercom.io'));
  assert.ok(FILTER_DATA.consent.some((entry) => entry.domain === 'cdn.cookielaw.org'));
});

test('popup ad rules also cover subresource requests', () => {
  const sets = generateStaticRuleSets();
  const rule = sets.popups.find((item) => item.condition.urlFilter === '||popads.net^');
  assert.ok(rule, 'popads.net should have a popup rule');
  assert.ok(rule.condition.resourceTypes?.includes('main_frame'));
  assert.ok(rule.condition.resourceTypes?.includes('script'));
  assert.ok(rule.condition.resourceTypes?.includes('xmlhttprequest'));
  assert.ok(rule.condition.resourceTypes?.includes('image'));
});

test('third-party-only host rules stay first-party on their own sites', () => {
  const sets = generateStaticRuleSets();
  for (const domain of ['graph.facebook.com', 'graph.instagram.com', 'i.instagram.com', 'widgets.pinterest.com']) {
    const rule = sets.privacy.find((item) => item.condition.urlFilter === `||${domain}^`);
    assert.ok(rule, `${domain} should have a rule`);
    assert.equal(rule.condition.domainType, 'thirdParty');
  }
});

test('optional email, live chat, consent, and GPC settings control their rules', () => {
  const defaults = createDefaultSettings();
  assert.deepEqual(enabledStaticRulesets(defaults).sort(), ['ads', 'email', 'popups', 'privacy', 'youtube']);
  assert.equal(defaults.privacy.emailTracking, true);
  assert.equal(defaults.privacy.liveChat, false);
  assert.equal(defaults.privacy.consentManagers, false);
  assert.equal(defaults.gpc.enabled, false);

  const strict = {
    ...defaults,
    privacy: { ...defaults.privacy, liveChat: true, consentManagers: true },
    gpc: { enabled: true },
  };
  assert.deepEqual(enabledStaticRulesets(strict).sort(), [
    'ads',
    'consent',
    'email',
    'livechat',
    'popups',
    'privacy',
    'youtube',
  ]);

  const dynamic = buildDynamicRules({ settings: strict, subscriptionCache: {} });
  const gpcRule = dynamic.rules.find((rule) => rule.action.type === 'modifyHeaders');
  assert.ok(gpcRule, 'GPC should add a header rule');
  assert.deepEqual(gpcRule.action.requestHeaders, [{ header: 'Sec-GPC', operation: 'set', value: '1' }]);
  assert.ok(gpcRule.condition.resourceTypes?.includes('main_frame'));
  assert.ok(validateRuleSet([gpcRule]).ok, 'GPC rule should pass validation');
});

test('privacy site exceptions cover email, live chat, and consent rulesets', () => {
  const settings = createDefaultSettings();
  settings.privacy = { ...settings.privacy, liveChat: true, consentManagers: true };
  settings.siteOverrides['example.test'] = { privacy: false };
  const dynamic = buildDynamicRules({ settings, subscriptionCache: {} });
  for (const urlFilter of ['||widget.intercom.io^', '||cdn.cookielaw.org^', '||track.hubspot.com^']) {
    const allow = dynamic.rules.find(
      (rule) =>
        rule.action.type === 'allow' &&
        rule.condition.initiatorDomains?.includes('example.test') &&
        rule.condition.urlFilter === urlFilter,
    );
    assert.ok(allow, `site privacy exception should cover ${urlFilter}`);
  }
});

test('EFF simulator, error-monitoring, and ad-creative rules are present and narrow', () => {
  const privacyDomains = FILTER_DATA.privacy.map((entry) => entry.domain);
  for (const domain of ['trackersimulator.org', 'eviltracker.net', 'do-not-tracker.org', 'js.sentry-cdn.com', 'd2wy8f7a9ursnm.cloudfront.net']) {
    assert.ok(privacyDomains.includes(domain), `${domain} should be in privacy rules`);
  }
  const sets = generateStaticRuleSets();
  for (const domain of ['trackersimulator.org', 'eviltracker.net', 'do-not-tracker.org']) {
    const rule = sets.privacy.find((item) => item.condition.urlFilter === `||${domain}^`);
    assert.ok(rule, `${domain} should have a rule`);
    assert.ok(rule.condition.resourceTypes?.includes('sub_frame'), 'tracker simulator iframes should be blocked');
  }
  const banner = sets.ads.find((item) => item.condition.urlFilter === '/banners/pr_advertising_ads_banner.');
  assert.ok(banner, 'the benchmark ad creative path should have a narrow rule');
  assert.deepEqual(banner.condition.resourceTypes, ['image', 'object', 'other']);
  assert.equal(banner.condition.resourceTypes?.includes('script'), false);
  assert.equal(banner.condition.resourceTypes?.includes('main_frame'), false);
});

test('affiliate hosts stay subresource-only so product links keep working', () => {
  const sets = generateStaticRuleSets();
  for (const domain of ['anrdoezrs.net', 'awin1.com', 'skimresources.com', 'viglink.com', 'shareasale.com', 'linksynergy.com']) {
    const rule = sets.privacy.find((item) => item.condition.urlFilter === `||${domain}^`);
    assert.ok(rule, `${domain} should have a rule`);
    assert.equal(rule.condition.resourceTypes?.includes('main_frame'), false, `${domain} must not block product navigation`);
    assert.ok(rule.condition.resourceTypes?.includes('image'));
  }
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
