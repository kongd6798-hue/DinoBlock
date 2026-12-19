# Limitations

- YouTube ad blocking is best-effort. YouTube changes its player and ad endpoints often. DinoBlock does not promise complete YouTube ad blocking and does not block googlevideo.com video streams.
- Some Adblock Plus rules are not compatible with declarativeNetRequest. Unsupported rules are counted and reported.
- Cookie rejection requires a visible reject control. DinoBlock never accepts optional cookies and does not bypass cookie walls.
- Device telemetry endpoints belong to phones, TVs, and other devices. DinoBlock is a browser extension and cannot block traffic from those devices. It can only block browser requests to listed endpoints.
- DNS benchmark results can come from a DNS filter, the browser, or an extension. DinoBlock does not change DNS settings. Compare tests with DinoBlock disabled to identify the active blocking layer.
- Third-party analytics paths are blocked only for third-party requests. First-party application requests are not blocked globally because they can be required for site functionality.
- Network beacon blocking covers supported declarativeNetRequest resource types such as `ping`, `xmlhttprequest`, and `image`. It cannot inspect every execution context or every browser networking path.
- The optional fingerprinting setting is off by default. When enabled, it adds small deterministic noise to canvas `getImageData` and audio `getChannelData` readbacks. It can break canvas editors, image tools, audio processing, games, and sign-in or verification flows.
- The optional fingerprinting setting does not hide WebGL, fonts, screen metrics, Privacy Sandbox APIs, or Global Privacy Control. It does not make a user unidentifiable.
- Very early page scripts may run before the content script reads settings. Reload open pages after enabling or disabling optional fingerprinting protection.
- Privacy Sandbox APIs are controlled by Chrome. An extension cannot reliably remove them through supported extension APIs. Users can turn off ad topics and site-suggested ads in Chrome settings.
- Global Privacy Control is a browser/user preference signal. DinoBlock does not fabricate it. Use a browser that supports Global Privacy Control if you want sites to receive that signal.
- DinoBlock cannot change browser-wide privacy settings without user action.

## Benchmark notes

AdBlockBench uses weighted checks and a separate server-verification layer. The displayed blocked, leaked, inconclusive, and not-scored counts do not all use the same denominator. Server-verified beacon probes are separate from client-observed requests.

Measured in Chromium 161 with DinoBlock 1.1.0:

- AdBlockBench default: 83/100 overall, network 100/100, cosmetic 100/100, API 0/100. Blocked 24, leaked 4, inconclusive 0, not scored 6. Server verification: 12 confirmed, 0 disagreements, 2 could not verify.
- AdBlockBench with optional fingerprinting enabled: 92/100 overall, network 100/100, cosmetic 100/100, API 53/100 (canvas and audio blocked; Privacy Sandbox and opt-out signals still exposed).
- Maurizio Fonte ad blocker test: network 29/29, cosmetic 8/8, device telemetry 1/25.
- Maurizio Fonte DNS test: reported 29/29 and 8/8 while the extension was active, so it could not distinguish DNS filtering from extension filtering.
