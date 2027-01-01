# Testing

## Automated checks

Run these commands from the project root:

```bash
npm run typecheck
npm run test:unit
npm run build
npm run test:e2e
```

`npm run test:all` runs the same checks in sequence.

## Unit tests

Unit tests cover:

- Domain normalization and subdomain matching.
- Cosmetic selectors for benchmark ad boxes, video pre-roll, sticky banners, and affiliate containers.
- Privacy domain and targeted path rules, including expanded tracker, social, error tracking, affiliate, cryptominer, and device-telemetry domains.
- Generic `ads.js` and `pagead.js` regex script rules and their site-exception allow rules.
- Default settings, normalization, and per-site behavior for optional fingerprinting protection and Global Privacy Control.
- New optional email, live chat, and consent rulesets, their defaults, and site privacy exceptions.
- GPC dynamic header rule creation and rule validation.
- Multilingual cookie reject labels and consent manager container/button selectors.
- Content-script event clamping.
- Update Manager logic: semantic version ordering and pre-release handling, stable and development channel selection, rejection of drafts/malformed releases/unsafe URLs, ETag caching, invalid JSON, offline and rate-limit handling, state normalization and retry limits, and managed vs unpacked update actions.
- Query cleaning: allowlist review (no login, checkout, or navigation keys), off-by-default behavior, 62 redirect rules, site exceptions, paused sites, and master switch.
- Popup guard: ad-host and unactivated cross-site blocking, preservation of normal popups, login/OAuth/payment allowlists, same-site links, and restoration of the original `window.open`.
- Scriptlet registration matches: exact HTTPS apex and `www` hosts, global opt-out, and per-site opt-out.
- YouTube helpers, additional ad selectors, and the new YouTube ad endpoint/network rules, including checks that googlevideo.com and s.youtube.com stay unblocked.
- YouTube page script helpers: ad metadata pruning on root responses, player-response wrappers, prefetch data, and Shorts ad entries; normal video data stays; player request bodies stay unchanged and gain no `isInlinePlaybackNoAd` flag; response endpoint matchers ignore playback stats and non-response endpoints.
- Detection resistance and referrer trimming: bait selector matching (known probes including `.ad-slot`, `.ad-unit`, `.adbox-300x250`, `.adbox-468x60`, `.ad300x250`, `.ad-widget`, `#ad7280`, and `#ad-placement`, normal elements, null and throwing matchers), default values, per-site exceptions, paused-site and master-switch behavior, the single third-party `Referer` removal rule and its exclusions, header-removal rule validation, and that the rule is absent when disabled.

## End-to-end tests

`tests/e2e/run.mjs` uses Playwright Chromium with an unpacked build from `dist/`. It checks:

- Network blocking for ad and tracker requests, including `ads.youtube.com`, `stats.wp.com`, affiliate, fingerprinting, OEM telemetry, email tracking, and video ad hosts, plus the generic `/js/widget/ads.js` path, EFF simulator hosts (`trackersimulator.org`), `js.sentry-cdn.com`, `d2wy8f7a9ursnm.cloudfront.net`, and `/banners/pr_advertising_ads_banner.gif`.
- Main-frame blocking of an ad popup domain (`popads.net`, mapped to the local test server with `--host-resolver-rules`).
- Third-party `/analytics/collect` path blocking and decoy path allowance.
- Decoy script `/downloads.js` is not blocked by the `ads.js` regex rule.
- Cosmetic hiding of initial and dynamically inserted ad containers.
- Cookie banner reject-button handling, including a shadow-root consent button with a German reject label, and checks that the Accept button is not clicked.
- Optional fingerprinting protection disabled by default and active after enabling.
- Detection resistance: hidden `.ad-banner`, `.adsbox`, `.ad-slot`, and `.ad-unit` elements still have hiding CSS in page stylesheets, but with detection resistance on they report fake visible `display`, size, offset parent, client rects, and rectangles. With the setting off, a new page reports real `display: none` and zero height. The page has no extension-named DOM attributes, no branded style id, no `data-dinoblock-hidden` markers, and no `window.__dinoblock*` globals.
- Consent rejection also handles a consent container located inside an open shadow root (`.cc-main` style container), in addition to a reject button inside a shadow root of a document container.
- The E2E page uses a temporary host mapping for `dinoblock.test` so site exceptions can use a normal domain.
- Canvas and audio readback changes are consistent across repeated calls when fingerprinting protection is enabled.
- Global Privacy Control JavaScript signal stays off by default and becomes true after enabling.
- A dynamic `modifyHeaders` rule for `Sec-GPC` is created when GPC is enabled.
- Optional live chat and consent rulesets are off by default, and their hosts are blocked after enabling.
- Popup page loading.

The test uses a temporary browser profile. It does not change the normal browser profile.

`tests/e2e/matrix.mjs` creates a temporary copy of `dist/` with version `0.0.1` and `<all_urls>` host permission so redirects and opt-in permissions can be measured. It checks:

- Scriptlet registration: packaged `scriptlets-page.js` in `MAIN` world at `document_start`, ten exact HTTPS matches, global opt-out, and per-site opt-out.
- Scriptlet runtime in Chromium: the packaged script blocks ad-host popunders, allows allowlisted OAuth/payment hosts, `about:blank`, and user-clicked external popups, and blocks ad-host clicks. Unactivated cross-site blocking is covered by unit tests because headless Chromium reports transient user activation as active.
- Query cleaning: 62 dynamic redirect rules, tracking parameters on direct navigation and on a 302 redirect are removed, unrelated parameters and fragments stay, normal links, search queries, login redirects, affiliate product links, and signed URLs stay unchanged, and a `127.0.0.1` site exception preserves original URLs.
- Cross-site referrer trimming in Chromium: with the setting off the third-party image request keeps a `Referer`; with the setting on the dynamic rule 9100 exists (`modifyHeaders`, remove `Referer`, third-party subresources only), the third-party image request has no `Referer`, a `dinoblock.test` `referrer: false` site exception keeps it, and turning the setting off removes the rule.
- Live Update Manager against the GitHub Releases API: startup check, stable channel ignoring pre-releases, badge matching channel availability, development channel finding the newest release, red `!` badge and version title, official asset and SHA-256 metadata, English and Italian popup notices with dynamic version, release notes display, unpacked Update action returning the official asset URL and manual-update message, UI action message, Later hiding the notice while keeping the badge, switching back to stable matching the stable channel state, and installed-version verification. Expected channel versions are derived from the current GitHub release list, so the check stays valid after newer releases are published.
 - Synthetic YouTube page served on `https://www.youtube.com/watch` with a fake player: adding `ad-showing` makes the packaged content script click the Skip and overlay close buttons while playback rate and mute state stay unchanged.
- Packaged `youtube-page.js` on that page: `ytInitialPlayerResponse`, `JSON.parse`, a fetch response, and an XHR `responseText` lose ad metadata but keep `videoDetails`; `JSON.stringify` output and outgoing fetch and XHR player request bodies stay unchanged and contain no `isInlinePlaybackNoAd` flag.
- Options page renders the scriptlet, query-cleaning, detection-resistance, referrer-trimming, and update controls without page errors.

If GitHub is unreachable, the live update section is skipped and the script prints a skip message; unit tests still cover update offline and rate-limit logic.

## GPC HTTP header check

The end-to-end test checks JavaScript behavior and header-rule creation. A separate temporary test build was used to check the HTTP header: a copy of `dist/` added host permission for a local `http://127.0.0.1` test server. With GPC off, the server received no `Sec-GPC` header. With GPC on, the server received `Sec-GPC: 1` and the page received `navigator.globalPrivacyControl === true`. In the shipped extension, the header needs the optional HTTPS host permission that Chrome prompts for when the user enables GPC. Without that permission, only the JavaScript signal applies.

## Real-browser benchmark reproduction

DinoBlock 1.4.0 was measured in Playwright Chromium 161 (`HeadlessChrome/161.0.0.0`) against EFF Cover Your Tracks and AdBlock Tester. Earlier benchmark results were measured with DinoBlock 1.3.0 and were not re-measured in 1.4.0.

EFF Cover Your Tracks with DinoBlock 1.4.0:

- Default configuration: Blocking tracking ads? Yes. Blocking invisible trackers? Yes. Tested fingerprint: nearly unique, 16.26 bits.
- Baseline without extension: tracking ads No, invisible trackers No, tested fingerprint nearly unique, 16.67 bits.
- Optional fingerprinting protection plus GPC (before EFF simulator host rules): tracking ads No, invisible trackers No, unique fingerprint, 18.26 bits.

AdBlock Tester with DinoBlock 1.4.0:

- Measured score: 87/100, up from the reported 70/100 baseline.
- GIF/static, Bugsnag, and Sentry checks passed. Flash file loading failed.

The v1.3.0 benchmark sites were:

- https://superadblocktest.com/
- https://adblockbench.com/
- https://adblock.turtlecute.org/
- https://www.mauriziofonte.it/strumenti/test-adblocker

Super Adblock Test default configuration:

- Weighted score: 95%, 465 of 482 blocked.
- Ad Network Blocking: 158/160 (99%).
- Tracker Blocking: 160/162 (99%).
- Video Ad Blocking: 16/17 (94%).
- Affiliate / Redirect Blocking: 23/23 (100%).
- Telemetry / OEM Blocking: 69/69 (100%).
- Consent / Experiment Blocking: 10/22 (45%).
- Advanced Risky Host Checks: 14/14 (100%).
- Remaining probes: `s.youtube.com`, `redirector.googlevideo.com`, `ssl.p.jwpcdn.com`.

Super Adblock Test with optional consent manager and live chat blocking enabled:

- Weighted score: 99%, 479 of 482 blocked.
- Consent Management: 15/15 (100%).
- Email Tracking & Live Chat: 14/14 (100%).
- Tracker Blocking: 162/162 (100%).

AdBlockBench results with the default configuration:

- Overall: 83/100, grade B.
- Network: 100/100, 23 of 23.
- Cosmetic: 100/100, 13 of 13.
- API: 0/100, 0 of 4.
- Blocked 24, leaked 4, inconclusive 0, not scored 6.
- Server verification: 12 confirmed, 0 disagreements, 2 could not verify.

AdBlockBench results with optional fingerprinting and Global Privacy Control enabled:

- Overall: 94/100, grade A.
- Network: 100/100.
- Cosmetic: 100/100.
- API: 65/100, 3 of 4.
- Blocked 27, leaked 1, not scored 6.
- Opt-out Signals passed. Remaining API leak: Privacy Sandbox APIs.

TurtleCute ad blocker test:

- DinoBlock 1.3.0: 100%, 130 of 130 blocked, with both `ads.js` and `pagead.js` checks blocked.

Maurizio Fonte ad blocker test with DinoBlock 1.3.0:

- Network: 29/29 (100%).
- Cosmetic: 8/8 (100%).
- Device telemetry list coverage: 25/25.

The DNS benchmark could not distinguish DNS filtering from the active browser extension. It reported 29/29 and 8/8 with the extension loaded.

## Website compatibility checks

A small Playwright Chromium pass with DinoBlock 1.3.0 default settings loaded these sites without extension-caused page errors:

- YouTube homepage: HTTP 200, no page errors.
- English Wikipedia: HTTP 200, no page errors.
- Amazon homepage: HTTP 202, no page errors.
- GitHub homepage: HTTP 200, no page errors.
- BBC News: HTTP 200, no page errors.
- MDN Canvas API page: HTTP 200, no page errors.
- Gmail: HTTP 200, no page errors.
- Google Accounts sign-in page: HTTP 200, no page errors.
- Facebook login page: HTTP 200, no page errors.

These checks confirm page loading and absence of page-level script errors. They do not prove every interactive flow on each site.

## YouTube playback check

DinoBlock 1.6.0 and earlier added a packaged MAIN-world script that removes YouTube ad metadata from player responses, and 1.5.0/1.6.0 also marked outgoing player requests with `isInlinePlaybackNoAd`. DinoBlock 1.7.0 removes that request flag because the 1.5.0 live checks below linked it to invalid stream URLs and "Something went wrong" playback errors. The automated matrix tests metadata pruning and unchanged request bodies on a synthetic YouTube player page.

### Live check in branded Google Chrome 159 with DinoBlock 1.7.0 (2027-01-01)

Setup: Google Chrome 159.0.8154.113 for Windows, headed window, temporary empty profile, no other extensions, unpacked `dist/` 1.7.0 loaded with CDP `Extensions.loadUnpacked`. Chrome ran with `--autoplay-policy=no-user-gesture-required` and a remote debugging port. The YouTube consent dialog was rejected with the "Rifiuta tutto" button before each playback check. UI and captions were in Italian. Tests were run on one computer and one network on 2027-01-01. Three full runs were performed.

Default settings (extension enabled; YouTube ad requests, ad slot hiding, and auto-skip on):

- Initial playback on `https://www.youtube.com/watch?v=aircAruvnKk`: PASS in 3 of 3 runs. `readyState` 4, duration 1120 s, playback rate 1, not muted, no error element and no "Something went wrong" text. In run 1 `currentTime` advanced from 8.43 s to 14.44 s in 6 s.
- Seeking: PASS in 3 of 3 runs. A seek to about 61.6 s landed at 63.96 s and then advanced to 67.97 s in 4 s, with no play error.
- Subtitles: PASS in 3 of 3 runs. The captions button had `aria-pressed="true"` and caption text appeared (for example an Italian caption segment for the tested video).
- Playlist (`PLZHQObOWTQDNU6R1_67000Dx_ZCJB-3pi`, 10 items): PASS in 3 of 3 runs. The playlist panel loaded, the first video advanced (for example 8.84 s to 13.86 s in 5 s), the Next button loaded `IHZwWFHWa-w` (index 2), and that second video advanced (1.71 s to 5.72 s in 4 s). This also covers two consecutive videos.
- Shorts: page load PASS in 3 of 3 runs; next short loads PASS in 3 of 3 runs. Short playback advances PASS in 2 of 3 runs (run 1: 3.96 s to 8.98 s; run 3 passed). In run 2 the sampled `currentTime` went from 4.47 s to 0.24 s while the video was not paused, with no ad UI and no error. That is consistent with a short video looping back to the start near its end (the sampled short was about 9 s long). The check is marked PARTIAL for run 2 because one before/after sample cannot tell a loop from a restart.
- Ad UI samples with default settings: no `ad-showing` class, ad overlay, or visible Skip button appeared in 14 samples (about 7 s) after initial playback start and 8 samples (about 4 s) on the playlist video, in all three runs. This is an observation for those sample windows only. It does not prove that no ad can ever be scheduled.
- Media responses: some `googlevideo.com/videoplayback` requests returned HTTP 403 with out-of-range `expire` values (for example `4422440570`) and `itag=18`, and one request was aborted. Playback still advanced with no visible error. A separate baseline run on the same watch URL with a fresh profile and no extension loaded also recorded 12 such media events (6 HTTP 403 and 6 DNS failures) with out-of-range `expire` values while the video played normally from 6.67 s to 18.68 s. In this environment those responses are not specific to DinoBlock.
- No YouTube adblock warning page or access-restriction message was shown in these runs.

YouTube site exception (`youtube.com` with protection disabled):

- Video ready PASS in 3 of 3 runs; playback advances PASS in 3 of 3 runs (run 1: 12.19 s to 18.20 s in 6 s).
- Ads appeared while allowlisted and playing: `adShowing` was true with 1 ad overlay and 1 visible Skip button in the sampled window. This confirms that normal YouTube ad delivery resumes when the site exception is active.

Limits of this live check:

- Mid-roll ads after a longer watch period, live streams, embedded players, fullscreen controls, playback quality switching, captions in other languages, and more than two consecutive playlist videos were NOT TESTED.
- The Shorts loop case in run 2 is a measurement limit of the before/after check, not a confirmed playback failure.
- The test used a fresh profile with no account signed in and a temporary local network state. Signed-in playback and other regions were NOT TESTED.
- These results do not cover YouTube's own adblock warning screens because they did not appear during these runs.

Live checks in branded Google Chrome 159 (headed window, unpacked `dist/` loaded with CDP `Extensions.loadUnpacked`, temporary profile) on `https://www.youtube.com/watch?v=aircAruvnKk`:

- Without the extension: two real pre-roll video ads played (Dash, then President), with `adPlacements: 3`, `playerAds: 1`, `adSlots: 5`, then the video played.
- With `dist/`: `adPlacements`, `playerAds`, and `adSlots` were absent, no `ad-showing` samples, overlays, or Skip buttons appeared, and the real video played from the start with playback rate 1 and no mute.
- With `dist/` the player sometimes requested invalid stream URLs with bogus `expire` values (for example `3774820997`) that returned HTTP 403 or failed DNS, then fell back to a valid URL after about 3 to 6 seconds. Isolated runs showed the trigger is the `isInlinePlaybackNoAd` request flag: with the flag present, 3 of 3 active-window runs showed invalid URLs; without the flag (metadata pruning only) 0 of 7 runs did; without the extension 0 of 8 did. One earlier run stayed on the spinner for about 20 seconds, and one run showed "Si è verificato un problema. Aggiorna o riprova più tardi." after about 2 seconds. uBlock Origin's Quick Fixes list contains a rule that blocks these out-of-range `expire` requests. Until DinoBlock handles this, reload the page if YouTube shows that error.

Earlier live check with DinoBlock 1.3.0 on `https://www.youtube.com/watch?v=jNQXAC9IVRw` showed:

- Video loaded, `readyState` 4, duration 19.02 seconds, no media or page errors.
- Playback advanced to about 1.7 seconds with the extension loaded and about 2.7 seconds without the extension in the same headless setup. The headless player paused in both cases.
- No ad overlay was shown.

These were short video checks. Seeking, fullscreen, subtitles, playlists, Shorts, mid-roll ads, and repeated ad scenarios were not exhaustively re-tested.

## Detection signal audit (v1.7.0)

Findings from reviewing the v1.6.0 code. Statuses use PASS, FAIL, PARTIAL, NOT REPRODUCED, UNSUPPORTED, NOT TESTED.

| Detection vector | Root cause | Affected component | Correction | Status |
| --- | --- | --- | --- | --- |
| Extension-named DOM markers | `data-dinoblock-detection`, `data-dinoblock-fingerprint`, `data-dinoblock-gpc`, and `data-dinoblock-youtube` attributes on the root element | content scripts and page-world helpers | State moved to in-memory event channel | FIXED (E2E no-artifact check passes) |
| Branded cosmetic artifacts | `style#dinoblock-cosmetic-style` and `data-dinoblock-hidden` attributes on hidden ad elements | `content/cosmetic.ts` | Style element has no id; hidden elements tracked in a `WeakSet` | FIXED (E2E CSS hiding check passes) |
| Extension-named globals | `window.__dinoblockYoutubePage`, `window.__dinoblockPopupGuard`, and `__dinoblockPatched` on XHR objects | YouTube and shortener page scripts | Globals removed; `WeakSet` used for XHR instances | FIXED (E2E no-globals check passes) |
| Patched native function identity | `getComputedStyle`, `getBoundingClientRect`, canvas/audio readbacks, JSON.parse, fetch, XHR, `window.open` are replaced while a feature is active | page-world scripts | Not changed; DinoBlock does not spoof native function identity | PARTIAL (documented limitation) |
| Cosmetic CSS hiding and blocked requests | `display:none!important` rules and blocked network requests are observable without page-world patches | cosmetic engine and DNR rules | Not changed; hiding and blocking are the product's function | UNSUPPORTED (inherent) |
| YouTube access warnings | YouTube decides access and shows its own adblock warning | YouTube server-side | Not hidden or bypassed; site exception documented | UNSUPPORTED (do not circumvent) |
| YouTube playback errors | `isInlinePlaybackNoAd` request flag caused invalid stream URLs and "Something went wrong" | `content/youtube-page.ts`, `core/youtube-prune.ts` | Flag removed; request bodies left unchanged | FIXED (synthetic page and live branded Chrome 159; see live check above) |
| Consent banners in open shadow roots | Container discovery only scanned `document`, not open shadow roots | `content/cookies.ts` | Bounded open shadow-root scan added | FIXED (E2E shadow container check passes) |
| False positives on normal pages | Cosmetic selectors are specific; no generic modal or role dialog selectors | `filtering/selectors.ts` | Audited, no change | NOT REPRODUCED in review |

These results come from code review and Playwright Chromium 161 automation. They do not prove that every detector or website behaves the same way.

## Live adblock-detector checks

Adblock-detector sites were opened in Playwright Chromium 161 headless in three configurations: no extension, DinoBlock with detection resistance on, and DinoBlock with detection resistance off. These checks only show how the tested sites react. They do not show that DinoBlock is invisible to adblock detectors.

- ToolKoala: with the setting on the bait element reported "Visible"; with the setting off it reported "Hidden". The Google request was blocked in all cases. The final verdict was "Ad blocker detected" in one run and "No ad blocker detected" in three repeated runs per configuration, so the verdict is unstable and not usable as proof of a bypass.
- FiveFilters: reported "Ad blocking enabled!" with the setting on and with the setting off (3/3 runs each). The baseline without the extension reported "No ad blocking detected".
- ThePCSpy: with DinoBlock the ad script was blocked and `ins.adsbygoogle` was absent. `#myTestAd` had class `blink` and the pseudo-content "STOP BLOCKING MY ADVERTS!" with the setting on and with the setting off. The baseline showed the ad.
- MicroTechSoft: 0/4 signals and "no ad blocker detected" in all configurations. The bait elements `.adbox-300x250` and `.adbox-468x60` were not in the covered bait selector list at the time of this check; they were added to the list later and were not re-checked live.
- AdBlockTesters: single run. Baseline 6 blocked and 30 not blocked; setting on 24 blocked and 13 not blocked; setting off 29 blocked and 8 not blocked.
- Additional sites: AdBlockTester gave the same "Block visibility" result with the setting on and off. The MylesAgnew test could not run because of the site CSP (also without the extension); DinoBlock hid `.ad-slot` and `.ad-unit` in both cases and other bait selectors are not covered. d3ward was archived with no result, zonotools returned HTTP 503, and cybercard failed DNS.

Observed limits:

- Detection resistance changes only the reported values of hidden elements that match the known bait selectors. Other bait elements stay visible with their real hidden state.
- Blocking a network request, a missing ad slot, or a blocked ad script can still reveal that an ad blocker is active, even when bait element measurements look normal.
- The detector sites above still detected DinoBlock in at least one tested configuration.

## Browser observations

- Benchmark browser: Playwright Chromium 161, headless.
- Real branded Google Chrome was not used for these automated benchmark runs.
- Branded Google Chrome automation with unpacked extensions may be blocked by Chrome's removal of `--load-extension`.
- AdBlockBench was not counted in its public stats because the automated session could not be verified as a regular browser session. Local scores are still reported above.
