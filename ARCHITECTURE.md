# Architecture

DinoBlock uses a Manifest V3 service worker, content scripts, declarativeNetRequest rules, and registered page scriptlets.

## Modules

- `core`: settings and defaults, domain helpers, counters, query-cleaning allowlist, scriptlet site list and popup decision logic, adblock-detection bait list and matching, and update version/fetch/state logic.
- `filtering`: rule parsing, DNR rule building (domain, path, regex, GPC header, and query-cleaning redirect entries), and selectors.
- `content`: cosmetic, cookie, YouTube, optional fingerprinting protection, and event batching.
- `content/scriptlets-page.ts`: MAIN-world popup guard for the five opted-in shortener hosts. It wraps `window.open` and delegates allowed calls to the original function.
- `content/detection-page.ts`: MAIN-world script loaded at `document_start` on all web pages. While the content script sets the `data-dinoblock-detection` marker, it reports fake visible metrics and styles for hidden elements that match `core/detection.ts` bait selectors. Normal elements keep real values. The content script clears the marker when the global or per-site setting is off.
- `content/youtube-page.ts`: MAIN-world YouTube script loaded at `document_start` through the manifest. It prunes ad metadata from `ytInitialPlayerResponse`, `JSON.parse`, fetch/XHR InnerTube responses, removes Shorts ad entries, and adds `isInlinePlaybackNoAd` to outgoing player requests. The content script sets `data-dinoblock-youtube` on the root element from the "Block YouTube ad requests" setting, and counts real removals through a custom event.
- `core/youtube-prune.ts`: pure pruning, request-flag, and endpoint-matching helpers used by the page script and unit tests.
- `ui`: popup and options rendering, including the update notice and release notes.
- `background`: state, filter sync, scriptlet registration sync, update checks and badge state, filters, and diagnostics.

## Update Manager

`src/core/update.ts` contains the testable update logic:

- Semantic version parsing and comparison, including pre-release identifiers.
- Stable channel filtering of pre-releases and development channel acceptance.
- Draft, malformed tag, missing asset, and non-official URL rejection.
- GitHub Releases fetch with ETag caching, offline handling, and HTTP 403/429 rate-limit handling.
- Normalized update state with installed version verification, channel, cache timestamps, and dismissed version.

The service worker schedules `UPDATE_CHECK_ALARM` every 24 hours, runs an initial check at startup or install, and handles manual checks. A verified newer release sets a red `!` action badge. The popup reads state through messages and renders localized release notes and actions. For unpacked installs, Update opens the verified official GitHub release asset in a new tab and shows a manual-update message. For managed installs, it calls `chrome.runtime.requestUpdateCheck` and reports the result without claiming an update completed unless Chrome reports one.

## Cross-site referrer trimming

When the optional setting is on, `src/filtering/rules.ts` adds one dynamic `modifyHeaders` rule (ID 9100) that removes `Referer` on third-party subresource requests (`domainType: thirdParty`, subresource types only). Paused sites and sites with `referrer: false` are added to `excludedInitiatorDomains`. The rule needs optional HTTP/HTTPS host access. It is included in the settings hash so rule sync reruns when the setting or its site exceptions change.

## Query cleaning

`src/core/query-cleaning.ts` holds the reviewed 31-parameter tracking allowlist. Chrome rejected one large regex redirect rule because the compiled regex exceeded the 2KB memory limit, so `src/filtering/rules.ts` creates two declarativeNetRequest redirect rules per parameter (`?param=` and `&param=`, IDs 9200–9261) with `queryTransform.removeParams`. Rules need `declarativeNetRequestWithHostAccess` and optional HTTP/HTTPS host access. Site exceptions use `excludedRequestDomains`.

## Scriptlets

`src/core/scriptlets.ts` lists the five shortener hosts and creates exact apex and `www` HTTPS matches. The service worker registers `scriptlets-page.js` with `chrome.scripting.registerContentScripts` in `world: MAIN` at `document_start`. Global or per-site opt-out unregisters or narrows the registration. `src/core/scriptlet-guard.ts` contains the pure decision function and the installer; the page script applies the guard to the real `window.open` when the page loads.
