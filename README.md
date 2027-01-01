# DinoBlock

DinoBlock | Ad & Privacy Protection

Block Ads. Protect Privacy. Browse Freely.

DinoBlock is a privacy-focused Manifest V3 browser extension for Google Chrome. It blocks advertisements, trackers, cookie annoyances, and distracting page elements using local filtering. Version 1.7.0 removes extension-named page markers and global flags from the page-world helpers to reduce avoidable fingerprints, removes the YouTube player-request flag that caused invalid stream URLs and playback errors, and finds consent banners inside open shadow roots. Version 1.6.0 added adblock detection resistance for common bait elements and an optional cross-site referrer trim. Version 1.5.0 strengthened YouTube ad blocking by removing ad metadata from player responses before playback and no longer speeds up or mutes ads. Version 1.4.0 added optional tracking-parameter cleaning, popup guard scriptlets for five ad-monetized shorteners, and a GitHub Update Manager.

The page-world helpers keep their state in memory. DinoBlock does not write `data-dinoblock-*` attributes, a branded style element id, or `window.__dinoblock*` globals into pages. Page-world API overrides are still detectable through normal JavaScript reflection when a feature is active; this limit is documented below.

DinoBlock is an independent project in the DinoLinux project family. DinoLinux is not required to use DinoBlock.

Part of the DinoLinux Project Family

- DinoLinux repository: https://github.com/kongd6798-hue/DinoLinux
- License: MIT

## Features

- Network filtering with declarativeNetRequest
- Cosmetic filtering for ad containers, video ad slots, sticky banners, sponsored widgets, and affiliate blocks
- Curated tracker domains for analytics, affiliate networks, social pixels, error trackers, session replay, fingerprinting, A/B testing, cryptominers, and device-maker telemetry
- Targeted privacy rules for tracker domains and third-party analytics paths
- Optional email marketing tracker filtering (on by default), live chat widget filtering, and consent manager script blocking (both off by default)
- Precise script-path rules for ad scripts named `ads.js` and `pagead.js`
 - YouTube ad metadata removal from player responses, ad slot hiding, and skip-button automation
- Automatic cookie-consent rejection where a clear reject option exists
- Distraction blocking for newsletters, popups, social widgets, and promo overlays
- Per-site exceptions, including a separate exception for optional fingerprinting protection
- Custom Adblock Plus style rules
- Optional filter subscriptions
- Local counters for ads, trackers, cookies, distractions, and YouTube events
- English and Italian interface
- Optional experimental fingerprinting protection for canvas and audio readbacks (off by default)
- Optional user-controlled Global Privacy Control signal (off by default)
- Adblock detection resistance for hidden common bait elements (on by default, with per-site exceptions; it covers common bait checks only and does not promise adblock invisibility)
- Optional cross-site referrer trimming for third-party subresource requests (off by default, needs host access, with per-site exceptions)
- Optional tracking query-parameter cleaning (off by default) with a reviewed 31-parameter allowlist and per-site exceptions
- Popup guard scriptlet for `exe.io`, `shrinkme.io`, `shrinkearn.com`, `shorturl.at`, and `clk.sh` (on by default, with global and per-site opt-out)
- GitHub Update Manager with stable and development channels, release notes, a toolbar badge, and official release-asset downloads

## Build

```bash
npm install
npm run typecheck
npm run build
```

The unpacked extension is created in `dist/`.

## Install in Chrome

1. Open `chrome://extensions`.
2. Enable Developer mode.
3. Select Load unpacked.
4. Select the `dist` folder.

## Development

```bash
npm run typecheck
npm run build
npm test
npm run test:e2e
```

## Optional fingerprinting protection

DinoBlock includes an experimental, off-by-default privacy setting for canvas and audio readbacks. It adds small deterministic noise to `CanvasRenderingContext2D.getImageData` and `AudioBuffer.getChannelData` results in the page.

This feature is deliberately optional because changing these APIs can break canvas editors, image tools, audio processing, games, and sign-in or verification flows. It can be disabled per website from Website controls. Reload open pages after changing the setting.

Other fingerprinting surfaces were evaluated and are not changed. Canvas `toDataURL` and `toBlob` can be used for normal export, saving, and verification, and changing them adds breakage risk. Offline audio rendering uses `AudioBuffer.getChannelData`, so it is covered by the audio readback rule. WebGL, font enumeration, hardware values, and screen metrics are informational surfaces that safe extension overrides cannot make consistent without breaking rendering or increasing uniqueness. The setting does not hide Privacy Sandbox APIs or Global Privacy Control.

## Optional privacy controls

- **Email marketing tracker filtering** is on by default. It blocks third-party email marketing pixels, click trackers, and messaging scripts in web pages. It does not read email inboxes. Blocking `list-manage.com` can break embedded Mailchimp signup forms on some sites.
- **Live chat tracker filtering** is off by default because it also removes real customer support chat widgets.
- **Block consent manager scripts** is off by default. It can hide a consent banner and prevent a site from showing its own choices. It does not give consent.
- **Global Privacy Control** is off by default. When enabled, DinoBlock sets `navigator.globalPrivacyControl` to true and adds a dynamic `Sec-GPC: 1` HTTP request header rule. Chrome needs optional HTTPS host access for header changes and prompts for it when the setting is enabled. Without that permission, only the JavaScript signal applies. Dedicated Worker globals are not patched. This is a user preference, not automatic legal compliance.
- **Adblock detection resistance** is on by default. For hidden elements that match known bait selectors (for example `.adsbox`, `.ad-slot`, `.ad-unit`, `.adbox-300x250`, `.adbox-468x60`, `#ad7280`), DinoBlock reports normal visible size and style to page scripts, while CSS keeps the elements hidden. Normal elements keep their real values. Turn it off globally or per site if a page breaks. It covers common bait checks only. It is not a guarantee that adblock use is invisible.
- **Trim cross-site referrer** is off by default. When enabled, DinoBlock removes the `Referer` header from third-party subresource requests (images, scripts, fonts, XHR, frames, and similar). Page navigation keeps its Referer. Chrome asks for optional HTTP and HTTPS host access. If that permission is not granted, the rule does not apply. Some sites or content delivery networks use Referer for hotlink checks, so add a site exception if resources fail to load.

## Tracking query-parameter cleaning

Tracking query-parameter cleaning is off by default. Enable it under Privacy controls or Website controls. When enabled, Chrome asks for optional HTTP and HTTPS host access so declarativeNetRequest redirect rules can work. DinoBlock removes only parameters from a reviewed allowlist of 31 tracking parameters, including `utm_*`, `fbclid`, `gclid`, `msclkid`, `mc_eid`, `igshid`, and `yclid`. It keeps unrelated parameters and URL fragments, and it does not remove login, OAuth, checkout, search, signed URL, or affiliate parameters. Site exceptions and paused sites keep their original URLs.

## Popup guard scriptlet

The popup guard is on by default for `exe.io`, `shrinkme.io`, `shrinkearn.com`, `shorturl.at`, and `clk.sh` over HTTPS only. It wraps `window.open` and blocks known ad hosts and cross-site popups without a user click. It preserves user-clicked links, same-site links, `about:blank`, non-HTTP(S) URLs, and allowlisted login, OAuth, and payment hosts. Disable it globally in Privacy controls or per site in Website controls. It never patches timers.

## Update Manager

DinoBlock checks the official GitHub Releases API for `kongd6798-hue/DinoBlock` at startup and every 24 hours. The default stable channel accepts only stable releases; the development channel also accepts pre-releases. When a newer version exists, the toolbar icon shows a red `!` badge and the popup shows the version, release notes, and Update, What's New, and Later buttons. Official HTTPS GitHub asset URLs are validated before use. For an unpacked install, Update opens the official release asset and explains the manual update; for a managed install, DinoBlock requests Chrome's update check. DinoBlock never claims that an update completed unless Chrome reports it.

## Browser-level privacy settings

DinoBlock cannot change Chrome's Privacy Sandbox settings through supported extension APIs.

- Chrome 153 deprecated Topics, Protected Audience, Attribution Reporting, and related ad APIs, and newer Chrome removes them. In older Chrome, open Settings, Privacy and security, and Ad privacy. Turn off Ad topics, Site-suggested ads, and Ad measurement.
- DinoBlock never sends Global Privacy Control unless the user enables the GPC setting. It never fabricates Do Not Track.

## Known limitations

- YouTube advertising changes frequently. DinoBlock does not promise complete YouTube ad blocking and leaves `s.youtube.com` and `redirector.googlevideo.com` unblocked to avoid affecting watch behavior. DinoBlock removes ad metadata from player responses. It no longer adds `isInlinePlaybackNoAd` to player requests, because live checks in 1.5.0 linked that flag to invalid stream URLs (HTTP 403, bogus `expire` values) and "Something went wrong" playback errors. If an ad still plays, DinoBlock clicks the skip or close button when it appears; it never changes the playback speed, seeks the video, or reloads the player. YouTube can still show its own adblock warning and access restrictions; DinoBlock does not hide or bypass those messages. Add a YouTube site exception or turn off YouTube protection if playback is restricted.
- JW Player library host `ssl.p.jwpcdn.com` is not blocked because it also serves the player itself.
- Not every Adblock Plus rule is compatible with declarativeNetRequest.
- Cookie rejection depends on a visible reject control. Open shadow roots are scanned for containers and buttons; cross-origin consent iframes and closed shadow roots cannot be inspected.
- Affiliate hosts are blocked for subresources only, so product-link navigation is preserved. Query cleaning does not remove affiliate query parameters.
- Device telemetry scores describe endpoints used by phones and other devices. DinoBlock can only block browser requests to those endpoints.
- DNS benchmark results may reflect a DNS filter instead of, or in addition to, this extension.
- First-party analytics and first-party application paths are not blocked globally. Path rules apply to third-party requests only, except for the generic `ads.js` and `pagead.js` script-name rules.
- Generic script-name rules can affect a site that uses those exact script names for non-advertising code. Disable ad blocking or add a site exception on that site if needed.
- The optional fingerprinting setting covers canvas and audio readbacks only. It is not a complete anti-fingerprinting solution. In the EFF Cover Your Tracks test, enabling fingerprinting plus GPC made the tested Chromium fingerprint more unique (18.26 bits, unique) than the baseline (16.67 bits, nearly unique), so the optional setting is not presented as a uniqueness fix.
- Tracking query-parameter cleaning removes only allowlisted tracking parameters. It does not strip every possible identifier, and it needs optional HTTP and HTTPS host access to apply redirects.
- Adblock detection resistance covers a reviewed list of common bait selectors and only changes reported metrics and styles for hidden bait elements. It does not hide the extension from server-side detection, script bundle checks, or other detection methods, and it does not promise adblock invisibility. Very early page scripts that run before the content script reads settings may see the real hidden state. While a page-world feature is active, its patched browser functions and the in-memory state channel can still be found through JavaScript reflection; DinoBlock does not spoof native function identity.
- Cross-site referrer trimming applies only to third-party subresource requests, not main-frame navigation. It needs optional HTTP and HTTPS host access. Some sites or CDNs depend on the Referer header and can block images, fonts, or scripts when it is missing; add a site exception or turn the setting off if a page breaks.
- Popup scriptlet protection covers five shortener hosts and only `window.open`; it is not a general popup blocker or malware sandbox.
- The Update Manager needs `api.github.com` access. If GitHub is unreachable or rate-limited, the extension keeps its last verified state and reports the error. Unpacked extensions cannot install updates automatically, so the user must download the official asset and reload the extension.

## Benchmark results

Measured in Playwright Chromium 161 (`HeadlessChrome/161.0.0.0`). Results below are local automation observations, not a promise of future results. Branded Google Chrome unpacked-extension testing was not used. The Super Adblock Test, AdBlockBench, TurtleCute, and Maurizio Fonte numbers were measured with DinoBlock 1.3.0 and were not re-measured in 1.4.0. EFF Cover Your Tracks and AdBlock Tester were measured with DinoBlock 1.4.0.

### EFF Cover Your Tracks (DinoBlock 1.4.0)

- Default DinoBlock in Playwright Chromium 161: Blocking tracking ads? Yes. Blocking invisible trackers? Yes. Tested fingerprint: nearly unique, 16.26 bits.
- Baseline without the extension: Blocking tracking ads? No. Blocking invisible trackers? No. Tested fingerprint: nearly unique, 16.67 bits.
- With optional fingerprinting protection and Global Privacy Control enabled (before the EFF simulator host rules were added): tracking ads No, invisible trackers No, tested fingerprint unique, 18.26 bits. This feature is not claimed to reduce fingerprint uniqueness.

### AdBlock Tester (DinoBlock 1.4.0)

- Measured score: 87/100, up from the user-reported 70/100 baseline.
- GIF/static, Bugsnag, and Sentry checks pass. Flash file loading still fails and is obsolete; it is not pursued.


### Super Adblock Test

Default configuration:

- Overall weighted score: 95% (465 of 482 blocked). User-provided v1.2.0 baseline: Ad Network 77%, Tracker 59%, Video 53%, Affiliate 0%, Telemetry/OEM 72%, Consent/Experiment 23%, Advanced Risky 57%.
- Ad Network Blocking: 158/160 (99%)
- Tracker Blocking: 160/162 (99%)
- Video Ad Blocking: 16/17 (94%)
- Affiliate / Redirect Blocking: 23/23 (100%)
- Telemetry / OEM Blocking: 69/69 (100%)
- Consent / Experiment Blocking: 10/22 (45%)
- Advanced Risky Host Checks: 14/14 (100%)

Optional consent manager and live chat blocking enabled:

- Overall weighted score: 99% (479 of 482 blocked)
- Consent Management: 15/15 (100%)
- Email Tracking & Live Chat: 14/14 (100%)
- Tracker Blocking: 162/162 (100%)

Remaining 3 probes are intentional compatibility exclusions: `s.youtube.com`, `redirector.googlevideo.com`, and `ssl.p.jwpcdn.com`.

### AdBlockBench

Default configuration (optional fingerprinting protection off, GPC off):

- Overall: 83/100, grade B
- Network: 100/100, 23 of 23 blocked
- Cosmetic: 100/100, 13 of 13 blocked
- API: 0/100, 0 of 4 scored checks
- Measured checks: 24 blocked, 4 leaked, 0 inconclusive, 6 not scored
- Server verification: 12 confirmed, 0 disagreements, 2 could not verify

Optional experimental fingerprinting protection and Global Privacy Control enabled:

- Overall: 94/100, grade A
- Network: 100/100
- Cosmetic: 100/100
- API: 65/100, 3 of 4 scored checks (canvas, audio, and opt-out signals)
- Measured checks: 27 blocked, 1 leaked, 0 inconclusive, 6 not scored
- Remaining API leak: Privacy Sandbox APIs (browser-controlled)

### TurtleCute ad blocker test

- DinoBlock 1.3.0: 100%, 130 of 130 blocked, with both `ads.js` and `pagead.js` checks blocked.

The result is from the local automation profile and does not claim that every live website is fully clean.

### Maurizio Fonte ad blocker test

- Network filtering: 29/29 (100%)
- Cosmetic filtering: 8/8 (100%)
- Device telemetry coverage in the browser test list: 25/25

The DNS benchmark reported 29/29 and 8/8 while the browser extension was active. It could not distinguish DNS filtering from extension filtering. DinoBlock does not change DNS settings.
