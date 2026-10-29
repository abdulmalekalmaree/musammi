// Copies the sessions saved on Cloudflare (KV) into sessions/ on the laptop, for review.
// Safe to run any time: it fetches what was written since the last pull (kept in sessions/.pulled, the server's time).
// A session is saved again and again while it runs, under the same key: a newer save replaces the file pulled before.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const key = readFileSync(join(ROOT, '.env'), 'utf8').match(/^ACCESS_KEY=(.*)$/m)[1].trim();
const dir = join(ROOT, 'sessions');
const mark = join(dir, '.pulled');
const OVERLAP = 5 * 60 * 1000; // KV lists lag behind writes (up to a minute): look back a little each time
mkdirSync(dir, { recursive: true });
const last = existsSync(mark) ? readFileSync(mark, 'utf8').trim() : '';
// an older .pulled holds the last key pulled (s:<time>): that time is where to go on from
const since = last.startsWith('s:') ? Date.parse(last.slice(2)) : Number(last) || 0;

const r = await fetch('https://musammi.benjelloun.dev/api/sessions?since=' + since, { headers: { 'X-Access-Key': key } });
if (!r.ok) throw new Error('pull failed: ' + r.status);
const { now, items } = await r.json();
let changed = 0;
for (const { key: k, value } of items) {
  const file = join(dir, k.slice(2).replace(/[:.]/g, '-') + '.json');
  const text = JSON.stringify(value, null, 1);
  if (existsSync(file) && readFileSync(file, 'utf8') === text) continue; // seen in the overlap, unchanged
  writeFileSync(file, text);
  changed++;
}
if (now) writeFileSync(mark, String(now - OVERLAP));
console.log(`pulled ${changed} session(s)`);
