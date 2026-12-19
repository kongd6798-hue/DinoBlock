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
    <img src="http://127.0.0.1:${secondPort}/analytics/collect?x=1">
    <img src="http://127.0.0.1:${secondPort}/decoy/beacon?x=1">
    <script src="/js/widget/ads.js"></script>
    <script src="/downloads.js"></script>
    <div class="ad-banner">ad</div>
    <div class="adsbox">ad</div>
    <div class="cookie-banner"><button id="cookie-reject" type="button">Reject all</button></div>
    <script>
      document.getElementById('cookie-reject').addEventListener('click', (event) => {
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
  args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`],
});

let serviceWorker = context.serviceWorkers()[0];
if (!serviceWorker) serviceWorker = await context.waitForEvent('serviceworker', { timeout: 15000 });
const extensionId = new URL(serviceWorker.url()).hostname;

const page = await context.newPage();
const failed = [];
page.on('requestfailed', (request) => failed.push(request.url()));
await page.goto(`http://localhost:${port}/`, { waitUntil: 'networkidle', timeout: 20000 });
await page.waitForTimeout(1500);

const blocked =
  failed.some((url) => url.includes('pagead2.googlesyndication.com')) &&
  failed.some((url) => url.includes('an.yandex.ru')) &&
  failed.some((url) => url.includes('ads.youtube.com')) &&
  failed.some((url) => url.includes('stats.wp.com')) &&
  failed.some((url) => url.includes(`127.0.0.1:${secondPort}/analytics/collect`)) &&
  failed.some((url) => url.endsWith('/js/widget/ads.js')) &&
  !failed.some((url) => url.includes('/decoy/beacon')) &&
  !failed.some((url) => url.includes('downloads.js'));
const decoyAllowed =
  secondHits.some((url) => url.startsWith('/decoy/beacon')) &&
  serverHits.some((url) => url === '/downloads.js');
const cookieRejected = await page.evaluate(() =>
  document.getElementById('cookie-reject')?.dataset.clicked === 'true',
);
const hidden = await page.evaluate(() => {
  const selectors = [
    '.ad-banner',
    '.adsbox',
    '.video-ad-container',
    '.sticky-ad-container',
    '.affiliate-ad',
  ];
  return selectors.every((selector) => {
    const node = document.querySelector(selector);
    return Boolean(node && getComputedStyle(node).display === 'none');
  });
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

const popup = await context.newPage();
await popup.goto(`chrome-extension://${extensionId}/popup.html`, { waitUntil: 'domcontentloaded', timeout: 20000 });
const popupOk = (await popup.title()) === 'DinoBlock';

await context.close();
second.close();
server.close();

const result = {
  blocked,
  decoyAllowed,
  cookieRejected,
  hidden,
  fingerprintDisabled,
  fingerprintEnabled,
  popupOk,
};
if (!blocked || !decoyAllowed || !cookieRejected || !hidden || !fingerprintDisabled || !fingerprintEnabled || !popupOk) {
  console.error(JSON.stringify({ ...result, failed, secondHits }, null, 2));
  process.exit(1);
}
console.log('DinoBlock E2E passed:', JSON.stringify(result));
