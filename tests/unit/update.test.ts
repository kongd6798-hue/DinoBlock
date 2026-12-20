import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GITHUB_RELEASES_API,
  UpdateError,
  chooseUpdateAction,
  compareVersions,
  createDefaultUpdateState,
  evaluateReleases,
  fetchGithubReleases,
  isOfficialAssetUrl,
  isOfficialReleaseUrl,
  isUpdateAvailable,
  normalizeGithubRelease,
  normalizeGithubReleases,
  normalizeUpdateState,
  parseVersion,
  pickBestRelease,
  shouldRunScheduledCheck,
  updateStateAfterFailure,
  type FetchLike,
  type FetchResponseLike,
} from '../../src/core/update';
import type { ReleaseInfo } from '../../src/core/types';

function release(tag: string, options: { prerelease?: boolean; draft?: boolean; assets?: unknown[]; url?: string } = {}) {
  const prerelease = options.prerelease === true || tag.includes('-');
  return {
    tag_name: tag,
    name: `DinoBlock ${tag}`,
    draft: options.draft === true,
    prerelease,
    body: `Notes for ${tag}`,
    published_at: '2026-12-20T12:00:00Z',
    html_url: options.url ?? `https://github.com/kongd6798-hue/DinoBlock/releases/tag/${tag}`,
    assets: options.assets ?? [
      {
        name: `dinoblock-${tag.replace(/^v/, '').split('-')[0]}.zip`,
        browser_download_url: `https://github.com/kongd6798-hue/DinoBlock/releases/download/${tag}/dinoblock-${tag.replace(/^v/, '').split('-')[0]}.zip`,
        size: 1234,
        digest: 'sha256:' + 'a'.repeat(64),
      },
    ],
  };
}

function fakeResponse(status: number, body: unknown, headers: Record<string, string> = {}): FetchResponseLike {
  const lower = Object.fromEntries(Object.entries(headers).map(([key, value]) => [key.toLowerCase(), value]));
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name) => lower[name.toLowerCase()] ?? null },
    json: async () => {
      if (typeof body === 'string') return JSON.parse(body);
      return body;
    },
  };
}

test('semantic versions compare numerically and handle pre-releases', () => {
  assert.deepEqual(parseVersion('v1.4.0'), { major: 1, minor: 4, patch: 0, prerelease: [] });
  assert.deepEqual(parseVersion('1.4.0-beta.2')?.prerelease, ['beta', '2']);
  assert.equal(parseVersion('1.4'), null);
  assert.equal(parseVersion('release-1.4.0'), null);
  assert.equal(parseVersion('1.4.0.1'), null);
  assert.ok(compareVersions('1.10.0', '1.9.9') > 0, 'minor version must compare numerically');
  assert.ok(compareVersions('2.0.0', '1.99.99') > 0);
  assert.ok(compareVersions('1.4.0-beta.10', '1.4.0-beta.2') > 0);
  assert.ok(compareVersions('1.4.0-beta.2', '1.4.0') < 0);
  assert.ok(compareVersions('1.4.0-alpha', '1.4.0-beta') < 0);
  assert.equal(compareVersions('v1.4.0', '1.4.0'), 0);
});

test('newer release found and no newer release available', () => {
  const releases = normalizeGithubReleases([release('v1.3.0'), release('v1.4.0'), release('v1.2.0')]);
  assert.equal(evaluateReleases(releases, '1.3.0', 'stable').status, 'available');
  assert.equal(evaluateReleases(releases, '1.3.0', 'stable').latest?.version, '1.4.0');
  assert.equal(evaluateReleases(releases, '1.4.0', 'stable').status, 'up_to_date');
  assert.equal(evaluateReleases(releases, '1.5.0', 'stable').status, 'up_to_date');
});

test('stable channel ignores pre-releases while development channel accepts them', () => {
  const releases = normalizeGithubReleases([
    release('v1.4.0'),
    release('v1.5.0-beta.1', { prerelease: true }),
  ]);
  assert.equal(pickBestRelease(releases, 'stable')?.version, '1.4.0');
  assert.equal(pickBestRelease(releases, 'development')?.version, '1.5.0-beta.1');
  assert.equal(evaluateReleases(releases, '1.4.0', 'stable').status, 'up_to_date');
  assert.equal(evaluateReleases(releases, '1.4.0', 'development').status, 'available');
});

test('invalid release metadata, drafts, malformed tags, and unsafe URLs are rejected or sanitized', () => {
  assert.equal(normalizeGithubRelease(release('not-a-version')), null);
  assert.equal(normalizeGithubRelease(release('v1.4.0', { draft: true })), null);
  assert.equal(normalizeGithubRelease(null), null);
  assert.throws(() => normalizeGithubReleases({ message: 'bad' }), (error: unknown) => error instanceof UpdateError && error.code === 'invalid_response');
  assert.throws(
    () => normalizeGithubReleases([{ tag_name: 'bad-tag' }, { tag_name: 'v1.2' }]),
    (error: unknown) => error instanceof UpdateError && error.code === 'invalid_response',
  );
  assert.deepEqual(normalizeGithubReleases([]), []);

  const sanitized = normalizeGithubReleases([
    release('v1.4.0', {
      url: 'http://evil.example/DinoBlock',
      assets: [
        { name: 'evil.zip', browser_download_url: 'https://evil.example/evil.zip', size: 10 },
        { name: 'other.txt', browser_download_url: 'https://github.com/kongd6798-hue/DinoBlock/releases/download/v1.4.0/other.txt', size: 10 },
      ],
    }),
  ]);
  assert.equal(sanitized[0]?.url, 'https://github.com/kongd6798-hue/DinoBlock/releases/tag/v1.4.0');
  assert.equal(sanitized[0]?.asset, null);
  assert.ok(isOfficialReleaseUrl(sanitized[0]?.url));
  assert.equal(isOfficialReleaseUrl('http://github.com/kongd6798-hue/DinoBlock/releases/tag/v1.4.0'), false);
  assert.equal(isOfficialAssetUrl('https://github.com/another/repo/releases/download/v1/x.zip'), false);
  assert.equal(isOfficialAssetUrl('https://github.com/kongd6798-hue/DinoBlock/releases/download/v1/x.zip'), true);
});

test('GitHub fetcher handles valid, cached, invalid, offline, and rate-limit responses', async () => {
  const calls: Array<{ url: string; init?: Parameters<FetchLike>[1] }> = [];
  const okFetch: FetchLike = async (url, init) => {
    calls.push({ url, init });
    return fakeResponse(200, [release('v1.4.0')], { etag: '"abc"' });
  };
  const ok = await fetchGithubReleases(okFetch, { etag: '"old"' });
  assert.equal(calls[0]?.url, GITHUB_RELEASES_API);
  assert.equal(calls[0]?.init?.headers?.['If-None-Match'], '"old"');
  assert.ok(calls[0]?.url.startsWith('https://api.github.com/'));
  assert.equal(ok.releases[0]?.version, '1.4.0');
  assert.equal(ok.etag, '"abc"');

  const cached = await fetchGithubReleases(async () => fakeResponse(304, null), { etag: '"abc"' });
  assert.equal(cached.notModified, true);

  await assert.rejects(
    fetchGithubReleases(async () => { throw new TypeError('Failed to fetch'); }),
    (error: unknown) => error instanceof UpdateError && error.code === 'offline',
  );
  await assert.rejects(
    fetchGithubReleases(async () => fakeResponse(200, 'not json')),
    (error: unknown) => error instanceof UpdateError && error.code === 'invalid_response',
  );
  await assert.rejects(
    fetchGithubReleases(async () => fakeResponse(500, { message: 'server error' })),
    (error: unknown) => error instanceof UpdateError && error.code === 'http_error',
  );
  await assert.rejects(
    fetchGithubReleases(async () => fakeResponse(403, { message: 'rate limit' }, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '2000000000' }), { now: 1_000 }),
    (error: unknown) => error instanceof UpdateError && error.code === 'rate_limited' && error.retryAt === 2_000_000_000_000,
  );
  await assert.rejects(
    fetchGithubReleases(async () => fakeResponse(429, { message: 'too many' }, { 'retry-after': '120' }), { now: 1_000 }),
    (error: unknown) => error instanceof UpdateError && error.code === 'rate_limited' && error.retryAt === 121_000,
  );
});

test('update state normalization verifies installed version, channel, cache, and dismissed version', () => {
  const releaseInfo = normalizeGithubReleases([release('v1.4.0')])[0] as ReleaseInfo;
  const available = normalizeUpdateState(
    {
      channel: 'stable',
      status: 'available',
      latest: releaseInfo,
      checkedAt: 100,
      dismissedVersion: '1.4.0',
    },
    '1.3.0',
    'stable',
  );
  assert.equal(available.status, 'available');
  assert.equal(isUpdateAvailable(available), true);
  assert.equal(available.dismissedVersion, '1.4.0');

  const afterInstall = normalizeUpdateState(available, '1.4.0', 'stable');
  assert.equal(afterInstall.status, 'up_to_date');
  assert.equal(isUpdateAvailable(afterInstall), false);

  const switched = normalizeUpdateState(available, '1.3.0', 'development');
  assert.equal(switched.channel, 'development');
  assert.equal(switched.latest, null);
  assert.equal(switched.status, 'idle');

  const defaults = createDefaultUpdateState('1.4.0');
  assert.equal(defaults.status, 'idle');
  assert.equal(isUpdateAvailable(defaults), false);
});

test('failed checks keep a verified update and respect retry limits', () => {
  const releaseInfo = normalizeGithubReleases([release('v1.4.0')])[0] as ReleaseInfo;
  const previous = {
    ...createDefaultUpdateState('1.3.0', 'stable'),
    status: 'available' as const,
    latest: releaseInfo,
    checkedAt: 10,
  };
  const offline = updateStateAfterFailure(previous, new UpdateError('offline', 'offline'), '1.3.0', 'stable');
  assert.equal(offline.status, 'offline');
  assert.equal(isUpdateAvailable(offline), true);
  assert.equal(offline.latest?.version, '1.4.0');

  const limited = updateStateAfterFailure(previous, new UpdateError('rate_limited', 'limit', 5_000), '1.3.0', 'stable');
  assert.equal(limited.status, 'rate_limited');
  assert.equal(limited.retryAt, 5_000);
  assert.equal(shouldRunScheduledCheck(limited, 4_000), false);

  const now = 1_000_000_000;
  assert.equal(shouldRunScheduledCheck({ ...previous, checkedAt: now - 1000 }, now), false);
  assert.equal(shouldRunScheduledCheck({ ...previous, checkedAt: now - 25 * 60 * 60 * 1000 }, now), true);
  assert.equal(shouldRunScheduledCheck({ ...previous, status: 'checking' }, now), false);
});

test('update action uses managed updates when available and the official download for unpacked installs', () => {
  const releaseInfo = normalizeGithubReleases([release('v1.4.0')])[0] as ReleaseInfo;
  const unpacked = chooseUpdateAction('development', 'no_update', releaseInfo);
  assert.equal(unpacked.action, 'open-download');
  assert.equal(unpacked.url, releaseInfo.asset?.url);
  assert.equal(unpacked.messageKey, 'popupUpdateUnpackedHelp');

  const managed = chooseUpdateAction('normal', 'update_available', releaseInfo);
  assert.equal(managed.action, 'managed-update-started');
  assert.equal(managed.url, undefined);
  assert.equal(managed.messageKey, 'popupUpdateManaged');

  const fallback = chooseUpdateAction('normal', 'no_update', releaseInfo);
  assert.equal(fallback.action, 'open-download');
  assert.equal(fallback.messageKey, 'popupUpdateFallbackHelp');

  const noAsset = chooseUpdateAction('development', 'no_update', { ...releaseInfo, asset: null });
  assert.equal(noAsset.action, 'open-release');
  assert.equal(noAsset.url, releaseInfo.url);
});
