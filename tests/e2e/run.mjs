import http from 'node:http';
import { chromium } from 'playwright-core';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const extensionPath = path.join(root, 'dist');

const secondHits = [];
const second = http.createServer((req, res) => {
  secondHits.push(req.url ?? '');
  if ((req.url ?? '').endsWith('.js')) {
    res.setHeader('Content-Type', 'application/javascript');
    res.end('window.__dinoblockSecondPartyScript = true;');
    return;
  }
  res.setHeader('Content-Type', 'image/gif');
  res.end(Buffer.from('R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=', 'base64'));
});
await new Promise((resolve) => second.listen(0, '127.0.0.1', resolve));
const secondPort = second.address().port;

const serverHits = [];
const server = http.createServer((req, res) => {
  serverHits.push(req.url ?? '');
  if ((req.url ?? '').endsWith('.js')) {
    res.setHeader('Content-Type', 'application/javascript');
    const marker = (req.url ?? '').includes('downloads.js') ? 'decoy' : 'ad';
    res.end(`window.__dinoblockScript_${marker} = true;`);
    return;
  }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.end(`<!doctype html><title>DinoBlock E2E</title>
    <img src="https://pagead2.googlesyndication.com/pagead/imgad?id=1">
    <img src="https://an.yandex.ru/system/context.js">
    <img src="https://ads.youtube.com/pagead/adview?x=1">
    <img src="https://stats.wp.com/e-1.js">
    <img src="https://www.anrdoezrs.net/click?x=1">
    <img src="https://fpjs.io/?x=1">
    <img src="https://telemetry.microsoft.com/?x=1">
    <img src="https://track.hubspot.com/?x=1">
    <img src="https://dai.google.com/?x=1">
    <img src="https://cdn.cookielaw.org/?x=1">
    <img src="https://widget.intercom.io/?x=1">
    <img src="https://js.sentry-cdn.com/98eefed2636036c3bdb8377b11ff28fe.min.js">
    <img src="https://d2wy8f7a9ursnm.cloudfront.net/v4/bugsnag.min.js">
    <img src="https://trackersimulator.org/kcarting-tally?ad_url=1">
    <img src="/banners/pr_advertising_ads_banner.gif">
    <img src="http://127.0.0.1:${secondPort}/analytics/collect?x=1">
    <img src="http://127.0.0.1:${secondPort}/decoy/beacon?x=1">
    <script src="/js/widget/ads.js"></script>
    <script src="/downloads.js"></script>
    <div class="ad-banner">ad</div>
    <div class="adsbox">ad</div>
    <div class="ad-slot">ad</div>
    <div class="ad-unit">ad</div>
    <div class="cookie-banner"><button id="cookie-accept" type="button">Accept all</button><button id="cookie-reject" type="button">Reject all</button></div>
    <div id="usercentrics-root" style="position:fixed;left:0;top:0;width:320px;height:120px"></div>
    <div id="shadow-consent-host" style="position:fixed;left:340px;top:0;width:320px;height:120px"></div>
    <script>
      document.getElementById('cookie-reject').addEventListener('click', (event) => {
        event.currentTarget.dataset.clicked = 'true';
      });
      document.getElementById('cookie-accept').addEventListener('click', (event) => {
        event.currentTarget.dataset.clicked = 'true';
      });
      const shadowHost = document.getElementById('usercentrics-root');
      const shadowRoot = shadowHost.attachShadow({ mode: 'open' });
      shadowRoot.innerHTML = '<button id="uc-deny-all-button" data-testid="uc-deny-all-button" type="button">Alle ablehnen</button>';
      shadowRoot.querySelector('button').addEventListener('click', (event) => {
        event.currentTarget.dataset.clicked = 'true';
      });
      const nestedHost = document.getElementById('shadow-consent-host');
      const nestedShadow = nestedHost.attachShadow({ mode: 'open' });
      nestedShadow.innerHTML = '<div id="cc-main" style="width:320px;height:120px"><button type="button">Reject all</button></div>';
      nestedShadow.querySelector('button').addEventListener('click', (event) => {
        event.currentTarget.dataset.clicked = 'true';
      });
      setTimeout(() => {
        for (const cls of ['video-ad-container', 'sticky-ad-container', 'affiliate-ad']) {
          const node = document.createElement('div');
          node.className = cls;
          node.textContent = 'late ad';
          document.body.appendChild(node);
        }
      }, 500);
    </script>`);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;

const context = await chromium.launchPersistentContext('', {
  channel: 'chromium',
  headless: true,
  args: [
    `--disable-extensions-except=${extensionPath}`,
    `--load-extension=${extensionPath}`,
    '--host-resolver-rules=MAP popads.net 127.0.0.1',
  ],
});

let serviceWorker = context.serviceWorkers()[0];
if (!serviceWorker) serviceWorker = await context.waitForEvent('serviceworker', { timeout: 15000 });
const extensionId = new URL(serviceWorker.url()).hostname;

const page = await context.newPage();
const failed = [];
page.on('requestfailed', (request) => failed.push(request.url()));
await page.goto(`http://localhost:${port}/`, { waitUntil: 'networkidle', timeout: 20000 });
await page.waitForTimeout(2800);

const expectedBlocked = [
  'pagead2.googlesyndication.com',
  'an.yandex.ru',
  'ads.youtube.com',
  'stats.wp.com',
  'www.anrdoezrs.net',
  'fpjs.io',
  'telemetry.microsoft.com',
  'track.hubspot.com',
  'dai.google.com',
  'js.sentry-cdn.com',
  'd2wy8f7a9ursnm.cloudfront.net',
  'trackersimulator.org',
  '/banners/pr_advertising_ads_banner.gif',
  `127.0.0.1:${secondPort}/analytics/collect`,
  '/js/widget/ads.js',
];
const blocked =
  expectedBlocked.every((part) => failed.some((url) => url.includes(part))) &&
  !failed.some((url) => url.includes('/decoy/beacon')) &&
  !failed.some((url) => url.includes('downloads.js'));
const decoyAllowed =
  secondHits.some((url) => url.startsWith('/decoy/beacon')) &&
  serverHits.some((url) => url === '/downloads.js');
const cookieRejected = await page.evaluate(() => {
  const bannerReject = document.getElementById('cookie-reject')?.dataset.clicked === 'true';
  const bannerAccept = document.getElementById('cookie-accept')?.dataset.clicked === 'true';
  const shadow = document.getElementById('usercentrics-root')?.shadowRoot;
  const shadowReject = shadow?.querySelector('button')?.dataset.clicked === 'true';
  const nestedReject =
    document
      .getElementById('shadow-consent-host')
      ?.shadowRoot?.querySelector('#cc-main button')?.dataset.clicked === 'true';
  return bannerReject && !bannerAccept && Boolean(shadowReject) && Boolean(nestedReject);
});
const hidden = await page.evaluate(() => {
  const realSelectors = ['.video-ad-container', '.sticky-ad-container', '.affiliate-ad'];
  const realHidden = realSelectors.every((selector) => {
    const node = document.querySelector(selector);
    return Boolean(node && getComputedStyle(node).display === 'none');
  });
  const baitSelectors = ['.ad-banner', '.adsbox', '.ad-slot', '.ad-unit'];
  const baitCssHidden = baitSelectors.every((selector) =>
    [...document.styleSheets].some((sheet) => {
      try {
        return [...sheet.cssRules].some((rule) => rule.selectorText === selector);
      } catch {
        return false;
      }
    }),
  );
  return realHidden && baitCssHidden;
});
const detectionOn = await page.evaluate(() => {
  const selectors = ['.ad-banner', '.adsbox', '.ad-slot', '.ad-unit'];
  return selectors.every((selector) => {
    const node = document.querySelector(selector);
    if (!node) return false;
    const style = getComputedStyle(node);
    const rect = node.getBoundingClientRect();
    return (
      style.display === 'block' &&
      style.visibility === 'visible' &&
      style.getPropertyValue('display') === 'block' &&
      node.offsetHeight === 250 &&
      node.offsetWidth === 300 &&
      node.offsetParent !== null &&
      rect.height === 250 &&
      rect.width === 300 &&
      node.getClientRects().length === 1
    );
  });
});
const detectionScriptRan = await page.evaluate(() => {
  const root = document.documentElement;
  const noDomArtifacts =
    root.getAttribute('data-dinoblock-detection') === null &&
    document.getElementById('dinoblock-cosmetic-style') === null &&
    document.querySelector('[data-dinoblock-hidden], [id*="dinoblock" i]') === null;
  const noGlobals = !('__dinoblockYoutubePage' in window) && !('__dinoblockPopupGuard' in window);
  return noDomArtifacts && noGlobals;
});

const beforeFingerprint = await page.evaluate(() => {
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 16;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = 'rgb(37,99,201)';
  ctx.fillRect(0, 0, 16, 16);
  const data = ctx.getImageData(0, 0, 16, 16).data;
  return [data[0], data[1], data[2], data[3]];
});
const fingerprintDisabled = beforeFingerprint.join(',') === '37,99,201,255';
const gpcOff = await page.evaluate(() => navigator.globalPrivacyControl !== true);

await serviceWorker.evaluate(async () => {
  const stored = await chrome.storage.local.get('settings');
  const settings = stored.settings ?? {};
  settings.fingerprinting = { ...(settings.fingerprinting ?? {}), enabled: true };
  await chrome.storage.local.set({ settings });
});

const fpPage = await context.newPage();
await fpPage.goto(`http://localhost:${port}/?fp=1`, { waitUntil: 'domcontentloaded', timeout: 20000 });
await fpPage.waitForTimeout(800);
const fingerprintEnabled = await fpPage.evaluate(() => {
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 16;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = 'rgb(37,99,201)';
  ctx.fillRect(0, 0, 16, 16);
  const data = ctx.getImageData(0, 0, 16, 16).data;
  const repeat = ctx.getImageData(0, 0, 16, 16).data;
  const canvasChanged = data[0] !== 37 || data[1] !== 99 || data[2] !== 201 || data[3] !== 255;
  const canvasConsistent = data.every((value, index) => value === repeat[index]);

  const buffer = new AudioBuffer({ length: 64, sampleRate: 44100, numberOfChannels: 1 });
  const samples = new Float32Array(64);
  for (let i = 0; i < 64; i += 1) samples[i] = ((i % 8) - 4) / 8;
  buffer.copyToChannel(samples, 0);
  const readback = buffer.getChannelData(0);
  let audioChanged = false;
  for (let i = 0; i < 64; i += 1) {
    if (readback[i] !== samples[i]) {
      audioChanged = true;
      break;
    }
  }
  const repeatedReadback = buffer.getChannelData(0);
  const audioConsistent = readback.every((value, index) => value === repeatedReadback[index]);
  return canvasChanged && audioChanged && canvasConsistent && audioConsistent;
});

const popupBlockPage = await context.newPage();
let popupBlocked = false;
popupBlockPage.on('requestfailed', (request) => {
  if (request.url().includes('popads.net') && request.failure()?.errorText === 'net::ERR_BLOCKED_BY_CLIENT') {
    popupBlocked = true;
  }
});
const popupNavigationError = await popupBlockPage
  .goto('https://popads.net/', { waitUntil: 'domcontentloaded', timeout: 10000 })
  .then(() => '')
  .catch((error) => error instanceof Error ? error.message : String(error));
if (popupNavigationError.includes('ERR_BLOCKED_BY_CLIENT')) popupBlocked = true;
await popupBlockPage.close().catch(() => undefined);

const popup = await context.newPage();
await popup.goto(`chrome-extension://${extensionId}/popup.html`, { waitUntil: 'domcontentloaded', timeout: 20000 });
const popupOk = (await popup.title()) === 'DinoBlock';

const optInResponse = await popup.evaluate(() =>
  chrome.runtime.sendMessage({
    type: 'dinoblock:updateSettings',
    patch: { privacy: { liveChat: true, consentManagers: true } },
  }),
);
const optInRulesets = optInResponse.ok
  ? await serviceWorker.evaluate(() => chrome.declarativeNetRequest.getEnabledRulesets())
  : [];
const strictPage = await context.newPage();
const strictFailed = [];
strictPage.on('requestfailed', (request) => strictFailed.push(request.url()));
await strictPage.goto(`http://localhost:${port}/?strict=1`, { waitUntil: 'networkidle', timeout: 20000 });
await strictPage.waitForTimeout(600);
const optInBlocked =
  Boolean(optInResponse.ok) &&
  optInRulesets.includes('livechat') &&
  optInRulesets.includes('consent') &&
  strictFailed.some((url) => url.includes('cdn.cookielaw.org')) &&
  strictFailed.some((url) => url.includes('widget.intercom.io'));

const gpcResponse = await popup.evaluate(() =>
  chrome.runtime.sendMessage({ type: 'dinoblock:updateSettings', patch: { gpc: { enabled: true } } }),
);
const gpcRulePresent = gpcResponse.ok
  ? await serviceWorker.evaluate(async () => {
      const rules = await chrome.declarativeNetRequest.getDynamicRules();
      return rules.some(
        (rule) =>
          rule.action.type === 'modifyHeaders' &&
          (rule.action.requestHeaders ?? []).some(
            (header) => header.header.toLowerCase() === 'sec-gpc' && header.value === '1',
          ),
      );
    })
  : false;
const gpcPage = await context.newPage();
await gpcPage.goto(`http://localhost:${port}/?gpc=1`, { waitUntil: 'domcontentloaded', timeout: 20000 });
await gpcPage.waitForTimeout(1200);
const gpcOn = await gpcPage.evaluate(() => navigator.globalPrivacyControl === true);

await serviceWorker.evaluate(async () => {
  const stored = await chrome.storage.local.get('settings');
  const settings = stored.settings ?? {};
  settings.detectionResistance = { ...(settings.detectionResistance ?? {}), enabled: false };
  await chrome.storage.local.set({ settings });
});
const detectionOffPage = await context.newPage();
await detectionOffPage.goto(`http://localhost:${port}/?detection=off`, { waitUntil: 'domcontentloaded', timeout: 20000 });
await detectionOffPage.waitForTimeout(900);
const detectionOff = await detectionOffPage.evaluate(() => {
  const node = document.querySelector('.adsbox');
  return Boolean(
    node &&
      getComputedStyle(node).display === 'none' &&
      node.offsetHeight === 0,
  );
});
await detectionOffPage.close();

await context.close();
second.close();
server.close();

const result = {
  blocked,
  decoyAllowed,
  cookieRejected,
  hidden,
  detectionScriptRan,
  detectionOn,
  detectionOff,
  fingerprintDisabled,
  fingerprintEnabled,
  gpcOff,
  gpcOn,
  gpcRulePresent,
  optInBlocked,
  popupOk,
  popupBlocked,
};
if (
  !blocked ||
  !decoyAllowed ||
  !cookieRejected ||
  !hidden ||
  !detectionScriptRan ||
  !detectionOn ||
  !detectionOff ||
  !fingerprintDisabled ||
  !fingerprintEnabled ||
  !gpcOff ||
  !gpcOn ||
  !gpcRulePresent ||
  !optInBlocked ||
  !popupOk ||
  !popupBlocked
) {
  console.error(JSON.stringify({ ...result, failed, secondHits }, null, 2));
  process.exit(1);
}
console.log('DinoBlock E2E passed:', JSON.stringify(result));
