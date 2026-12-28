// One switch for a public deployment. PROD turns off everything that only makes sense on the owner's machine:
// the optional model server for people's minds (/mind), the saved-learning server (/hall; learning is kept in this
// browser's localStorage instead), and the developer hooks (window.G, ?skipintro).
//
// tools/release/build.mjs writes `const BAKED = true;` into the release copy of this file. Without that (the working
// tree, the tests, a plain static server) it is worked out from the address: this machine, a .localhost or .test name,
// or a private network address (a phone on the same Wi-Fi) is development; anything else is a deployment.
const BAKED = null;

export function isLocalHost(host) {
  const h = String(host || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return true;                                                       // node, file://, a test with no page
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.test') || h.endsWith('.local')) return true;
  if (h === '::1' || h === '0.0.0.0' || /^127\./.test(h)) return true;
  return /^10\./.test(h) || /^192\.168\./.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h);
}

export const PROD = BAKED ?? !isLocalHost(globalThis.location?.hostname);
