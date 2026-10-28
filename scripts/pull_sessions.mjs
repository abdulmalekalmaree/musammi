// Copies the sessions saved on Cloudflare (KV) into sessions/ on the laptop, for review.
// Safe to run any time: it only fetches what is new (the last key pulled is kept in sessions/.pulled).
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const key = readFileSync(join(ROOT, '.env'), 'utf8').match(/^ACCESS_KEY=(.*)$/m)[1].trim();
const dir = join(ROOT, 'sessions');
const mark = join(dir, '.pulled');
mkdirSync(dir, { recursive: true });
const after = existsSync(mark) ? readFileSync(mark, 'utf8').trim() : '';

const r = await fetch('https://musammi.benjelloun.dev/api/sessions?after=' + encodeURIComponent(after), { headers: { 'X-Access-Key': key } });
if (!r.ok) throw new Error('pull failed: ' + r.status);
const { items } = await r.json();
for (const { key: k, value } of items) {
  writeFileSync(join(dir, k.slice(2).replace(/[:.]/g, '-') + '.json'), JSON.stringify(value, null, 1));
}
if (items.length) writeFileSync(mark, items[items.length - 1].key);
console.log(`pulled ${items.length} session(s)`);
