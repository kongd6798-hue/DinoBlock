# Changelog

## 1.7.0

Detection and fingerprinting cleanup, YouTube playback compatibility fix, and broader consent dialog discovery. No new bundled network rules; bundled rules stay at 410.

- Removed extension-named page artifacts. DinoBlock no longer writes `data-dinoblock-detection`, `data-dinoblock-fingerprint`, `data-dinoblock-gpc`, or `data-dinoblock-youtube` attributes, the `dinoblock-cosmetic-style` style id, or `data-dinoblock-hidden` attributes on hidden ad elements. The cosmetic engine now tracks hidden elements in memory, and its style element has no extension-specific id.
- Removed extension-named page globals. The YouTube page script no longer sets `window.__dinoblockYoutubePage` or a `__dinoblockPatched` property on XHR objects (it uses a `WeakSet`), and the shortener popup guard no longer sets `window.__dinoblockPopupGuard`. Page-world settings are sent through custom events and kept in memory.
- Removed the `isInlinePlaybackNoAd` player-request flag from the YouTube page script. Live checks in 1.5.0 linked that flag to invalid stream URLs (bogus `expire` values, HTTP 403), fake buffering, and "Something went wrong" playback errors (3 of 3 active-window runs with the flag, 0 of 7 without it). DinoBlock now only prunes ad metadata from player responses and Shorts ad entries. Outgoing fetch and XHR request bodies are left unchanged. This fixes an extension-caused playback failure; it does not bypass YouTube's own adblock warnings or access restrictions.
- Extended consent dialog discovery to open shadow roots: consent containers inside open shadow roots are now found, in addition to reject buttons inside shadow roots of containers already in the document. The walk is bounded to three levels and 3,000 elements.
- Updated tests: unit tests check that player request bodies stay unchanged; E2E checks that hidden ad elements are hidden by page CSS with no extension-named DOM attributes, globals, or style id, and that a consent container inside an open shadow root is rejected. The E2E matrix now checks that YouTube player request bodies contain no `isInlinePlaybackNoAd` flag.
- Updated README, FEATURES, TESTING, LIMITATIONS, and ARCHITECTURE.
- Verified in Playwright Chromium 161: `npm run test:all` passes (typecheck, 52 unit tests, build, E2E matrix including live Update Manager).
- Live check in headed branded Google Chrome 159.0.8154.113 on 2027-01-01 with the unpacked 1.7.0 build and default settings, three full runs: initial playback, seeking, subtitles, a 10-item playlist with the next video, Shorts, and a YouTube site exception all passed. One Shorts sample in one run looped from 4.47 s back to 0.24 s while still playing; this is recorded as PARTIAL because the check cannot distinguish a loop from a restart. Out-of-range `expire` media responses occurred both with the extension and in a no-extension baseline while playback continued. Mid-roll ads after a longer watch period, live streams, embedded players, fullscreen controls, and signed-in playback were NOT TESTED. See TESTING.md, YouTube playback check.

## 1.6.0

Advanced privacy controls and adblock-detection resistance. No new bundled network rules; bundled rules stay at 410.

- Added adblock detection resistance. A packaged MAIN-world script (`detection-page.ts`) runs at `document_start` on web pages. When the setting is on (default), DinoBlock reports normal visible size, style, and rectangles for hidden known bait elements (for example `.adsbox`, `.ad-banner`, `.pub_300x250`, `#ad-banner`, and `ins.adsbygoogle`) that adblock-detection scripts probe. Ads stay hidden by CSS. Normal page elements keep their real values. The setting has a global switch and a per-site `detectionResistance` exception. It covers common bait checks only and is not claimed to make adblock use invisible.
- Expanded the bait selector list with selectors observed on detector sites and not covered before: `.ad-slot`, `.ad-unit`, `.adbox-300x250`, `.adbox-468x60`, `.ad300x250`, `.ad-widget`, `#ad7280`, and `#ad-placement`. The unit test now checks that each selector is in the list, and the E2E check also covers `.ad-slot` and `.ad-unit`. Resistance still applies only to hidden elements that match the list.
- Added optional cross-site referrer trimming (off by default). When enabled, one dynamic declarativeNetRequest `modifyHeaders` rule (ID 9100) removes the `Referer` header from third-party subresource requests. Main-frame navigation keeps its Referer. Paused sites and per-site `referrer` exceptions keep their Referer. The rule needs optional HTTP/HTTPS host access; without that permission the rule does not apply.
- Fixed rule validation so a `modifyHeaders` entry with operation `remove` no longer requires a value; `set` and `append` still require one.
- Added options controls, English and Italian locale strings, and site exception fields for both features.
- Added unit tests for bait matching, safe defaults, per-site exceptions, the referrer rule and its exclusions, and header-removal validation. Extended the E2E checks for detection resistance on and off, real hidden bait elements, referrer trimming off/on/exception/cleanup in Chromium, and the new options controls. The live Update Manager E2E now derives expected stable and development versions from the current GitHub release list instead of assuming a fixed release history.
- Updated README, FEATURES, TESTING, LIMITATIONS, and ARCHITECTURE.
- Verified in Playwright Chromium 161: `npm run test:all` passes (typecheck, 52 unit tests, build, E2E matrix). The detection resistance test confirms hidden bait elements report fake visible values with the setting on and real `display: none` with the setting off. The referrer test confirms the header is present with the rule off, removed on a third-party image request with the rule on, kept on a site exception, and the rule is removed when the feature is turned off. These tests do not prove that every adblock detector or website is bypassed. A synthetic local loop of 20,000 `getComputedStyle` + `offsetHeight` + `getBoundingClientRect` reads on a normal element took 30.1 ms with detection resistance on and 28.8 ms with it off; the same reads on a hidden bait element took 84.5 ms on and 23.2 ms off. The extra work applies only to hidden elements that match bait selectors.

- Live checks on adblock-detector sites in Playwright Chromium 161 headless, with detection resistance on and off: ToolKoala verdict was unstable between runs ("Ad blocker detected" and "No ad blocker detected"), though the bait changed from "Visible" (on) to "Hidden" (off); FiveFilters reported "Ad blocking enabled!" with the setting on and off; ThePCSpy detected the blocked ad script and flagged `#myTestAd` in both cases; MicroTechSoft reported no ad blocker, and its bait (`.adbox-300x250`, `.adbox-468x60`) was not in the covered list at the time of the check (added later, not re-checked live); AdBlockTesters (single run) blocked 6 checks at baseline, 24 with the setting on, and 29 with it off. The resistance covers common bait checks only and does not make DinoBlock invisible to adblock detectors; blocked network requests and missing ad slots can still reveal it. See TESTING.md for details.

## 1.5.0

Stronger YouTube ad blocking at the source and removal of ad speed-up and mute so a late ad cannot stall playback. No new network rules; bundled rules stay at 410.

- Added a packaged MAIN-world YouTube script (`youtube-page.ts`) loaded at `document_start`. It removes ad metadata (`adPlacements`, `playerAds`, `adSlots`, `adBreakHeartbeatParams`) from `ytInitialPlayerResponse`, parsed JSON, and fetched or XHR InnerTube responses, removes Shorts ad entries, and adds `"isInlinePlaybackNoAd":true` to outgoing player requests. It is gated by the existing "Block YouTube ad requests" setting and never touches video streams or normal video data.
- Added pure helpers in `core/youtube-prune.ts` and unit tests for ad-metadata pruning, player-response wrappers, prefetch data, Shorts ad entries, and request flagging. Extended the E2E matrix with a packaged `youtube-page.js` test and updated the synthetic YouTube ad checks.
- Removed the YouTube ad speed-up and mute fallback. An ad that still appears is dismissed only with YouTube's own Skip Ad or overlay close button. DinoBlock never changes playback rate, mutes, seeks, reloads the player, or blocks `googlevideo.com` streams.
- Updated options text, locales, documentation, README, FEATURES, TESTING, LIMITATIONS, and ARCHITECTURE.
- Live checks in branded Google Chrome 159 (headed, unpacked `dist/`): a real two-part pre-roll ad played without the extension and did not start with the extension; no ad-showing samples, overlays, or Skip buttons appeared with the extension, and playback rate stayed 1. YouTube may react to the `isInlinePlaybackNoAd` request flag with fake buffering or invalid stream URLs (bogus `expire` values, HTTP 403); the player usually falls back to a valid URL in a few seconds, but playback can stall or show "Something went wrong" until reload.
- Verified in Playwright Chromium 161: `npm run test:all` passes (typecheck, 48 unit tests, build, E2E matrix including synthetic YouTube ad and packaged `youtube-page.js` checks).

## 1.4.0

Advanced privacy fixes, optional tracking-parameter cleaning, popup scriptlet protection, and a GitHub Update Manager. Bundled rules increased from 400 to 410.

- Added third-party EFF Cover Your Tracks simulator hosts (`trackersimulator.org`, `eviltracker.net`, `do-not-tracker.org`) to privacy rules. An actual EFF run now reports tracking ads blocked and invisible trackers blocked.
- Added narrow error-monitoring and ad-creative rules for AdBlock Tester gaps: `js.sentry-cdn.com`, `d2wy8f7a9ursnm.cloudfront.net`, and the path `/banners/pr_advertising_ads_banner.` for image, object, and other requests. Measured AdBlock Tester score improved from 70/100 to 87/100; obsolete Flash file loading still fails.
- Added optional tracking query-parameter cleaning (off by default). It uses 62 declarativeNetRequest redirect rules built from a reviewed allowlist of 31 tracking parameters, keeps unrelated parameters and URL fragments, and honors global and per-site opt-outs. It requires optional HTTP and HTTPS host access because redirect rules need host permission. Login, checkout, search, signed URL, and affiliate parameters are not in the allowlist.
- Added a MAIN-world popup guard scriptlet for five ad-monetized shorteners (`exe.io`, `shrinkme.io`, `shrinkearn.com`, `shorturl.at`, `clk.sh`). It wraps `window.open` only, blocks known ad hosts and unactivated cross-site popups, and preserves user-clicked links, same-site links, `about:blank`, non-HTTP(S) URLs, and OAuth/login/payment allowlisted hosts. It has a global opt-out and a per-site opt-out and never patches timers.
- Added the GitHub Update Manager. It reads official GitHub Releases metadata, compares semantic versions, supports stable and development channels, filters drafts and malformed releases, validates HTTPS official URLs, caches with ETag, checks at startup and every 24 hours, handles offline and rate-limit errors, and shows a red `!` badge plus a popup notice with release notes and Update, What's New, and Later actions. Managed installs request a Chrome update check; unpacked installs open the official release asset and explain the manual update. It never claims a completed update or self-updates.
- Added per-site `scriptlets` and `queryCleaning` exceptions, settings, options UI, and English and Italian locale strings.
- Added unit tests for update version/security/fetch logic, query-cleaning rules and exceptions, and popup guard decisions. Added an E2E regression matrix covering scriptlet registration and runtime guard behavior, query cleaning on redirects, searches, login, affiliate, signed URLs, fragments, exceptions, and live Update Manager behavior.
- Updated README, FEATURES, TESTING, LIMITATIONS, ARCHITECTURE, options documentation, and privacy documentation.
- Strengthened YouTube protection without changing version 1.4.0: added four YouTube ad rules (`/api/stats/delayplay`, `youtubei.googleapis.com/youtubei/v1/player/ad_break`, `googletagservices.com`, and `2mdn.net`), more ad-slot and player-overlay selectors, skip/overlay close-button retries, and mute-and-speed handling for ads while they play. Normal video playback rate and mute state are restored when the ad ends. DinoBlock still never seeks inside a video, reloads the player, or blocks googlevideo.com streams.
- Verified in Playwright Chromium 161: EFF default blocks tracking ads and invisible trackers, measured fingerprint baseline 16.67 bits (nearly unique) vs optional fingerprinting plus GPC 18.26 bits (unique); AdBlock Tester 87/100; synthetic YouTube ad test passes; `npm run test:all` passes.

## 1.3.0

Expanded privacy and tracking protection after auditing the Super Adblock Test benchmark and v1.2.0 results.

- Added curated filtering domains and rulesets for affiliate tracking, email marketing trackers, live chat widgets, consent manager scripts, A/B testing, identity resolution, fingerprinting, error tracking, cryptominers, social trackers, video ad servers, and OEM telemetry. Bundled rules increased from 228 to 400.
- Added `email` ruleset (enabled by default), optional `livechat` ruleset (off by default), and optional `consent` ruleset (off by default). Each has per-site privacy exception coverage.
- Blocked popup ad domains for subresource requests as well as main-frame popups.
- Kept `s.youtube.com`, `redirector.googlevideo.com`, and `ssl.p.jwpcdn.com` unblocked to preserve YouTube and JW Player playback.
- Added Global Privacy Control as an explicit, off-by-default user setting. When enabled, it sets `navigator.globalPrivacyControl` and adds a dynamic `Sec-GPC: 1` request header rule. The header needs optional HTTPS host access; Chrome prompts for it.
- Improved cookie consent rejection with more known CMP containers and buttons, open shadow-root support, and more multilingual reject labels. Accept-like labels are still rejected by the anchored allow-list.
- Updated Chrome Privacy Sandbox guidance: Chrome 153 deprecated Topics, Protected Audience, Attribution Reporting, and related APIs, with removal planned for later Chrome versions. DinoBlock does not override browser APIs.
- Updated README, FEATURES, TESTING, LIMITATIONS, ARCHITECTURE, options text, locales, and documentation for v1.3.0 and measured results.
- Measured in Playwright Chromium 161: Super Adblock Test 95% default (465/482) and 99% with consent and live-chat options on (479/482); TurtleCute 100% (130/130); Maurizio Fonte network 29/29, cosmetic 8/8, device telemetry 25/25; AdBlockBench 83/100 default and 94/100 with optional fingerprinting and GPC (network 100, cosmetic 100, API 65; only Privacy Sandbox APIs still leaked).
- Added unit and end-to-end tests for new rules, optional rulesets, site privacy exceptions, GPC JavaScript behavior and header-rule creation, shadow-DOM consent buttons, and multilingual reject labels.

## 1.2.0

Expanded real filtering coverage and privacy documentation after v1.1.0 benchmark audit.

- Added curated ad and tracker domains for confirmed gaps: Amazon ad analytics, AdColony, Freshworks Freshmarketer, Lucky Orange, Bugsnag, Sentry, LinkedIn, Reddit, TikTok, Twitter/X, Pinterest, Yahoo, Yandex, Unity Ads, and device-maker telemetry endpoints requested by web content.
- Added `ads.youtube.com` to ad and YouTube rulesets.
- Added precise regex script-path rules for `ads.js` and `pagead.js`. They match exact script filenames without matching names such as `downloads.js`.
- Extended filter entries and static/dynamic rule builders to support regex filters, including per-site ad exceptions for regex rules.
- Expanded unit and end-to-end tests for new tracker domains, regex script rules, decoy script allowance, cookie rejection, and consistent optional fingerprinting readbacks.
- Documented evaluated but unsupported fingerprinting surfaces: canvas `toDataURL`/`toBlob`, WebGL, fonts, hardware, and screen metrics.
- Added clearer browser-level guidance for Chrome Ad privacy settings and Global Privacy Control limits.
- Updated benchmark documentation with v1.2.0 measurements: AdBlockBench 83/100 default and 92/100 with optional fingerprinting; TurtleCute 100% (from 35%); Maurizio Fonte network 29/29, cosmetic 8/8, device telemetry list coverage 22/25.

## 1.1.0

Targeted network, cosmetic, and optional fingerprinting improvements based on AdBlockBench 1.1.0 results.

- Added cosmetic selectors for video pre-roll, sticky anchor, and affiliate ad containers.
- Added the `openfpcdn.io` domain for FingerprintJS scripts.
- Added targeted third-party privacy path rules for `/analytics/collect`, `/matomo.js`, and `/matomo.php`.
- Added optional experimental fingerprinting protection for canvas and audio readbacks. It is off by default and has per-site exceptions.
- Added browser-level documentation for Privacy Sandbox and Global Privacy Control limits.
- Expanded unit and end-to-end regression tests for dynamic cosmetic elements, privacy path rules, decoys, and optional fingerprinting protection.
- Updated benchmark results and limitation documentation.

## 1.0.1

Targeted filtering improvements from the v1.0.0 benchmark audit.

- Added network rules for eight browser tracker and advertising endpoints that previously passed.
- Added cosmetic selectors for four benchmark ad boxes.
- Added regression coverage for the new selectors and domains.

## 1.0.0

Initial DinoBlock release.
