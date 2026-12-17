// Copies the sessions saved on Cloudflare (KV) into sessions/ on the laptop, for review.
// Safe to run any time: it fetches what was written since the last pull (kept in sessions/.pulled, the server's time).
// A session is saved again and again while it runs, under the same key: a newer save replaces the file pulled before.
// Their audio goes to sessions/audio/<session>/ as slices, joined into sessions/audio/<session>.webm (a hole in the slices is reported).
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join, dirname, extname } from 'node:path';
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

const BASE = process.env.BASE || 'https://musammi.benjelloun.dev';
const r = await fetch(BASE + '/api/sessions?since=' + since, { headers: { 'X-Access-Key': key } });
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

// Audio before the mark: a failure here is fetched again next time. 404: no bucket on this Worker.
const a = await fetch(BASE + '/api/audio?since=' + since, { headers: { 'X-Access-Key': key } });
if (!a.ok && a.status !== 404) throw new Error('audio pull failed: ' + a.status);
const slices = a.ok ? (await a.json()).keys : [];
const touched = new Set();
for (const name of slices) {
  const [session, slice] = name.split('/');
  const folder = join(dir, 'audio', session.replace(/[:.]/g, '-'));
  if (existsSync(join(folder, slice))) continue;
  const s = await fetch(BASE + '/api/audio?key=' + encodeURIComponent(name), { headers: { 'X-Access-Key': key } });
  if (!s.ok) throw new Error('audio pull failed: ' + s.status);
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, slice), Buffer.from(await s.arrayBuffer()));
  touched.add(folder);
}
for (const folder of touched) {
  const parts = readdirSync(folder).sort();
  const seqs = parts.map((p) => parseInt(p, 10));
  if (seqs.some((n, i) => n !== i)) console.warn(`${folder}: a slice is missing, the audio after it may not play`);
  writeFileSync(folder + extname(parts[0]), Buffer.concat(parts.map((p) => readFileSync(join(folder, p)))));
}

if (now) writeFileSync(mark, String(now - OVERLAP));
console.log(`pulled ${changed} session(s), ${touched.size} with new audio`);
