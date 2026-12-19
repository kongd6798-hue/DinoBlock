# Limitations

- YouTube ad blocking is best-effort.
- Some filter rules are not compatible with declarativeNetRequest.
- Cookie rejection requires a visible reject control.
- Device telemetry endpoints belong to phones, TVs, and other devices. DinoBlock is a browser extension and cannot block traffic from those devices. It can only block browser requests to the listed endpoints.
- DNS benchmark results can come from a DNS filter, the browser, or an extension. DinoBlock does not change DNS settings. Compare tests with DinoBlock disabled to identify the active blocking layer.

## Benchmark results (Chromium 161, DinoBlock 1.0.1)

- Network filtering: 29/29, 100%.
- Cosmetic filtering: 8/8, 100%.
- Device telemetry: 1/25. Only the Samsung Adobe endpoint on 2o7.net is blocked because that domain was already in the privacy rules.
