# Limitations

- YouTube ad blocking is best-effort. YouTube changes its player and ad endpoints often. DinoBlock does not promise complete YouTube ad blocking and does not block `googlevideo.com` video streams. It also leaves `s.youtube.com` unblocked to avoid affecting watch behavior. During an ad, DinoBlock clicks skip or overlay close buttons and speeds up and mutes the ad. Server-side inserted ads cannot be blocked by a browser extension. If playback breaks, turn off YouTube protection.
- JW Player library host `ssl.p.jwpcdn.com` is not blocked because it also serves the player itself. JW ad and analytics hosts `g.jwpsrv.com` and `prd.jwpltx.com` are blocked.
- Some Adblock Plus rules are not compatible with declarativeNetRequest. Unsupported rules are counted and reported.
- Cookie rejection requires a visible reject control. DinoBlock never accepts optional cookies and does not bypass cookie walls. Cross-origin consent iframes and closed shadow roots cannot be inspected.
- Optional consent manager script blocking is off by default. When enabled, it can hide a consent banner and prevent a site from showing its own choices. It does not give consent.
- Optional live chat blocking is off by default because it removes real customer support chat widgets.
- Email marketing filtering only covers browser requests to listed third-party hosts. DinoBlock cannot read email content or protect inside unrelated mail applications. Blocking `list-manage.com` can break embedded Mailchimp signup forms on some sites.
- Affiliate network hosts are blocked for subresources and scripts, not main-frame navigation. This stops pixels, scripts, and beacons while preserving product-link redirects. Query cleaning does not remove affiliate query parameters.
- Device telemetry endpoints belong to phones, TVs, and other devices. DinoBlock is a browser extension and cannot block traffic from those devices. It can only block browser requests to listed endpoints. In a browser benchmark it can still score coverage for those hostnames, but it does not protect the device itself.
- DNS benchmark results can come from a DNS filter, the browser, or an extension. DinoBlock does not change DNS settings. Compare tests with DinoBlock disabled to identify the active blocking layer.
- Third-party analytics paths are blocked only for third-party requests. First-party application requests are not blocked globally because they can be required for site functionality.
- The generic `ads.js` and `pagead.js` rules match script URLs by filename. They are intended for ad scripts and avoid names such as `downloads.js`, but a site with non-advertising code at those exact paths can be affected. Add a site exception or disable ad blocking for that site if needed.
- Network beacon blocking covers supported declarativeNetRequest resource types such as `ping`, `xmlhttprequest`, and `image`. It cannot inspect every execution context or every browser networking path.
- The optional fingerprinting setting is off by default. When enabled, it adds small deterministic noise to canvas `getImageData` and audio `getChannelData` readbacks. It can break canvas editors, image tools, audio processing, games, and sign-in or verification flows.
- Canvas `toDataURL` and `toBlob` are not changed. They are used for normal image export, saving, and verification, and changing them adds breakage risk. Offline audio rendering is covered through `AudioBuffer.getChannelData`.
- The optional fingerprinting setting does not hide WebGL, fonts, hardware values, screen metrics, or Privacy Sandbox APIs. It does not make a user unidentifiable.
- Very early page scripts may run before the content script reads settings. Reload open pages after enabling or disabling optional fingerprinting protection or Global Privacy Control.
- Global Privacy Control is off by default. When the user enables it, DinoBlock sets `navigator.globalPrivacyControl` to true and adds a dynamic `Sec-GPC: 1` request header rule. Chrome needs optional HTTPS host access for header changes. If that permission is not granted, the header rule is not applied; the JavaScript signal still applies.
- Global Privacy Control is not applied inside dedicated Worker globals. A site can still inspect requests from Worker contexts.
- DinoBlock does not claim legal compliance from sending a signal. Do Not Track is deprecated and ignored by most sites.
- Privacy Sandbox APIs are controlled by Chrome. An extension cannot reliably remove them through supported extension APIs without overriding browser objects. Chrome 153 deprecated Topics, Protected Audience, Attribution Reporting, and related ad APIs, and newer Chrome removes them. In older Chrome, users can turn off Ad topics, Site-suggested ads, and Ad measurement in Chrome Ad privacy settings.
- Tracking query-parameter cleaning is off by default and removes only the reviewed 31-parameter allowlist. It is not a general URL sanitizer, does not remove arbitrary identifiers, and needs optional HTTP and HTTPS host access for declarativeNetRequest redirects. Signed URL parameters, search queries, login and OAuth parameters, checkout parameters, and affiliate parameters are not in the allowlist.
- Popup scriptlet protection covers only `exe.io`, `shrinkme.io`, `shrinkearn.com`, `shorturl.at`, and `clk.sh` over HTTPS. It wraps only `window.open`, never patches timers, and is not a general popup blocker, redirect blocker, or malware sandbox. A site or script can still use other navigation mechanisms.
- The EFF Cover Your Tracks result shows tracking ads and invisible trackers blocked by default. It does not show that the browser fingerprint is unique-proof. In testing, optional fingerprinting protection plus Global Privacy Control produced a more unique fingerprint (18.26 bits, unique) than baseline (16.67 bits, nearly unique). That optional feature is not claimed to reduce uniqueness.
- AdBlock Tester Flash file loading still fails in testing. Flash is obsolete and this gap is not pursued. The measured 87/100 result is a point-in-time local measurement.
- The Update Manager needs network access to `api.github.com`. Offline use, rate limits, or malformed GitHub metadata keep the last verified update state and show an error rather than inventing an update. GitHub API rate limits apply to unauthenticated requests.
- Unpacked extensions cannot update themselves through Chrome. For unpacked installs, Update opens the official GitHub release asset and explains the manual update. DinoBlock does not silently replace extension files and does not claim an update completed unless Chrome reports it.
- A development-channel check can offer a pre-release. Pre-releases may contain incomplete or experimental changes; stable is the default channel.
- DinoBlock cannot change browser-wide privacy settings without user action.

## Benchmark notes

AdBlockBench uses weighted checks and a separate server-verification layer. The displayed blocked, leaked, inconclusive, and not-scored counts do not all use the same denominator. Server-verified beacon probes are separate from client-observed requests. The automated browser run was not counted in public stats because the session could not be verified as a regular browser session.

Super Adblock Test reports module and category totals from one shared set of host probes. The module counts are not independent: the Tracker Blocking module combines Analytics, Tracking & Fingerprinting, Social Trackers, and Email Tracking & Live Chat. The same host can appear in more than one label group, and the page deduplicates unique hosts before probing. An unblocked host is a reachable request, not proof of malicious activity.

EFF Cover Your Tracks with DinoBlock 1.4.0 in Chromium 161 (`HeadlessChrome/161.0.0.0`): default DinoBlock blocked tracking ads and invisible trackers (Yes/Yes), tested fingerprint nearly unique at 16.26 bits; baseline without extension did not block either (No/No), tested fingerprint nearly unique at 16.67 bits; optional fingerprinting plus GPC (before EFF simulator host rules) reported No/No and unique at 18.26 bits. AdBlock Tester with DinoBlock 1.4.0 measured 87/100; Flash loading failed.

The following results were measured in Chromium 161 (`HeadlessChrome/161.0.0.0`) with DinoBlock 1.3.0 and were not re-measured in 1.4.0:

- Super Adblock Test default: 95% weighted score, 465 of 482 blocked. Ad Network Blocking 158/160 (99%), Tracker Blocking 160/162 (99%), Video Ad Blocking 16/17 (94%), Affiliate / Redirect Blocking 23/23 (100%), Telemetry / OEM Blocking 69/69 (100%), Consent / Experiment Blocking 10/22 (45%), Advanced Risky Host Checks 14/14 (100%).
- Super Adblock Test with optional consent manager and live chat blocking enabled: 99% weighted score, 479 of 482 blocked. Consent Management 15/15, Email Tracking & Live Chat 14/14, Tracker Blocking 162/162.
- Remaining 3 probes are intentional compatibility exclusions: `s.youtube.com`, `redirector.googlevideo.com`, and `ssl.p.jwpcdn.com`.
- AdBlockBench default: 83/100 overall, network 100/100, cosmetic 100/100, API 0/100. Blocked 24, leaked 4, inconclusive 0, not scored 6. Server verification: 12 confirmed, 0 disagreements, 2 could not verify.
- AdBlockBench with optional fingerprinting and Global Privacy Control enabled: 94/100 overall, network 100/100, cosmetic 100/100, API 65/100 (3 of 4 scored checks). Blocked 27, leaked 1, not scored 6. Opt-out Signals passed; only Privacy Sandbox APIs still leaked.
- TurtleCute ad blocker test: 100%, 130 of 130 blocked, with both ad script checks blocked.
- Maurizio Fonte ad blocker test: network 29/29, cosmetic 8/8, device telemetry list coverage 25/25.
- Maurizio Fonte DNS test: reported 29/29 and 8/8 while the extension was active, so it could not distinguish DNS filtering from extension filtering.
