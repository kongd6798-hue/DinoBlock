import test from 'node:test';
import assert from 'node:assert/strict';
import { YOUTUBE_SELECTORS } from '../../src/filtering/selectors';
import { generateStaticRuleSets, validateRuleSet } from '../../src/filtering/rules';
import { isYouTubeAdShowing, YOUTUBE_AD_PLAYBACK_RATE } from '../../src/content/youtube';

test('YouTube ad state and playback rate helpers are defined', () => {
  assert.equal(isYouTubeAdShowing({ contains: (token) => token === 'ad-showing' }), true);
  assert.equal(isYouTubeAdShowing({ contains: (token) => token === 'ad-interrupting' }), true);
  assert.equal(isYouTubeAdShowing({ contains: () => false }), false);
  assert.equal(YOUTUBE_AD_PLAYBACK_RATE, 16);
});

test('YouTube ad selectors cover player overlays and additional ad renderers', () => {
  for (const selector of [
    '.ytp-ad-player-overlay-instream-info',
    '.ytp-ad-overlay-slot',
    '.ytp-ad-module',
    'ytd-player-legacy-desktop-watch-ads-renderer',
    'ytd-video-masthead-ad-v3-renderer',
    'ytd-brand-video-shelf-renderer',
    'ytd-search-pyv-renderer',
  ]) {
    assert.ok(YOUTUBE_SELECTORS.includes(selector), `${selector} should be hidden on YouTube`);
  }
});

test('YouTube rules add ad endpoints and ad networks without blocking video delivery', () => {
  const sets = generateStaticRuleSets();
  const filters = sets.youtube.map((rule) => rule.condition.urlFilter);
  for (const urlFilter of [
    '||youtube.com/api/stats/delayplay',
    '||youtubei.googleapis.com/youtubei/v1/player/ad_break',
    '||googletagservices.com^',
    '||2mdn.net^',
  ]) {
    assert.ok(filters.includes(urlFilter), `${urlFilter} should be in the YouTube ruleset`);
  }
  for (const rule of sets.youtube) {
    assert.ok(rule.condition.initiatorDomains?.includes('youtube.com'), 'YouTube rules apply only to YouTube pages');
    assert.equal(rule.condition.urlFilter?.includes('googlevideo.com'), false, 'video delivery must stay unblocked');
    assert.equal(rule.condition.urlFilter?.includes('||s.youtube.com'), false, 'watch behavior must stay unblocked');
  }
  assert.ok(validateRuleSet(sets.youtube).ok, 'YouTube ruleset should pass validation');
});
