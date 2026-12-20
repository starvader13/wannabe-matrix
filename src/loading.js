// The wait before the game: a title, a thin bar and a word about what is happening, over the dark page.
// It builds its own few elements so it can be on screen before anything else has arrived (index.html asks for this
// file first), and it removes them when the first picture is ready. With no page to draw on (tests), it does nothing.
const page = typeof document !== 'undefined' && document.body && document.body.appendChild ? document : null;
let root = null, bar = null, note = null, shown = 0, gone = false;

function build() {
  if (!page || root || gone) return;
  root = page.createElement('div'); root.id = 'boot'; root.setAttribute('role', 'status'); root.setAttribute('aria-live', 'polite');
  root.style.cssText = 'position:fixed;inset:0;z-index:30;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;' +
    'background:#131614;color:#d9e8ee;font:600 13px/1 "Avenir Next","Futura","Helvetica Neue",Arial,sans-serif;letter-spacing:.32em;text-transform:uppercase;' +
    'transition:opacity .45s ease;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);';
  const title = page.createElement('div'); title.textContent = 'Between Ticks'; title.style.cssText = 'font-size:clamp(18px,4.2vw,30px);letter-spacing:.42em;margin-right:-.42em;color:#f4fafb;';
  const track = page.createElement('div'); track.style.cssText = 'width:min(300px,58vw);height:2px;background:#2a3338;overflow:hidden;';
  bar = page.createElement('div'); bar.style.cssText = 'width:100%;height:100%;background:#2aa7c9;transform-origin:0 50%;transform:scaleX(0);transition:transform .25s ease-out;';
  note = page.createElement('div'); note.style.cssText = 'font-size:11px;font-weight:500;color:#95abb7;min-height:1em;';
  track.appendChild(bar); root.append(title, track, note); page.body.appendChild(root);
}

export const loading = {
  // How far along, 0 to 1 (it never moves backwards), and optionally what is being done.
  progress(k, label) {
    build(); if (!root) return;
    shown = Math.max(shown, Math.min(1, k)); bar.style.transform = `scaleX(${shown.toFixed(3)})`;
    if (label) note.textContent = label;
  },
  // A pause just long enough for the browser to paint what was last said, before a long stretch of work.
  breath: () => new Promise(r => setTimeout(r, page ? 24 : 0)),
  // The picture is ready: fade out and go.
  done() {
    gone = true; if (!root) return;
    globalThis.performance?.mark?.('evergreen-ready');
    const el = root; root = null; bar.style.transform = 'scaleX(1)'; el.style.opacity = '0'; el.style.pointerEvents = 'none';
    setTimeout(() => el.remove(), 500);
  },
  // Something went wrong enough that the game cannot start: say so instead of leaving a bar that never fills.
  fail(text) { build(); if (root) { note.textContent = text; note.style.color = '#ffab94'; } },
};
loading.progress(0.02, 'Loading');
