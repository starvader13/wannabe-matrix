// What a person remembers. Pure data and small functions, so it can be tested, saved and passed on in gossip.
// Episodes fade: salience halves in about a minute of world time, and anything faint enough is forgotten.
// Everything here is bounded, so a long afternoon never grows anyone's head.

export const CAP = 10;            // episodes held at once
export const KNOW = 8;            // people someone keeps a belief about
export const SPOTS = 4;           // places someone has learned to be wary of
export const TAU = 90;            // seconds for an episode to fade to a third of itself
export const FORGET = 0.05;       // fainter than this and it is gone

export function makeMemory() {
  return { eps: [], know: new Map(), spots: [] };
}

// How vivid an episode still is.
export const weight = (ep, now) => ep.sal * Math.exp(-Math.max(0, now - ep.t) / TAU);

// The same thing seen twice in a moment is one memory, refreshed, not two.
export function remember(m, ep, now) {
  ep.id = ep.id || `${ep.what}:${ep.who || '-'}:${Math.round(ep.t)}:${Math.round(ep.x / 32)}:${Math.round(ep.y / 32)}`;
  for (const o of m.eps) {
    if (o.id === ep.id) { if (ep.sal > o.sal) o.sal = ep.sal; return o; }
    if (o.what === ep.what && o.who === ep.who && Math.abs(o.t - ep.t) < 4 && Math.hypot(o.x - ep.x, o.y - ep.y) < 64) {
      o.sal = Math.max(o.sal, ep.sal);
      // Something only heard never moves what was seen: a seen moment keeps its own place, time and moment (seq), so
      // a report says where they actually saw it happen.
      if (o.src === 'saw' && ep.src !== 'saw') return o;
      o.t = Math.max(o.t, ep.t); o.x = ep.x; o.y = ep.y;
      if (ep.seq != null) o.seq = ep.seq;
      if (ep.src === 'saw') o.src = 'saw';
      return o;
    }
  }
  m.eps.push(ep);
  if (m.eps.length > CAP) {
    let worst = 0;
    for (let i = 1; i < m.eps.length; i++) if (weight(m.eps[i], now) < weight(m.eps[worst], now)) worst = i;
    m.eps.splice(worst, 1);
  }
  // Something frightening also marks the place it happened.
  if (ep.fear > 0) markSpot(m, ep.x, ep.y, ep.fear * ep.sal, now);
  return ep;
}

export function forget(m, now) {
  if (m.eps.length) m.eps = m.eps.filter(ep => weight(ep, now) >= FORGET);
  if (m.spots.length) m.spots = m.spots.filter(s => s.fear * Math.exp(-(now - s.t) / (TAU * 2)) >= FORGET);
}

// The most vivid episode that passes the test, or null.
export function recall(m, now, ok = () => true) {
  let best = null, bw = FORGET;
  for (const ep of m.eps) { const w = weight(ep, now); if (w >= bw && ok(ep)) { bw = w; best = ep; } }
  return best;
}

// Beliefs about other people: where they were last seen, and what one makes of them (impression, -1 to 1).
export function believe(m, who, x, y, t, imp = 0) {
  const b = m.know.get(who);
  if (b) {
    if (t >= b.t) { b.x = x; b.y = y; b.t = t; }
    b.imp = Math.max(-1, Math.min(1, b.imp + imp));
    m.know.delete(who); m.know.set(who, b);           // most recent last, so the oldest is first to go
    return b;
  }
  m.know.set(who, { x, y, t, imp: Math.max(-1, Math.min(1, imp)) });
  if (m.know.size > KNOW) m.know.delete(m.know.keys().next().value);
  return m.know.get(who);
}
export const belief = (m, who) => m.know.get(who) || null;

export function markSpot(m, x, y, fear, now) {
  for (const s of m.spots) if (Math.hypot(s.x - x, s.y - y) < 120) { s.fear = Math.min(1.5, s.fear + fear * 0.5); s.t = now; return; }
  m.spots.push({ x, y, fear: Math.min(1.5, fear), t: now });
  if (m.spots.length > SPOTS) { m.spots.sort((a, b) => b.fear - a.fear); m.spots.length = SPOTS; }
}
// How wary someone is of a spot: 0 if nothing bad happened near it.
export function fearAt(m, x, y, now, r = 150) {
  let f = 0;
  for (const s of m.spots) if (Math.hypot(s.x - x, s.y - y) < r) f = Math.max(f, s.fear * Math.exp(-(now - s.t) / (TAU * 2)));
  return f;
}

// Plain JSON, for a save or a test.
export function serialize(m) {
  return { eps: m.eps.map(e => ({ ...e })), know: [...m.know].map(([k, v]) => [k, { ...v }]), spots: m.spots.map(s => ({ ...s })) };
}
export function restore(o) {
  const m = makeMemory();
  if (!o) return m;
  m.eps = (o.eps || []).slice(-CAP).map(e => ({ ...e }));
  for (const [k, v] of (o.know || []).slice(-KNOW)) m.know.set(k, { ...v });
  m.spots = (o.spots || []).slice(0, SPOTS).map(s => ({ ...s }));
  return m;
}
