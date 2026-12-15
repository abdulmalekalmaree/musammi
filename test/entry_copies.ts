// 12-07 01:00: Back from «دليل البدء» (/guide) onto the mushaf ran the 11-21 build (index-BFcY9nRn) for seven sessions:
// Chrome serves a history navigation from its HTTP cache without asking the server (must-revalidate is not honoured
// there, no-store is), and /mushaf had been cached two weeks earlier (archive/campaign-2026-12-15/I1.md; the browser
// proof is archive/campaign-2026-12-15/I1/exp.mjs and exp2.mjs, headless Chrome: Back = old build with no request;
// with no-store + a cache:'reload' fetch at load, Back = the new build).
// What holds here:
//  1. the app's HTML (/, /index.html, /mushaf) is sent no-store (client/public/_headers); hashed bundles are not;
//  2. each load asks the server again for /, /mushaf and the page's own address, bypassing the cache, and a failed
//     request throws nothing;
//  3. App.tsx runs it after load (off the session's start).
// Build: client/node_modules/.bin/esbuild test/entry_copies.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/ec.mjs
import { readFileSync } from 'node:fs';
import { cachedLoad, entryUrls, refreshEntryCopies } from '../client/src/utils/entryCopies';

let fails = 0;
const check = (name: string, ok: boolean, info = '') => {
  console.log(`${ok ? 'OK' : 'FAIL'} ${name}${ok ? '' : ' ' + info}`);
  if (!ok) fails++;
};

// 1. _headers
const rules = new Map<string, string[]>();
let cur = '';
for (const line of readFileSync('client/public/_headers', 'utf8').split('\n')) {
  if (!line.trim() || line.startsWith('#')) continue;
  if (!/^\s/.test(line)) rules.set((cur = line.trim()), []);
  else rules.get(cur)!.push(line.trim());
}
for (const p of ['/', '/index.html', '/mushaf']) check(`_headers: ${p} no-store`, (rules.get(p) ?? []).includes('Cache-Control: no-store'), JSON.stringify(rules.get(p)));
check('_headers: no rule on /assets or a wildcard (bundles keep the default)', ![...rules.keys()].some((k) => k.includes('*') || k.startsWith('/assets')), [...rules.keys()].join(' '));

// 2. the addresses and the requests
check('entryUrls: installed mushaf app', JSON.stringify(entryUrls('/mushaf', '')) === '["/","/mushaf"]', JSON.stringify(entryUrls('/mushaf', '')));
check('entryUrls: own address with its query', JSON.stringify(entryUrls('/', '?p=12')) === '["/","/mushaf","/?p=12"]', JSON.stringify(entryUrls('/', '?p=12')));
const calls: [string, RequestInit][] = [];
await refreshEntryCopies('/mushaf', '', async (u, i) => void calls.push([u, i]));
check('refresh: two requests, cache reload', calls.length === 2 && calls.every(([, i]) => i.cache === 'reload'), JSON.stringify(calls));
let threw = false;
try {
  await refreshEntryCopies('/mushaf', '', () => Promise.reject(new Error('offline')));
} catch {
  threw = true;
}
check('refresh: offline throws nothing', !threw);

// 3. wired in App.tsx, after load
const app = readFileSync('client/src/App.tsx', 'utf8');
check('App.tsx: refreshEntryCopies on a timer after load', /setTimeout\(\(\) => void refreshEntryCopies\(location\.pathname, location\.search\), \d{4}\)/.test(app));

// 4. a load served from the cache checks its build at once; a page restored from the back-forward cache too (S1 §5)
check('cachedLoad: back_forward, reload+discarded yes; navigate, reload, reload+update no',
  cachedLoad('back_forward') && cachedLoad('reload+discarded') && cachedLoad('navigate+discarded') && !cachedLoad('navigate') && !cachedLoad('reload') && !cachedLoad('reload+update'), '');
check('App.tsx: stale check at a cached load and on pageshow persisted', /if \(cachedLoad\(PAGE_LOAD\)\) check\(\);/.test(app) && /addEventListener\('pageshow', onShow\)/.test(app) && /if \(!e\.persisted\) return;/.test(app));

console.log(fails ? `${fails} FAILED` : 'all OK');
process.exit(fails ? 1 : 0);
