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
  if (h === '::1' || h === '0.0.0.0') return true;
  // The private ranges only for a real IPv4 address: 10.example.com or 192.168.evil.com is a name, not a range.
  const ip = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (!ip || ip.slice(1).some(n => +n > 255)) return false;
  const [a, b] = [+ip[1], +ip[2]];
  return a === 127 || a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
}

// One query parameter, parsed properly (`?2d`, `?mute`, `?loom=short`): a substring test would let an ad click id
// that happens to contain "2d" switch the renderer. Returns null when the parameter is absent, '' for a bare flag.
export function urlParam(name, search = globalThis.location?.search) {
  try { return new URLSearchParams(search || '').get(name); } catch { return null; }
}

export const PROD = BAKED ?? !isLocalHost(globalThis.location?.hostname);
