import { useEffect, useState } from 'react';

let cache = null;
/** Loads the photo manifests (licensed photos + supplied images) once. */
export function loadAssets() {
  if (!cache) cache = Promise.all(['/assets/credits.json', '/assets/generated.json'].map(u => fetch(u).then(r => (r.ok ? r.json() : [])).catch(() => [])))
    .then(([a, b]) => [...b, ...a].filter(x => x && x.file));
  return cache;
}

export function useAssets() {
  const [assets, setAssets] = useState([]);
  useEffect(() => { let on = true; loadAssets().then(a => on && setAssets(a)); return () => { on = false; }; }, []);
  return assets;
}

/**
 * Pick the best asset in `folders` whose subject/file contains every keyword of
 * the earliest matching keyword group. Returns null if none match.
 */
export function pick(assets, folders, groups = [[]], skip = []) {
  const fs = [].concat(folders);
  const pool = assets.filter(a => fs.some(f => a.file.startsWith(`/assets/${f}/`)) && !skip.includes(a.file));
  for (const g of groups) {
    const hit = pool.find(a => g.every(k => `${a.subject} ${a.file}`.toLowerCase().includes(k)));
    if (hit) return hit;
  }
  return null;
}
export const pickAll = (assets, folders, n = 6) => assets.filter(a => [].concat(folders).some(f => a.file.startsWith(`/assets/${f}/`))).slice(0, n);
