import test from 'node:test';
import assert from 'node:assert/strict';
import { YOUTUBE_SELECTORS } from '../../src/filtering/selectors';
import { generateStaticRuleSets, validateRuleSet } from '../../src/filtering/rules';
import { isYouTubeAdShowing } from '../../src/content/youtube';
import {
  addInlinePlaybackNoAd,
  isYouTubePlayerRequestUrl,
  isYouTubePlayerResponseUrl,
  pruneYouTubeAdFields,
} from '../../src/core/youtube-prune';

test('YouTube ad state helper only matches ad player classes', () => {
  assert.equal(isYouTubeAdShowing({ contains: (token) => token === 'ad-showing' }), true);
  assert.equal(isYouTubeAdShowing({ contains: (token) => token === 'ad-interrupting' }), true);
  assert.equal(isYouTubeAdShowing({ contains: () => false }), false);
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

test('YouTube ad metadata is pruned without touching normal video data', () => {
  const inline = {
    adPlacements: [{ id: 'ad' }],
    playerAds: [{ id: 'ad' }],
    adSlots: [{ id: 'ad' }],
    adBreakHeartbeatParams: 'heartbeat',
    videoDetails: { videoId: 'abc' },
    streamingData: { adaptiveFormats: [1, 2] },
  };
  assert.equal(pruneYouTubeAdFields(inline), true);
  assert.deepEqual(Object.keys(inline).sort(), ['streamingData', 'videoDetails']);
  assert.equal(pruneYouTubeAdFields(inline), false, 'second pass changes nothing');

  const wrapped = {
    playerResponse: { adPlacements: [{ id: 'ad' }], videoDetails: { videoId: 'def' } },
    response: { playerResponse: { playerAds: [{ id: 'ad' }], adSlots: [{ id: 'ad' }] } },
  };
  assert.equal(pruneYouTubeAdFields(wrapped), true);
  assert.deepEqual(wrapped.playerResponse, { videoDetails: { videoId: 'def' } });

  const prefetch = {
    endpoint: { watchEndpoint: { unserializedPrefetchData: { playerResponse: { adSlots: [{}], playerAds: [{}] } } } },
  };
  assert.equal(pruneYouTubeAdFields(prefetch), true);
  assert.deepEqual(prefetch.endpoint.watchEndpoint.unserializedPrefetchData.playerResponse, {});
});

test('YouTube Shorts ad entries are removed and normal entries stay', () => {
  const response = {
    entries: [
      { command: { reelWatchEndpoint: { videoId: 'normal', adClientParams: { isAd: false } } } },
      { command: { reelWatchEndpoint: { videoId: 'ad', adClientParams: { isAd: true } } } },
      { command: { reelWatchEndpoint: { videoId: 'normal-2' } } },
    ],
  };
  assert.equal(pruneYouTubeAdFields(response), true);
  assert.deepEqual(
    response.entries.map((entry) => entry.command.reelWatchEndpoint.videoId),
    ['normal', 'normal-2'],
  );
});

test('player requests get isInlinePlaybackNoAd only when valid and not already set', () => {
  const request = '{"context":{"client":{"clientName":"WEB"}},"playbackContext":{"contentPlaybackContext":{"html5Preference":"HTML5_PREF_WANTS"}}}';
  const modified = addInlinePlaybackNoAd(request);
  assert.ok(modified);
  assert.equal(JSON.parse(modified).playbackContext.contentPlaybackContext.isInlinePlaybackNoAd, true);
  assert.equal(JSON.parse(modified).playbackContext.contentPlaybackContext.html5Preference, 'HTML5_PREF_WANTS');
  assert.equal(addInlinePlaybackNoAd(modified), null, 'already marked');
  assert.equal(addInlinePlaybackNoAd('{"context":{}}'), null, 'no playback context');
  assert.equal(addInlinePlaybackNoAd('{"contentPlaybackContext":{}}'), null, 'empty context stays valid');
  assert.ok(addInlinePlaybackNoAd('{"contentPlaybackContext":{"a":1}}'));
});

test('YouTube endpoint matchers target InnerTube requests and responses only', () => {
  assert.equal(isYouTubePlayerRequestUrl('https://www.youtube.com/youtubei/v1/player?prettyPrint=false'), true);
  assert.equal(isYouTubePlayerRequestUrl('https://www.youtube.com/youtubei/v1/get_watch?x=1'), true);
  assert.equal(isYouTubePlayerRequestUrl('https://www.youtube.com/youtubei/v1/next'), false);
  assert.equal(isYouTubePlayerResponseUrl('https://www.youtube.com/youtubei/v1/next?key=1'), true);
  assert.equal(isYouTubePlayerResponseUrl('https://www.youtube.com/youtubei/v1/browse'), true);
  assert.equal(isYouTubePlayerResponseUrl('https://www.youtube.com/youtubei/v1/reel/reel_watch_sequence'), true);
  assert.equal(isYouTubePlayerResponseUrl('https://www.youtube.com/api/stats/playback'), false);
});
