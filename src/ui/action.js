// One instruction at a time, in the same place as the objective. Read the
// actual action clocks, including hit pause. No independent UI countdown.
import { DODGE } from '../traversal.js';
import { G } from '../state.js';
import { vaultFrom } from '../things.js';
import { palmReady, threatened, vaultReach } from '../player.js';
import { keyed } from '../prompts.js';
import { BONE, BLUE, DARK, RED, label, text, rect, limit } from './paint.js';

export function actionCue(p) {
  if (G.realm !== 'sim' || p.auto || p.ko > 0 || p.stun > 0 || p.channel || G.fade) return null;
  if (G.filing && G.filing.phase === 'held') return null;     // held: the Filing draws its own one prompt (src/ui/notices.js)
  if (p.charging) return palmReady(p) ? ['RELEASE', 'Palm strike', 1] : ['HOLD', 'Gathering force', p.holdT/.6];
  if (p.wallRun) return ['', 'Wall kick', p.wallRun.t / p.wallRun.total];
  if (p.vault) {
    if (G.rank >= 2) return p.vault.kick ? ['', 'Kick on landing', 1] : ['{STRIKE}', 'Kick on landing', 1-p.vault.t/p.vault.total];
    return null;
  }
  if (p.vaultQ) return ['', p.vaultQ.on.len ? 'Car vault' : 'Hop', null];
  if (p.dodge && !p.dodge.leap && G.rank >= 2) return ['{STRIKE}', 'Flying kick', p.dodge.t/DODGE];
  if (p.counterT > 0 && (!p.dodge || p.dodge.t <= .12)) return ['{STRIKE}', 'Counter  ×2', p.counterT/p.perfectTotal, true];
  if (G.stage >= 3 && !p.roof && !p.dodge && !(p.dropT > 0) &&
      !(p.landing?.big && p.landing.t > .18) && p.dodgeCd <= 0 && threatened(p))
    return ['{DODGE}', 'Dodge now', null];
  if (p.perfectT > 0) return ['', 'Between ticks', p.perfectT/p.perfectTotal, true];
  if (p.focusOn) return ['{FOCUS}', 'Release focus', p.focus/100, true];
  const speed = Math.hypot(p.vx,p.vy);
  if (p.moving && speed > 35 && !p.roof && !p.dodge && p.dodgeCd <= 0 &&
      p.atk.phase === 'idle' && !p.reaction && !p.landing && !(p.dropT > 0)) {
    const over = vaultFrom(p,p.vx/speed,p.vy/speed,vaultReach(p));
    // The run (Space held) takes her over it as she arrives; a press of Space does it on demand.
    if (over && (!over.on.len || G.rank >= 2)) return ['{RUN}',over.on.len ? 'Car vault' : 'Hop',null];
  }
  return null;
}

export const ACTION_HEIGHT = 46;
export function drawAction(c, w, y, cue) {
  const [token, title, fraction, slow] = cue, key = keyed(token);   // the key's name, or the pad's button
  const color = slow ? BLUE : BONE;
  const width = Math.min(246, w - 346), x = (w-width)/2;
  const kw = key ? Math.min(width*.39,Math.max(32,20 + key.length*10)) : 0;
  rect(c,x,y,width,fraction == null ? 36 : ACTION_HEIGHT,'#080e14e8');
  if (key) {
    rect(c,x,y,kw,36,color);
    label(c,key,x+kw/2,y+19,DARK,'center',kw-8,13);
  }
  text(c,title,x+(width+kw)/2,y+18,16,color,600,'center',width-kw-12);
  if (fraction != null) {
    const pitch = width/30;
    for (let i=0;i<30;i++) {
      const lit = i < limit(fraction)*30;
      rect(c,x+i*pitch,y+38,pitch-1, i%5 ? 4 : 7,lit ? slow ? BLUE : RED : '#0a1016bf');
    }
  }
}
