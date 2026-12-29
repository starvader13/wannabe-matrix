// Launch settings the owner fills in. Nothing here is secret: a PostHog project key (phc_...) is public by design,
// it can only send events, never read them.
//
// POSTHOG_KEY: paste the project API key from PostHog (Settings › Project › General › Project API key).
//   Left empty, analytics is off everywhere and nothing is sent (src/analytics.js).
// POSTHOG_HOST: the project's region. US cloud: 'https://us.i.posthog.com'. EU cloud: 'https://eu.i.posthog.com'.
//   It must match the region the project was created in, and the site's Content-Security-Policy connect-src (vercel.json).
export const POSTHOG_KEY = 'phc_t345gnvdmHykhBf8RezvFpnBrqJKvyGFcmV3REAGz6fx';
export const POSTHOG_HOST = 'https://us.i.posthog.com';
