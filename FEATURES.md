# Features

DinoBlock is an independent Manifest V3 extension in the DinoLinux project family. DinoLinux is not required to use DinoBlock.

## Ad blocking

- Network blocking with declarativeNetRequest for curated ad, popup, privacy, email, live chat, consent, and YouTube rulesets.
- Popup ad domains are blocked for both main-frame popups and subresource requests such as scripts and beacons.
- Cosmetic hiding for common ad containers, video pre-roll slots, sticky anchor banners, affiliate blocks, sponsored cards, and native ad widgets.
- Automatic handling of repeated DOM changes and late-inserted ad elements.
- Generic script-path rules for `ads.js` and `pagead.js` script requests. These use precise path regexes and do not match names such as `downloads.js`.
- Custom Adblock Plus style network rules and custom cosmetic rules.

## Tracking protection

- Curated privacy domains for analytics, measurement, social pixels, session replay, error trackers, and browser or device telemetry.
- Added coverage for Amazon ad analytics endpoints, AdColony, Freshworks Freshmarketer, Lucky Orange subdomains, Bugsnag, Sentry, LinkedIn, Reddit, TikTok, Pinterest, Yahoo, Yandex, Unity Ads, and device-maker telemetry endpoints requested by web content.
- Targeted third-party path rules for known analytics scripts and collection endpoints:
  - `/analytics/collect` for beacon and collection requests.
  - `/matomo.js` and `/matomo.php` for Matomo tracking scripts and endpoints.
- Affiliate network tracking hosts, identity resolution, fingerprinting, A/B testing, error tracking, cryptominer, social tracker, video ad server, and OEM telemetry endpoints. Affiliate hosts are blocked for subresources only, so product-link navigation is preserved.
- Optional email marketing tracker ruleset (on by default). It covers third-party pixels, click trackers, and messaging scripts in web pages. It does not read email inboxes.
- Optional live chat widget ruleset (off by default) and consent manager script ruleset (off by default). Site privacy exceptions cover both.
- Optional Global Privacy Control setting (off by default): sets `navigator.globalPrivacyControl` and adds a dynamic `Sec-GPC: 1` header rule. The header needs optional HTTPS host access.
- Third-party EFF Cover Your Tracks simulator hosts (`trackersimulator.org`, `eviltracker.net`, `do-not-tracker.org`) and narrow error-monitoring and ad-creative rules for `js.sentry-cdn.com`, `d2wy8f7a9ursnm.cloudfront.net`, and `/banners/pr_advertising_ads_banner.`.
- Optional cross-site referrer trimming (off by default): one declarativeNetRequest header rule removes the `Referer` header from third-party subresource requests. Main-frame navigation keeps its Referer. Honors paused sites and per-site `referrer` exceptions. Needs optional HTTP and HTTPS host access.
- Optional tracking query-parameter cleaning (off by default): removes only a reviewed allowlist of 31 tracking parameters using declarativeNetRequest redirect rules, keeps unrelated parameters and fragments, and honors global opt-out, paused sites, and per-site exceptions. Needs optional HTTP and HTTPS host access.
- Optional filter subscriptions for EasyList, EasyPrivacy, and EasyList Cookie. Subscriptions are disabled by default.

## Detection resistance

- On by default. A packaged MAIN-world script reports normal visible size, style, and rectangles for hidden elements that match known adblock-detection bait selectors (for example `.adsbox`, `.ad-banner`, `.ad-slot`, `.ad-unit`, `.adbox-300x250`, `.adbox-468x60`, `.pub_300x250`, `#ad-banner`, and `ins.adsbygoogle`). Ads stay hidden by CSS, and normal page elements keep their real values.
- Covers common bait checks only. It is not a general anti-detection tool and does not promise adblock invisibility. It can be turned off globally or with a per-site `detectionResistance` exception.
- Keeps state in memory and writes no extension-named DOM attributes or globals. DinoBlock does not write branded style ids, `data-dinoblock-hidden` markers, or `window.__dinoblock*` flags into pages.

## YouTube protection

- Blocks known YouTube ad requests, including `ads.youtube.com`, `/api/stats/delayplay`, `/youtubei/v1/player/ad_break`, `googletagservices.com`, and `2mdn.net`, when YouTube is the page.
- Removes YouTube ad metadata (`adPlacements`, `playerAds`, `adSlots`, `adBreakHeartbeatParams`) from inline player data, parsed JSON, and fetched or XHR InnerTube responses before the player reads it. Shorts ad entries in reel sequences are removed too.
- Does not modify outgoing player request bodies. The `isInlinePlaybackNoAd` request flag was removed in 1.7.0 because live checks linked it to invalid stream URLs and playback errors.
- This page script is active only while the "Block YouTube ad requests" setting is on and never touches video streams or normal video data.
- Does not hide, dismiss, or bypass YouTube's own adblock warnings or access restrictions. If playback is restricted, use the YouTube site exception or turn off YouTube protection.
- Hides homepage, sidebar, in-feed, Shorts, masthead, and player ad slots and overlays, including `.ytp-ad-player-overlay-instream-info`, `.ytp-ad-overlay-slot`, and `.ytp-ad-module`.
- Clicks YouTube's own Skip Ad and overlay close buttons when they appear.
 - DinoBlock never changes the playback speed or mute state, so a late ad cannot stall normal playback. It never seeks inside a video or reloads the player.
- Does not block googlevideo.com video streams and does not rewrite the YouTube player.

## Cookies and distractions

- Automatic rejection of optional cookies where a clear reject control exists. Covers more consent manager containers and buttons, consent containers inside open shadow roots, open shadow roots of containers, and multilingual reject labels.
- Never clicks Accept on optional cookie banners.
- Optional consent manager script blocking (off by default). It does not give consent and can hide a site's consent choices.
- Hides newsletter popups, promotional overlays, exit-intent popups, social widgets, and custom notification prompts.
- Security warnings, sign-in dialogs, and mandatory consent dialogs are not targeted.

## Privacy and site controls

- Per-site exceptions for protection, ads, YouTube, cookies, distractions, privacy, fingerprinting, scriptlets, query cleaning, detection resistance, and referrer trimming.
- Local statistics for ads, trackers, cookies, distractions, and YouTube events.
- Optional experimental fingerprinting protection:
  - Off by default.
  - Adds small deterministic noise to canvas `getImageData` and audio `getChannelData` readbacks.
  - Produces the same readout for repeated calls with the same inputs in one page.
  - Can be disabled per website.
  - Covers canvas `getImageData` and audio `getChannelData` only. It does not change canvas `toDataURL` or `toBlob`, WebGL, fonts, hardware, or screen metrics.
- Optional Global Privacy Control: off by default, user-controlled, sets the JavaScript property and dynamic `Sec-GPC` header rule, and does not claim legal compliance. Dedicated Worker globals are not patched.

## Popup guard scriptlet

- On by default for the HTTPS hosts `exe.io`, `shrinkme.io`, `shrinkearn.com`, `shorturl.at`, and `clk.sh` (root and `www`).
- Wraps `window.open` only. Blocks known ad hosts and unactivated cross-site popups.
- Preserves user-clicked links, same-site links, `about:blank`, non-HTTP(S) URLs, and allowlisted login, OAuth, and payment hosts.
- Global opt-out in Privacy controls and per-site `scriptlets` exception in Website controls.

## Update Manager

- Checks the official GitHub Releases API `https://api.github.com/repos/kongd6798-hue/DinoBlock/releases?per_page=30` at startup and every 24 hours, with a manual check button.
- Stable and development channels. Stable ignores pre-releases; development includes them.
- Semantic version comparison, draft and malformed release filtering, official HTTPS URL validation, ETag caching, offline and rate-limit handling.
- Red `!` toolbar badge and popup notice with dynamic version, release notes, and Update, What's New, and Later actions.
- Managed installs call `chrome.runtime.requestUpdateCheck`. Unpacked installs open the official release asset and explain the manual update. No automatic self-update or false completion claim.

## Interface

- English and Italian interface.
- Dark, light, and system themes.
- Local settings import, export, and reset.
- Filter list diagnostics and rule validation.

## Not provided

- DinoBlock is not a system-wide firewall, DNS resolver, or router filter.
- DinoBlock does not change Chrome Privacy Sandbox settings. Chrome controls those APIs and settings.
- DinoBlock cannot block device traffic from phones, TVs, or other devices.
- DinoBlock does not claim legal opt-out compliance. It never sends Global Privacy Control unless the user enables it, and it never fabricates Do Not Track.
- DinoBlock does not block normal video delivery hosts such as `googlevideo.com` or JW Player library `jwpcdn.com`.
