/**
 * Reviewed tracking query parameters. This is an allowlist: only known campaign and
 * click identifiers are removed. Authentication, checkout, navigation, and signed URL
 * parameters are never included.
 */
export const REMOVABLE_TRACKING_PARAMS = [
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_content',
  'utm_term',
  'utm_id',
  'utm_name',
  'utm_cid',
  'utm_reader',
  'utm_referrer',
  'utm_social',
  'utm_social-type',
  'fbclid',
  'gclid',
  'dclid',
  'gbraid',
  'wbraid',
  'msclkid',
  'yclid',
  'twclid',
  'ttclid',
  'igshid',
  'mc_cid',
  'mc_eid',
  '_hsenc',
  '_hsmi',
  'mkt_tok',
  's_cid',
  'vero_id',
  'oly_enc_id',
  'oly_anon_id',
] as const;

/** Two narrow DNR urlFilter patterns per parameter. This stays inside Chrome's regex memory limit. */
export function trackingParamUrlFilters(): string[] {
  return REMOVABLE_TRACKING_PARAMS.flatMap((param) => [`?${param}=`, `&${param}=`]);
}
