import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'src');
const staticDir = path.join(src, 'static');
const dist = path.join(root, 'dist');
const branding = path.join(root, 'branding');

const SUBRESOURCE_TYPES = [
  'script',
  'image',
  'xmlhttprequest',
  'sub_frame',
  'stylesheet',
  'font',
  'media',
  'websocket',
  'ping',
  'other',
  'object',
  'csp_report',
];

function urlFilterFor(entry) {
  if (entry.urlFilter) return entry.urlFilter;
  if (!entry.domain) return '*';
  return entry.path ? `||${entry.domain}${entry.path}` : `||${entry.domain}^`;
}

function buildRuleset(entries, category) {
  const isPopup = category === 'popups';
  const isYoutube = category === 'youtube';
  return entries.map((entry, index) => {
    const condition = {
      ...(entry.regexFilter ? { regexFilter: entry.regexFilter } : { urlFilter: urlFilterFor(entry) }),
      resourceTypes: entry.resourceTypes?.length
        ? [...entry.resourceTypes]
        : isPopup
          ? ['main_frame', ...SUBRESOURCE_TYPES]
          : [...SUBRESOURCE_TYPES],
    };
    if (entry.domainType) condition.domainType = entry.domainType;
    if (isYoutube) condition.initiatorDomains = ['youtube.com', 'youtu.be', 'youtube-nocookie.com'];
    return {
      id: index + 1,
      priority: isYoutube ? 2 : 1,
      action: { type: 'block' },
      condition,
    };
  });
}

function validateRuleset(name, rules) {
  if (!Array.isArray(rules) || rules.length === 0) throw new Error(`Ruleset ${name} is empty.`);
  if (rules.length > 30_000) throw new Error(`Ruleset ${name} exceeds 30,000 rules.`);
  const ids = new Set();
  for (const rule of rules) {
    if (!Number.isInteger(rule.id) || rule.id < 1) throw new Error(`Ruleset ${name} has an invalid id.`);
    if (ids.has(rule.id)) throw new Error(`Ruleset ${name} has duplicate id ${rule.id}.`);
    ids.add(rule.id);
    const hasUrlFilter = typeof rule.condition?.urlFilter === 'string';
    const hasRegexFilter = typeof rule.condition?.regexFilter === 'string';
    if (hasUrlFilter === hasRegexFilter) {
      throw new Error(`Ruleset ${name} needs exactly one of urlFilter or regexFilter.`);
    }
    if (hasUrlFilter && (!rule.condition.urlFilter || /\s/.test(rule.condition.urlFilter))) {
      throw new Error(`Ruleset ${name} has an invalid urlFilter.`);
    }
    if (hasRegexFilter) {
      if (!rule.condition.regexFilter || rule.condition.regexFilter.length > 1000) {
        throw new Error(`Ruleset ${name} has an invalid regexFilter.`);
      }
      new RegExp(rule.condition.regexFilter);
    }
    if (!Array.isArray(rule.condition.resourceTypes) || rule.condition.resourceTypes.length === 0) {
      throw new Error(`Ruleset ${name} has no resource types.`);
    }
  }
}

async function main() {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const data = JSON.parse(await readFile(path.join(src, 'filtering', 'data', 'domains.json'), 'utf8'));

  await rm(dist, { recursive: true, force: true });
  await mkdir(dist, { recursive: true });

  // Static pages, styles, locales, and manifest.
  await cp(staticDir, dist, { recursive: true });

  // Icons and brand assets.
  await mkdir(path.join(dist, 'icons'), { recursive: true });
  await cp(path.join(branding, 'png'), path.join(dist, 'icons'), { recursive: true });
  await mkdir(path.join(dist, 'branding'), { recursive: true });
  for (const file of ['icon.svg', 'icon-dark.svg', 'icon-light.svg', 'mark.svg', 'logo.svg', 'logo-dark.svg', 'logo-light.svg']) {
    await cp(path.join(branding, file), path.join(dist, 'branding', file));
  }

  // Static declarativeNetRequest rulesets.
  await mkdir(path.join(dist, 'rules'), { recursive: true });
  const rulesets = {
    ads: buildRuleset(data.ads, 'ads'),
    popups: buildRuleset(data.popups, 'popups'),
    privacy: buildRuleset(data.privacy, 'privacy'),
    email: buildRuleset(data.email, 'email'),
    livechat: buildRuleset(data.livechat, 'livechat'),
    consent: buildRuleset(data.consent, 'consent'),
    youtube: buildRuleset(data.youtube, 'youtube'),
  };
  for (const [name, rules] of Object.entries(rulesets)) {
    validateRuleset(name, rules);
    await writeFile(path.join(dist, 'rules', `${name}.json`), JSON.stringify(rules));
  }

  // Manifest version follows package.json.
  const manifest = JSON.parse(await readFile(path.join(staticDir, 'manifest.json'), 'utf8'));
  manifest.version = pkg.version;
  await writeFile(path.join(dist, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');

  // Bundle TypeScript entry points. No remote code and no inline scripts.
  await build({
    entryPoints: {
      background: path.join(src, 'background', 'service-worker.ts'),
      content: path.join(src, 'content', 'index.ts'),
      'detection-page': path.join(src, 'content', 'detection-page.ts'),
      'fingerprint-page': path.join(src, 'content', 'fingerprint-page.ts'),
      'scriptlets-page': path.join(src, 'content', 'scriptlets-page.ts'),
      'youtube-page': path.join(src, 'content', 'youtube-page.ts'),
      popup: path.join(src, 'popup', 'popup.ts'),
      options: path.join(src, 'options', 'options.ts'),
    },
    bundle: true,
    format: 'iife',
    target: ['chrome120'],
    outdir: dist,
    minify: true,
    legalComments: 'none',
    logLevel: 'info',
  });

  const required = [
    'manifest.json',
    'background.js',
    'content.js',
    'detection-page.js',
    'fingerprint-page.js',
    'scriptlets-page.js',
    'youtube-page.js',
    'popup.js',
    'popup.html',
    'options.js',
    'options.html',
    'rules/ads.json',
    'rules/popups.json',
    'rules/privacy.json',
    'rules/email.json',
    'rules/livechat.json',
    'rules/consent.json',
    'rules/youtube.json',
    'icons/icon-16.png',
    'icons/icon-32.png',
    'icons/icon-48.png',
    'icons/icon-128.png',
    '_locales/en/messages.json',
    '_locales/it/messages.json',
  ];
  for (const file of required) {
    await readFile(path.join(dist, file));
  }

  const totalRules = Object.values(rulesets).reduce((sum, rules) => sum + rules.length, 0);
  console.log(`Built DinoBlock ${pkg.version} in dist/ (${totalRules} bundled network rules)`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
