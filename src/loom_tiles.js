// The short loom fills gaps in ordinary Weft. The choices are the same in
// every city. Only practice and the wall itself know if a thread works.
const range = (lo, hi) => Array.from({ length: hi - lo + 1 }, (_, i) => i + lo);
const books = [
  ['!hold §', [1, 2, 3, 5]],
  [`on hurt:
  if @iris.hp § 35:
    !hold 5
  end
§`, ['>', '<', '='], ['stop', 'end', 'cut']],
  [`on watcher g:
  if §:
    !stun g
  end
end`, ['g.oniris', 'g.held', 'g.armed']],
  [`on hurt:
  let on_her = ?watchers | where §
  if #on_her §:
    let weak = on_her | first
    each g in on_her:
      if g.hp § weak.hp:
        let weak = g
      end
    end
    !shed weak
  end
end`, ['oniris = yes', 'armed = yes', 'oniris = no'], ['>= 2', '>= 3', '> 3'], ['<', '>', '=']],
  [`on call n:
  if n = 1:
    let s = ?sleepers | §
    !say s.name + " holds on to " + §
  end
end`, ['first', 'nearest @iris | first'], ['s.name', 's.hold', 's.doubt']],
  [`on raid:
  let left = ?raid
  while left §:
    wait 0.5
    let left = §
  end
  !lamp 20
end`, ['> 8', '< 8', '> 3'], ['left', '?time', '?raid']],
  [`rite cover n:
  if @iris.hp § 35: give no end
  !hold n
  give yes
end
on hurt: § end
on call n:
  if n = 1: § end
end`, ['<', '=', '>='], ['!hold 4', '&cover 4'], ['&cover 6', '!hold 6']],
];

const ledger = [
  `let s = 0
let sign = 1
each n in x:
  let s = s + n * sign
  let sign = -sign
end
give s + #x * §`,
  `let s = 0
let f = x | first
each n in x:
  if n > f: let s = s + n end
end
give s + #x * §`,
  `let hi = x | first
let lo = hi
each n in x:
  if n > hi: let hi = n end
  if n < lo: let lo = n end
end
give (hi - lo) * § + #x`,
];
const rules = ['Alternate + −', 'Sum above first', 'High − low'];
const walls = [
  ['give (x * § + §) % §', [3, 4, 6, 7], range(2, 9), [17, 19, 22, 23, 26, 29, 31]],
  [`if x % § = §:
  give § - x
end
give x * § + §`, [3, 4, 5], range(0, 4), range(90, 140), [2, 3, 5], range(1, 9)],
  [rule => '~ §\n' + (ledger[rules.indexOf(rule)] || 'let k = §'), rules, range(2, 5)],
  [`let s = x * § + ?hacktime * §
if ?door > 0:
  let s = s - §
end
give s`, [2, 3, 4], [1, 2, 3], range(20, 60)],
  [`let h = §
each n in x:
  if n % § = 0:
    let h = h + n
  else:
    let h = h * § + n
  end
  let h = h % §
end
give h`, range(5, 20), [3, 4, 5], [3, 5, 7], [37, 41, 53, 61, 71]],
];

// The tiles that rebuild a wall's own rule, from the constants it rolled.
// Tests and the phone driver use it to prove every roll can be tapped in.
export const wallKey = (id, w) => id === 3 ? [rules[w.gaps[0]], w.gaps[1]] : w.gaps;

// The preview and the submitted text come from the very same pieces.
export function tiles(page, id) {
  const key = page === 'wall';
  const [pattern, ...options] = (key ? walls : books)[id - 1];
  const values = options.map(() => null);
  return {
    id, options, values, gap: 0,
    get complete() { return !values.includes(null); },
    pick(value) {
      if (!options[this.gap].includes(value)) return;
      values[this.gap] = value;
      const next = values.indexOf(null);
      if (next >= 0) this.gap = next;
    },
    pieces() {
      const body = typeof pattern === 'function' ? pattern(values[0]) : pattern;
      return (key ? 'rite key x:\n  ' + body.replaceAll('\n', '\n  ') + '\nend' : body).split('§');
    },
    source() {
      if (!this.complete) return null;
      return this.pieces().reduce((src, part, i) => src + values[i - 1] + part);
    },
  };
}
