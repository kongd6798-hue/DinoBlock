import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const sourceExtension = path.join(root, 'dist');
const tempRoot = await mkdtemp(path.join(os.tmpdir(), 'dinoblock-e2e-'));
const extensionPath = path.join(tempRoot, 'extension');
await cp(sourceExtension, extensionPath, { recursive: true });

// This test build is version 0.0.1 so the live GitHub pre-release is newer. It also grants
// host access directly so query-cleaning redirects can be measured in headless Chromium.
const manifestPath = path.join(extensionPath, 'manifest.json');
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
manifest.version = '0.0.1';
manifest.host_permissions = [...new Set([...(manifest.host_permissions ?? []), '<all_urls>'])];
await writeFile(manifestPath, JSON.stringify(manifest, null, 2));

const hits = [];
const server = http.createServer((req, res) => {
  const url = req.url ?? '/';
  hits.push(url);
  if (url.startsWith('/go')) {
    res.statusCode = 302;
    res.setHeader('Location', '/page?utm_source=redirect&keep=1&fbclid=redirect#frag');
    res.end();
    return;
  }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.end('<!doctype html><title>DinoBlock matrix</title><p>ok</p>');
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
const base = `http://127.0.0.1:${port}`;

const referrerHits = [];
const referrerServer = http.createServer((req, res) => {
  referrerHits.push({ url: req.url ?? '', referer: req.headers.referer ?? '' });
  res.setHeader('Content-Type', 'image/gif');
  res.end(Buffer.from('R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=', 'base64'));
});
await new Promise((resolve) => referrerServer.listen(0, '127.0.0.1', resolve));
const referrerPort = referrerServer.address().port;

const context = await chromium.launchPersistentContext('', {
  channel: 'chromium',
  headless: true,
  args: [
    `--disable-extensions-except=${extensionPath}`,
    `--load-extension=${extensionPath}`,
    '--host-resolver-rules=MAP dinoblock.test 127.0.0.1',
  ],
});
let serviceWorker = context.serviceWorkers()[0];
if (!serviceWorker) serviceWorker = await context.waitForEvent('serviceworker', { timeout: 15000 });
const extensionId = new URL(serviceWorker.url()).hostname;

const extPage = await context.newPage();
await extPage.goto(`chrome-extension://${extensionId}/popup.html`, { waitUntil: 'domcontentloaded', timeout: 20000 });

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const send = (message) => extPage.evaluate((payload) => chrome.runtime.sendMessage(payload), message);
async function waitFor(check, timeout = 30000, interval = 300) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const value = await check().catch(() => null);
    if (value) return value;
    await wait(interval);
  }
  return null;
}

const results = {};
const failures = [];
function check(name, condition, detail = '') {
  results[name] = Boolean(condition);
  if (!condition) failures.push(`${name}${detail ? `: ${detail}` : ''}`);
}

async function readUpdate() {
  const response = await send({ type: 'dinoblock:getState' });
  return response?.state?.update ?? null;
}

async function readBadge() {
  return serviceWorker.evaluate(async () => ({
    text: await chrome.action.getBadgeText({}),
    color: await chrome.action.getBadgeBackgroundColor({}),
    title: await chrome.action.getTitle({}),
  }));
}

// 1. Scriptlet registration: packaged MAIN-world script, global opt-out, and per-site opt-out.
let scriptlet = await waitFor(async () => {
  const list = await serviceWorker.evaluate(() => chrome.scripting.getRegisteredContentScripts());
  return list.find((script) => script.id === 'dinoblock-scriptlets') ?? null;
}, 15000);
let scripts = scriptlet ? [scriptlet] : [];
check(
  'scriptletRegisteredNarrow',
  Boolean(
    scriptlet &&
      scriptlet.world === 'MAIN' &&
      scriptlet.runAt === 'document_start' &&
      scriptlet.js?.includes('scriptlets-page.js') &&
      scriptlet.matches?.includes('https://exe.io/*') &&
      scriptlet.matches?.includes('https://shrinkme.io/*') &&
      scriptlet.matches?.length === 10,
  ),
  JSON.stringify(scriptlet ?? null),
);

await send({ type: 'dinoblock:updateSettings', patch: { scriptlets: { enabled: false } } });
scripts = await serviceWorker.evaluate(() => chrome.scripting.getRegisteredContentScripts());
check('scriptletGlobalOptOut', !scripts.some((script) => script.id === 'dinoblock-scriptlets'));

await send({ type: 'dinoblock:updateSettings', patch: { scriptlets: { enabled: true } } });
await send({ type: 'dinoblock:setSiteOverride', domain: 'exe.io', override: { scriptlets: false } });
scripts = await serviceWorker.evaluate(() => chrome.scripting.getRegisteredContentScripts());
scriptlet = scripts.find((script) => script.id === 'dinoblock-scriptlets');
check(
  'scriptletSiteException',
  Boolean(
    scriptlet &&
      !scriptlet.matches?.includes('https://exe.io/*') &&
      !scriptlet.matches?.includes('https://www.exe.io/*') &&
      scriptlet.matches?.includes('https://shrinkme.io/*'),
  ),
  JSON.stringify(scriptlet ?? null),
);
await send({ type: 'dinoblock:setSiteOverride', domain: 'exe.io', override: null });

// 2. Tracking query parameter cleaning.
const cleanEnable = await send({ type: 'dinoblock:updateSettings', patch: { queryCleaning: { enabled: true } } });
const dynamicRules = await serviceWorker.evaluate(() => chrome.declarativeNetRequest.getDynamicRules());
const queryRules = dynamicRules.filter((rule) => rule.action.type === 'redirect');
check('queryCleaningRulesCreated', cleanEnable.ok && queryRules.length === 62, `${queryRules.length} redirect rules`);

async function navigate(url) {
  const page = await context.newPage();
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 });
  const finalUrl = page.url();
  await page.close();
  return finalUrl;
}

check(
  'queryCleaningRemovesTrackingKeepsRestAndFragment',
  (await navigate(`${base}/page?utm_source=news&keep=1&fbclid=abc&session=xyz&utm_medium=email&gclid=def#frag`)) ===
    `${base}/page?keep=1&session=xyz#frag`,
);
check('queryCleaningNormalLinkUnchanged', (await navigate(`${base}/page?keep=1#frag`)) === `${base}/page?keep=1#frag`);
check(
  'queryCleaningSearchKeepsQuery',
  (await navigate(`${base}/search?q=hello&utm_source=news&fbclid=x&keep=1`)) === `${base}/search?q=hello&keep=1`,
);
check(
  'queryCleaningLoginRedirectUnchanged',
  (await navigate(`${base}/login?redirect=%2Fdashboard&state=abc&code=123`)) ===
    `${base}/login?redirect=%2Fdashboard&state=abc&code=123`,
);
check(
  'queryCleaningAffiliateProductUnchanged',
  (await navigate(`${base}/product?aff=123&ref=shop&product=9`)) === `${base}/product?aff=123&ref=shop&product=9`,
);
check(
  'queryCleaningSignedUrlUnchanged',
  (await navigate(`${base}/file?X-Amz-Signature=abc&X-Amz-Expires=60&session=1`)) ===
    `${base}/file?X-Amz-Signature=abc&X-Amz-Expires=60&session=1`,
);
const redirectedUrl = await navigate(`${base}/go`);
check('queryCleaningTrackingRedirectCleaned', redirectedUrl === `${base}/page?keep=1#frag`, redirectedUrl);

await send({ type: 'dinoblock:setSiteOverride', domain: '127.0.0.1', override: { queryCleaning: false } });
check(
  'queryCleaningSiteException',
  (await navigate(`${base}/page?utm_source=news&keep=1&fbclid=abc#frag`)) ===
    `${base}/page?utm_source=news&keep=1&fbclid=abc#frag`,
);
await send({ type: 'dinoblock:setSiteOverride', domain: '127.0.0.1', override: null });
await send({ type: 'dinoblock:updateSettings', patch: { queryCleaning: { enabled: false } } });

// 2a2. Optional cross-site referrer trimming: off keeps Referer, on removes it from third-party resources.
async function referrerForImage(marker) {
  const page = await context.newPage();
  await page.goto(`http://dinoblock.test:${port}/page?referrerTest=${marker}`, {
    waitUntil: 'domcontentloaded',
    timeout: 20000,
  });
  await page.evaluate(
    (src) =>
      new Promise((resolve) => {
        const img = new Image();
        img.onload = () => resolve(true);
        img.onerror = () => resolve(false);
        img.src = src;
        document.body.appendChild(img);
        setTimeout(() => resolve(false), 2500);
      }),
    `http://127.0.0.1:${referrerPort}/pixel.gif?ref=${marker}`,
  );
  await wait(200);
  await page.close();
  const hit = [...referrerHits].reverse().find((entry) => entry.url.includes(`ref=${marker}`));
  return hit ? hit.referer : null;
}
const referrerOff = await referrerForImage('off');
check(
  'referrerTrimOffKeepsReferer',
  typeof referrerOff === 'string' && referrerOff.includes(`dinoblock.test:${port}`),
  String(referrerOff),
);
const referrerEnable = await send({
  type: 'dinoblock:updateSettings',
  patch: { referrer: { trimCrossSite: true } },
});
const referrerRules = await serviceWorker.evaluate(() => chrome.declarativeNetRequest.getDynamicRules());
const referrerRule = referrerRules.find((rule) => rule.id === 9100);
check(
  'referrerTrimRuleCreated',
  Boolean(
    referrerEnable.ok &&
      referrerRule?.action?.type === 'modifyHeaders' &&
      referrerRule.action.requestHeaders?.length === 1 &&
      referrerRule.action.requestHeaders[0].header.toLowerCase() === 'referer' &&
      referrerRule.action.requestHeaders[0].operation === 'remove' &&
      referrerRule.condition?.domainType === 'thirdParty' &&
      !referrerRule.condition?.resourceTypes?.includes('main_frame'),
  ),
  JSON.stringify(referrerRule ?? referrerEnable),
);
const referrerOn = await referrerForImage('on');
check('referrerTrimRemovesThirdPartyReferer', referrerOn === '', String(referrerOn));
await send({ type: 'dinoblock:setSiteOverride', domain: 'dinoblock.test', override: { referrer: false } });
const referrerException = await referrerForImage('exception');
check(
  'referrerTrimSiteExceptionKeepsReferer',
  typeof referrerException === 'string' && referrerException.includes(`dinoblock.test:${port}`),
  String(referrerException),
);
await send({ type: 'dinoblock:setSiteOverride', domain: 'dinoblock.test', override: null });
await send({ type: 'dinoblock:updateSettings', patch: { referrer: { trimCrossSite: false } } });
const referrerRulesAfter = await serviceWorker.evaluate(() => chrome.declarativeNetRequest.getDynamicRules());
check(
  'referrerTrimRuleRemovedWhenOff',
  !referrerRulesAfter.some((rule) => rule.id === 9100),
  JSON.stringify(referrerRulesAfter.filter((rule) => rule.id === 9100)),
);

// 2b. Run the packaged scriptlet in Chromium with a stub window.open to verify real browser behavior.
const scriptletPage = await context.newPage();
await scriptletPage.goto(`${base}/page?scriptlet=1`, { waitUntil: 'domcontentloaded' });
await scriptletPage.evaluate(() => {
  window.__openCalls = [];
  window.open = (url) => {
    window.__openCalls.push(String(url));
    return { stub: true };
  };
  const userButton = document.createElement('button');
  userButton.id = 'user-open';
  userButton.textContent = 'open';
  userButton.addEventListener('click', () => {
    window.__userOpenResult = window.open('https://example.com/user-popup', '_blank');
  });
  const adButton = document.createElement('button');
  adButton.id = 'ad-open';
  adButton.textContent = 'ad';
  adButton.addEventListener('click', () => {
    window.__adOpenResult = window.open('https://popads.net/active-popunder', '_blank');
  });
  document.body.append(userButton, adButton);
});
await scriptletPage.addScriptTag({ path: path.join(extensionPath, 'scriptlets-page.js') });
// Wait until any transient activation from page startup has expired, so the unactivated test is real.
await waitFor(async () => !(await scriptletPage.evaluate(() => navigator.userActivation?.isActive === true)), 8000, 250);
const runtime = await scriptletPage.evaluate(() => {
  const popunder = window.open('https://popads.net/popunder', '_blank');
  const oauth = window.open('https://accounts.google.com/o/oauth2/auth', '_blank');
  const payment = window.open('https://paypal.com/checkout', '_blank');
  const blank = window.open('about:blank', '_blank');
  const inactive = window.open('https://random.example/offer', '_blank');
  return { popunder, oauth, payment, blank, inactive, calls: [...window.__openCalls] };
});
check(
  'scriptletRuntimePopunderBlocked',
  runtime.popunder === null && !runtime.calls.some((url) => url.includes('popads.net')),
  JSON.stringify(runtime),
);
check(
  'scriptletRuntimeOAuthPaymentBlankAllowed',
  runtime.oauth?.stub === true &&
    runtime.payment?.stub === true &&
    runtime.blank?.stub === true &&
    runtime.calls.some((url) => url.includes('accounts.google.com')) &&
    runtime.calls.some((url) => url.includes('paypal.com')) &&
    runtime.calls.some((url) => url === 'about:blank'),
  JSON.stringify(runtime),
);
await scriptletPage.click('#user-open');
await scriptletPage.click('#ad-open');
const clicks = await scriptletPage.evaluate(() => ({
  userResult: window.__userOpenResult,
  adResult: window.__adOpenResult,
  calls: [...window.__openCalls],
}));
check(
  'scriptletRuntimeUserClickAllowedAdClickBlocked',
  clicks.userResult?.stub === true &&
    clicks.adResult === null &&
    clicks.calls.includes('https://example.com/user-popup') &&
    !clicks.calls.includes('https://popads.net/active-popunder'),
  JSON.stringify(clicks),
);
await scriptletPage.close();

// 2c. Synthetic YouTube page: verify the packaged content script handles ads and restores playback.
const ytPage = await context.newPage();
const ytPlayerRequests = [];
await context.route('https://www.youtube.com/**', async (route) => {
  const request = route.request();
  const url = request.url();
  if (url.includes('/youtubei/v1/player')) {
    ytPlayerRequests.push({ url, body: request.postData() ?? '' });
    await route.fulfill({
      status: 200,
      contentType: 'application/json; charset=utf-8',
      body: JSON.stringify({
        adPlacements: [{ adPlacementRenderer: { id: 'ad-1' } }],
        playerAds: [{ playerLegacyDesktopWatchAdsRenderer: {} }],
        adSlots: [{ adSlotRenderer: {} }],
        adBreakHeartbeatParams: 'heartbeat',
        videoDetails: { videoId: 'dinoblock-test', title: 'keep me' },
        streamingData: { ok: true },
      }),
    });
    return;
  }
  const pruneScript = url.includes('prune=1')
    ? `<script>
        window.ytInitialPlayerResponse = {
          adPlacements: [{ id: 'ad' }],
          playerAds: [{ id: 'ad' }],
          adSlots: [{ id: 'ad' }],
          adBreakHeartbeatParams: 'heartbeat',
          videoDetails: { videoId: 'dinoblock-test' },
          streamingData: { ok: true },
        };
        window.__pruneParsed = JSON.parse('{"adPlacements":[{"id":"ad"}],"playerAds":[{"id":"ad"}],"adSlots":[{"id":"ad"}],"adBreakHeartbeatParams":"heartbeat","videoDetails":{"videoId":"dinoblock-test"}}');
        window.__pruneStringified = JSON.stringify({ context: { client: { clientName: 'WEB' } }, playbackContext: { contentPlaybackContext: { html5Preference: 'HTML5_PREF_WANTS' } } });
      </script>`
    : '';
  await route.fulfill({
    status: 200,
    contentType: 'text/html; charset=utf-8',
    body: `<!doctype html><title>YouTube test</title>
      <div id="movie_player" class="html5-video-player">
        <video class="html5-main-video"></video>
        <button class="ytp-skip-ad-button" type="button">Skip</button>
        <button class="ytp-ad-overlay-close-button" type="button">Close</button>
      </div>
      ${pruneScript}
      <script>
        window.__skipClicks = 0;
        window.__overlayClicks = 0;
        document.querySelector('.ytp-skip-ad-button').addEventListener('click', () => { window.__skipClicks += 1; });
        document.querySelector('.ytp-ad-overlay-close-button').addEventListener('click', () => { window.__overlayClicks += 1; });
      </script>`,
  });
});
await ytPage.goto('https://www.youtube.com/watch?v=dinoblock-test', { waitUntil: 'domcontentloaded', timeout: 20000 });
await wait(700);
await ytPage.evaluate(() => document.getElementById('movie_player')?.classList.add('ad-showing'));
await wait(1000);
const ytAd = await ytPage.evaluate(() => ({
  rate: document.querySelector('video')?.playbackRate ?? 0,
  muted: document.querySelector('video')?.muted ?? false,
  skipClicks: window.__skipClicks ?? 0,
  overlayClicks: window.__overlayClicks ?? 0,
}));
check(
  'youtubeAdButtonsClickedWithoutChangingPlayback',
  ytAd.rate === 1 && ytAd.muted === false && ytAd.skipClicks >= 1 && ytAd.overlayClicks >= 1,
  JSON.stringify(ytAd),
);
check('youtubeAdDoesNotSpeedUpOrMute', ytAd.rate === 1 && ytAd.muted === false, JSON.stringify(ytAd));
await ytPage.evaluate(() => document.getElementById('movie_player')?.classList.remove('ad-showing'));
await wait(900);
const ytAfter = await ytPage.evaluate(() => ({
  rate: document.querySelector('video')?.playbackRate ?? 0,
  muted: document.querySelector('video')?.muted ?? true,
}));
check('youtubePlaybackRestoredAfterAd', ytAfter.rate === 1 && ytAfter.muted === false, JSON.stringify(ytAfter));
await ytPage.close();

// 2d. Packaged MAIN-world YouTube script: ad metadata is removed at the source.
const ytPrunePage = await context.newPage();
await ytPrunePage.goto('https://www.youtube.com/watch?v=dinoblock-prune&prune=1', {
  waitUntil: 'domcontentloaded',
  timeout: 20000,
});
await wait(400);
const pruneState = await ytPrunePage.evaluate(async () => {
  const hasAds = (obj) =>
    Boolean(obj) && typeof obj === 'object' &&
    ('adPlacements' in obj || 'playerAds' in obj || 'adSlots' in obj || 'adBreakHeartbeatParams' in obj);
  const initial = window.ytInitialPlayerResponse;
  const parsed = window.__pruneParsed;
  const stringified = window.__pruneStringified;
  const body = JSON.stringify({
    context: { client: { clientName: 'WEB' } },
    playbackContext: { contentPlaybackContext: { html5Preference: 'HTML5_PREF_WANTS' } },
  });
  const response = await fetch('/youtubei/v1/player?prune=1', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body,
  });
  const fetched = await response.json();
  const xhr = await new Promise((resolve) => {
    const req = new XMLHttpRequest();
    req.open('POST', '/youtubei/v1/player?xhr=1');
    req.setRequestHeader('content-type', 'application/json');
    req.onload = () => resolve({ text: req.responseText });
    req.send(body);
  });
  let stringifiedUnchanged = false;
  try {
    const data = JSON.parse(stringified);
    stringifiedUnchanged =
      !('isInlinePlaybackNoAd' in data.playbackContext.contentPlaybackContext) &&
      data.playbackContext.contentPlaybackContext.html5Preference === 'HTML5_PREF_WANTS';
  } catch {
    stringifiedUnchanged = false;
  }
  return {
    initialAdFree: Boolean(initial && !hasAds(initial) && initial.videoDetails?.videoId === 'dinoblock-test' && initial.streamingData?.ok === true),
    parsedAdFree: Boolean(parsed && !hasAds(parsed) && parsed.videoDetails?.videoId === 'dinoblock-test'),
    fetchedAdFree: Boolean(fetched && !hasAds(fetched) && fetched.videoDetails?.videoId === 'dinoblock-test'),
    xhrTextAdFree: Boolean(
      xhr.text &&
        !xhr.text.includes('adPlacements') &&
        !xhr.text.includes('playerAds') &&
        !xhr.text.includes('adSlots') &&
        xhr.text.includes('videoDetails'),
    ),
    stringifiedUnchanged,
  };
});
const postedBodies = ytPlayerRequests.map((entry) => entry.body).filter((body) => body.includes('contentPlaybackContext'));
check(
  'youtubePagePrunesAdMetadataAtSource',
  pruneState.initialAdFree &&
    pruneState.parsedAdFree &&
    pruneState.fetchedAdFree &&
    pruneState.xhrTextAdFree &&
    pruneState.stringifiedUnchanged,
  JSON.stringify(pruneState),
);
check(
  'youtubePlayerRequestsLeftUnchanged',
  postedBodies.length >= 2 && postedBodies.every((body) => !body.includes('isInlinePlaybackNoAd')),
  JSON.stringify(postedBodies),
);
await ytPrunePage.close();
await context.unroute('https://www.youtube.com/**');

// 3. Live GitHub Update Manager: badge, channels, popup notice, notes, and unpacked action.
// The test build reports version 0.0.1, so every real release is newer. Expected channel results
// are derived from the current GitHub release list so this check stays valid after new releases.
async function fetchExpectedReleases() {
  try {
    const response = await fetch(
      'https://api.github.com/repos/kongd6798-hue/DinoBlock/releases?per_page=30',
      { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'dinoblock-e2e' } },
    );
    if (!response.ok) return null;
    const list = await response.json();
    const parse = (tag) => {
      const match = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/.exec(String(tag ?? ''));
      if (!match) return null;
      return {
        tag: String(tag),
        version: `${match[1]}.${match[2]}.${match[3]}${match[4] ? `-${match[4]}` : ''}`,
        prerelease: match[4] !== undefined,
        numbers: [Number(match[1]), Number(match[2]), Number(match[3])],
        pre: match[4] ? match[4].split('.') : null,
      };
    };
    const compare = (a, b) => {
      for (let i = 0; i < 3; i += 1) {
        if (a.numbers[i] !== b.numbers[i]) return a.numbers[i] - b.numbers[i];
      }
      if (!a.pre && !b.pre) return 0;
      if (!a.pre) return 1;
      if (!b.pre) return -1;
      const length = Math.max(a.pre.length, b.pre.length);
      for (let i = 0; i < length; i += 1) {
        if (a.pre[i] === undefined) return -1;
        if (b.pre[i] === undefined) return 1;
        const left = /^\d+$/.test(a.pre[i]) ? Number(a.pre[i]) : a.pre[i];
        const right = /^\d+$/.test(b.pre[i]) ? Number(b.pre[i]) : b.pre[i];
        if (left === right) continue;
        if (typeof left === 'number' && typeof right === 'number') return left - right;
        return String(left).localeCompare(String(right));
      }
      return 0;
    };
    const valid = list
      .filter((release) => release && !release.draft)
      .map((release) => ({ ...release, parsed: parse(release.tag_name) }))
      .filter((entry) => entry.parsed);
    const stableList = valid
      .filter((entry) => !entry.prerelease && !entry.parsed.prerelease)
      .sort((a, b) => compare(b.parsed, a.parsed));
    const developmentList = [...valid].sort((a, b) => compare(b.parsed, a.parsed));
    return {
      stable: stableList[0]?.parsed ?? null,
      development: developmentList[0]?.parsed ?? null,
    };
  } catch {
    return null;
  }
}

let liveUpdate = false;
const initialUpdate = await waitFor(async () => {
  const update = await readUpdate();
  return update && update.status !== 'checking' && update.status !== 'idle' ? update : null;
}, 30000);
check('updateAutoCheckRuns', Boolean(initialUpdate), JSON.stringify(initialUpdate));
if (initialUpdate && ['up_to_date', 'available'].includes(initialUpdate.status)) {
  liveUpdate = true;
  const expected = await fetchExpectedReleases();
  const stableCheck = await send({ type: 'dinoblock:checkUpdates', force: true });
  const stableUpdate = stableCheck.update;
  const stableLatest = stableUpdate?.latest;
  const stableExpectedStatus = expected?.stable
    ? expected.stable.version === '0.0.1' ? 'up_to_date' : 'available'
    : null;
  check(
    'updateStableChannelNoPrerelease',
    Boolean(stableUpdate) &&
      stableUpdate.channel === 'stable' &&
      (stableExpectedStatus
        ? stableUpdate.status === stableExpectedStatus &&
          (stableUpdate.status !== 'available' ||
            (stableLatest?.version === expected.stable.version && stableLatest?.prerelease === false))
        : stableUpdate.status === 'up_to_date' ||
          (Boolean(stableLatest) && stableLatest.prerelease === false)),
    JSON.stringify({ expected: expected?.stable ?? null, update: stableUpdate }),
  );
  const stableBadge = await readBadge();
  const stableAvailable = stableUpdate?.status === 'available';
  check(
    'updateBadgeMatchesAvailability',
    stableAvailable
      ? stableBadge.text === '!' && stableBadge.color?.[0] === 217 && stableBadge.color?.[1] === 48 && stableBadge.color?.[2] === 37
      : stableBadge.text === '',
    JSON.stringify({ stableAvailable, stableBadge }),
  );

  const channelResponse = await send({ type: 'dinoblock:updateSettings', patch: { updates: { channel: 'development' } } });
  const devCheck = await send({ type: 'dinoblock:checkUpdates', force: true });
  const update = devCheck.update;
  const latest = update?.latest;
  const devMatches = expected?.development
    ? update?.status === 'available' && latest?.version === expected.development.version
    : update?.status === 'available' && Boolean(latest);
  check(
    'updateDevelopmentFindsNewerRelease',
    channelResponse.ok && devMatches,
    JSON.stringify({ expected: expected?.development ?? null, update }),
  );
  const badge = await readBadge();
  check('updateBadgeShownRed', badge.text === '!' && badge.color?.[0] === 217 && badge.color?.[1] === 48 && badge.color?.[2] === 37, JSON.stringify(badge));
  check('updateBadgeTitleHasVersion', Boolean(latest && badge.title.includes(latest.version)), badge.title);
  check(
    'updateAssetIsOfficialAndVerifiedMetadata',
    Boolean(latest?.asset?.url?.startsWith('https://github.com/kongd6798-hue/DinoBlock/releases/download/') && /^[a-f0-9]{64}$/.test(latest.asset.digest?.replace('sha256:', '') ?? '')),
    JSON.stringify(latest?.asset ?? null),
  );

  if (latest) {
    await send({ type: 'dinoblock:updateSettings', patch: { language: 'en' } });
    await extPage.reload({ waitUntil: 'domcontentloaded' });
    await wait(500);
    const en = await extPage.evaluate(() => ({
      hidden: document.getElementById('update-notice')?.classList.contains('hidden'),
      title: document.querySelector('#update-notice .update-copy strong')?.textContent?.trim(),
      line: document.getElementById('update-version-line')?.textContent ?? '',
      buttons: [...document.querySelectorAll('#update-notice button')].map((button) => button.textContent?.trim()),
    }));
    check(
      'updatePopupEnglishNotification',
      en.hidden === false &&
        en.title === 'New update available!' &&
        en.line.includes(latest.version) &&
        en.line.includes('0.0.1') &&
        en.buttons.join('|') === 'Update|What\'s New|Later',
      JSON.stringify(en),
    );

    await send({ type: 'dinoblock:updateSettings', patch: { language: 'it' } });
    await extPage.reload({ waitUntil: 'domcontentloaded' });
    await wait(500);
    const it = await extPage.evaluate(() => ({
      hidden: document.getElementById('update-notice')?.classList.contains('hidden'),
      title: document.querySelector('#update-notice .update-copy strong')?.textContent?.trim(),
      buttons: [...document.querySelectorAll('#update-notice button')].map((button) => button.textContent?.trim()),
    }));
    check(
      'updatePopupItalianNotification',
      it.hidden === false &&
        it.title === 'Nuovo aggiornamento disponibile!' &&
        it.buttons.join('|') === 'Aggiorna|Novità|Più tardi',
      JSON.stringify(it),
    );

    await extPage.click('#update-whats-new');
    const notes = await extPage.evaluate(() => ({
      hidden: document.getElementById('update-notes')?.classList.contains('hidden'),
      text: document.getElementById('update-notes-text')?.textContent?.trim() ?? '',
    }));
    check('updateReleaseNotesDisplayed', notes.hidden === false && notes.text.length > 20, JSON.stringify(notes));

    const action = await send({ type: 'dinoblock:performUpdate' });
    check(
      'updateUnpackedActionOpensOfficialDownload',
      action.ok === true &&
        action.action === 'open-download' &&
        action.url === latest.asset?.url &&
        action.messageKey === 'popupUpdateUnpackedHelp',
      JSON.stringify(action),
    );

    await wait(400);
    for (const page of context.pages()) {
      if (page !== extPage && page.url() === 'about:blank') await page.close().catch(() => undefined);
    }
    await extPage.reload({ waitUntil: 'domcontentloaded' });
    await wait(600);
    const pagesBefore = context.pages().length;
    await extPage.click('#update-download');
    await wait(500);
    const ui = await extPage.evaluate(() => ({
      messageHidden: document.getElementById('update-action-message')?.classList.contains('hidden'),
      message: document.getElementById('update-action-message')?.textContent?.trim() ?? '',
    }));
    check(
      'updateButtonShowsRealActionMessage',
      ui.messageHidden === false && ui.message.length > 20 && context.pages().length >= pagesBefore,
      JSON.stringify(ui),
    );

    await extPage.click('#update-later');
    await wait(300);
    const afterLater = await extPage.evaluate(() => document.getElementById('update-notice')?.classList.contains('hidden'));
    const badgeAfterLater = await readBadge();
    check('updateLaterHidesNoticeKeepsBadge', afterLater === true && badgeAfterLater.text === '!', JSON.stringify(badgeAfterLater));

    const backStable = await send({ type: 'dinoblock:updateSettings', patch: { updates: { channel: 'stable' } } });
    const backCheck = await send({ type: 'dinoblock:checkUpdates', force: true });
    await wait(300);
    const backBadge = await readBadge();
    const backAvailable = backCheck.update?.status === 'available';
    check(
      'updateBadgeTracksResolvedChannel',
      backStable.ok &&
        Boolean(backCheck.update) &&
        (stableExpectedStatus ? backCheck.update.status === stableExpectedStatus : true) &&
        (backAvailable ? backBadge.text === '!' : backBadge.text === ''),
      JSON.stringify({ state: backCheck.update, badge: backBadge }),
    );
    const installed = await serviceWorker.evaluate(() => chrome.runtime.getManifest().version);
    check('updateInstalledVersionVerified', installed === '0.0.1' && backCheck.update?.currentVersion === '0.0.1', installed);
  }
} else {
  console.log('SKIP live update E2E: GitHub API did not return usable metadata. Unit tests still cover update logic.');
}

const optionsPage = await context.newPage();
const optionErrors = [];
optionsPage.on('pageerror', (error) => optionErrors.push(error.message));
await optionsPage.goto(`chrome-extension://${extensionId}/options.html`, { waitUntil: 'domcontentloaded', timeout: 20000 });
await wait(800);
const optionControls = await optionsPage.evaluate(() => ({
  scriptlets: Boolean(document.getElementById('set-scriptlets-enabled')),
  queryCleaning: Boolean(document.getElementById('set-query-cleaning')),
  detection: Boolean(document.getElementById('set-detection-enabled')),
  referrerTrim: Boolean(document.getElementById('set-referrer-trim')),
  updateChannel: Boolean(document.getElementById('set-update-channel')),
  updateAuto: Boolean(document.getElementById('set-update-auto')),
  checkUpdates: Boolean(document.getElementById('check-updates')),
  updateStatus: document.getElementById('update-check-status')?.textContent?.trim() ?? '',
}));
check(
  'optionsNewControlsRender',
  optionErrors.length === 0 &&
    optionControls.scriptlets &&
    optionControls.queryCleaning &&
    optionControls.detection &&
    optionControls.referrerTrim &&
    optionControls.updateChannel &&
    optionControls.updateAuto &&
    optionControls.checkUpdates &&
    optionControls.updateStatus.length > 0,
  JSON.stringify({ optionControls, optionErrors }),
);
await optionsPage.close();

results.liveUpdateExecuted = liveUpdate;
await context.close();
server.close();
referrerServer.close();
await rm(tempRoot, { recursive: true, force: true });

console.log('DinoBlock matrix results:', JSON.stringify(results, null, 2));
if (failures.length > 0) {
  console.error('DinoBlock matrix failures:', JSON.stringify(failures, null, 2));
  process.exit(1);
}
