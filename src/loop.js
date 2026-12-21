// The main loop's clockwork: when a frame runs, and when the page sleeps instead.
// Power is spent per frame, so a frame is run only when the screen needs one. In play that is 60 a second (the
// player's Frame rate, or 30 with the battery saver); a display that refreshes faster lets the extra refreshes go
// by (src/quality.js frameDue). The screens that hold still need fewer, and between their frames the loop sleeps
// outright on a timer rather than waking on every refresh. A hidden page runs nothing at all.
// Nothing here knows the game: src/main.js hands in the step, and the browser's clock (tests hand in a fake one).

// What the screen in front of the player needs, in frames a second; 0 is play (as many as the frame rate allows).
// pad: a controller is plugged in. It is read by polling, so a still screen keeps it often enough to catch a quick tap.
export function screenRate(G, pad = false) {
  if (G.gfxLost || G.padLost) return 15;
  if (!G.started || G.over) return 30;            // the title's clock and the street breathing behind it; the ending
  if (G.help || G.code) return pad ? 30 : 15;     // the pause menu, Settings, the field notes, the loom: still pages
  if (G.dialog) return 30;                        // a conversation: the world behind it is stopped
  return 0;
}

// env: { raf, timeout, clear, now, hidden }        the browser's (or a test's)
// pace: { due(now, rate), wait(now), refresh(), reset() }   src/quality.js
// rate(): screenRate for this moment; run(now): one frame of the game, which must call loop.next() when done.
export function makeLoop(env, pace, rate, run) {
  let pending = false, sleepT = 0, asleep = false, idle = 0;
  const ask = () => { pending = true; env.raf(frame); };
  function frame(now) {
    pending = false;
    if (env.hidden()) { asleep = true; return; }   // a hidden page stops here; visible() starts it again
    idle = rate();
    if (!pace.due(now, idle)) { L.next(); return; }
    run(now, idle);
  }
  const L = {
    get idle() { return idle; }, get asleep() { return asleep; }, get sleeping() { return !!sleepT; },
    start() { if (!pending && !sleepT) ask(); },
    // Called once a frame has run (or been let go by): ask for the next.
    next() {
      if (env.hidden()) { asleep = true; return; }
      if (idle) {
        // Sleep until about a refresh and a half before the next frame is due, then ask for the refresh itself.
        const w = pace.wait(env.now()) - pace.refresh() * 1.5;
        if (w > 4) { sleepT = env.timeout(() => { sleepT = 0; ask(); }, w); return; }
      }
      ask();
    },
    // A key, a click or a touch on a still screen is answered on the next refresh, not the next idle frame.
    // In play this does nothing: the rhythm stays even.
    wake() {
      if (!idle || asleep) return;
      pace.reset();
      if (sleepT) { env.clear(sleepT); sleepT = 0; ask(); }
    },
    // The page was shown again: start from a fresh clock. Returns true when the loop had stopped.
    visible() {
      if (env.hidden() || !asleep) return false;
      asleep = false; pace.reset();
      if (!pending && !sleepT) ask();
      return true;
    },
  };
  return L;
}
