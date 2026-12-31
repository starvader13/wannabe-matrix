// Where the public build may be written, and the only folder tools/release/build.mjs ever wipes.
//
// There is exactly one: RELEASE below, inside the game folder (git-ignored). A path is taken only if, with its parent folder's
// links resolved (realpath), it is that folder, and the folder itself is not a link. Anything else, a relative
// path, ~/release, another project's dist/release, is refused before anything is touched. (The default used to be
// worked out from the script's place, ../../release, which run from the main repo was ~/release.)
//
// Wiping keeps release/.vercel/: the Vercel CLI's link from this folder to its project.
import { existsSync, lstatSync, readdirSync, realpathSync, rmSync } from 'node:fs';
import { basename, dirname, isAbsolute, join } from 'node:path';

export const RELEASE = '/Users/starvader/Developer/wannabe-matrix/release';
export const KEEP = ['.vercel'];

// The real path of `out` if it is the release folder; throws otherwise.
export function releaseDir(out) {
  if (typeof out !== 'string' || !out || !isAbsolute(out)) throw new Error(`refusing ${JSON.stringify(out)}: the release folder is ${RELEASE}`);
  let parent, allowed;
  try { parent = realpathSync(dirname(out)); } catch { throw new Error(`refusing ${out}: its folder does not exist (the release folder is ${RELEASE})`); }
  try { allowed = realpathSync(dirname(RELEASE)); } catch { throw new Error(`refusing ${out}: ${dirname(RELEASE)} does not exist`); }
  const real = join(parent, basename(out));
  if (real !== join(allowed, basename(RELEASE))) throw new Error(`refusing ${out}: the release folder is ${RELEASE}`);
  if (existsSync(real) && lstatSync(real).isSymbolicLink()) throw new Error(`refusing ${out}: it is a link`);
  return real;
}

// Empties `dir`, keeping the names in `keep` at its top level. Exported for the tests, which run it on a scratch
// folder; the build only ever reaches it through wipeRelease.
export function clearKeeping(dir, keep = KEEP) {
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) if (!keep.includes(name)) rmSync(join(dir, name), { recursive: true, force: true });
}

export function wipeRelease(out) {
  const dir = releaseDir(out);
  clearKeeping(dir);
  return dir;
}
