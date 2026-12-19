import http from 'node:http';
import { chromium } from 'playwright-core';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const extensionPath = path.join(root, 'dist');

const server = http.createServer((req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.end('<!doctype html><title>DinoBlock E2E</title><img src="https://pagead2.googlesyndication.com/pagead/imgad?id=1"><img src="https://an.yandex.ru/system/context.js"><div class="ad-banner">ad</div><div class="adsbox">ad</div>');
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
await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle', timeout: 20000 });
await page.waitForTimeout(1000);

const blocked = failed.some((url) => url.includes('pagead2.googlesyndication.com')) &&
  failed.some((url) => url.includes('an.yandex.ru'));
const hidden = await page.evaluate(() => {
  const banner = document.querySelector('.ad-banner');
  const box = document.querySelector('.adsbox');
  return Boolean(
    banner && getComputedStyle(banner).display === 'none' &&
      box && getComputedStyle(box).display === 'none',
  );
});

const popup = await context.newPage();
await popup.goto(`chrome-extension://${extensionId}/popup.html`, { waitUntil: 'domcontentloaded', timeout: 20000 });
const popupOk = (await popup.title()) === 'DinoBlock';

await context.close();
server.close();

if (!blocked || !hidden || !popupOk) {
  console.error(JSON.stringify({ blocked, hidden, popupOk, failed }, null, 2));
  process.exit(1);
}
console.log('DinoBlock E2E passed:', JSON.stringify({ blocked, hidden, popupOk }));
