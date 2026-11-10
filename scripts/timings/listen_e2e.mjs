// The listening page driven in a real browser (Chrome's debugging protocol, no dependency; Node ≥ 22):
//   node scripts/timings/listen_e2e.mjs http://127.0.0.1:8791/ [debug port]
// scripts/timings/listen_e2e.sh starts the page on a copy of the timing files and a headless Chrome, then runs this.
// It clicks what a listener clicks (play, select, nudge, jumla, save, a bad correction, unmark, next, goto) and
// reads what the page shows. Exit 1 on a failure.
const base = process.argv[2], port = process.argv[3] || '9333';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tabs = await (await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(base)}`, { method: 'PUT' })).json();
const ws = new WebSocket(tabs.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const pending = new Map(); const logs = [];
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } else if (m.method === 'Runtime.consoleAPICalled' || m.method === 'Runtime.exceptionThrown') logs.push(JSON.stringify(m.params).slice(0, 300)); };
const send = (method, params = {}) => new Promise((r) => { const n = ++id; pending.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
const ev = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 400)); return r.result?.result?.value; };
await send('Runtime.enable');
let fails = 0; const check = (label, ok, info = '') => { console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} ${ok ? '' : JSON.stringify(info)}`); fails += +!ok; };
const click = (sel) => ev(`document.querySelector(${JSON.stringify(sel)}).click()`);
const state = () => ev(`({title: document.getElementById('title').textContent, why: document.getElementById('why').textContent, count: document.getElementById('count').textContent, state: document.getElementById('state').textContent, words: [...document.querySelectorAll('.w')].map(e => ({t: e.firstChild.textContent, ms: e.querySelector('small').textContent, c: e.className})), list: [...document.querySelectorAll('#list button')].map(b => b.textContent + (b.className ? '*' : '')), t: document.getElementById('a').currentTime, paused: document.getElementById('a').paused, src: document.getElementById('a').src, err: document.getElementById('a').error && document.getElementById('a').error.message})`);
await sleep(2500);
let s = await state();
check('the page loads a reciter and its list of doubted ayat', s.list.length > 0 && /للاستماع/.test(s.count), s.count);
check('the first doubted ayah is opened with its reason and its words', s.words.length > 2 && s.why.length > 0, { title: s.title, why: s.why });
console.log('   ', s.title, '|', s.why.split('\n')[0], '|', s.words.length - 1, 'words', '|', s.count);
const key = s.title.match(/(\d+:\d+)/)[1];
// play the ayah: the audio must move inside the ayah's span and stop at its end
const first = Number(s.words[0].ms), end = Number(s.words.at(-1).ms);
await click('#pAyah'); await sleep(3500);
s = await state();
check('▶ الآية: the audio plays inside the ayah', !s.err && s.t >= first - 0.05 && s.t <= end + 0.3 && s.t > first + 0.5, { t: s.t, first, end, err: s.err, paused: s.paused, src: s.src });
check('the word being said is outlined', s.words.some((w) => w.c.includes('now')) || s.paused, s.words.map((w) => w.c));
await click('#stop'); await sleep(200);
// select word 2, play the word alone: it stops by itself near the next word's onset
await ev(`document.querySelectorAll('.w')[2].click()`);
s = await state();
check('a click selects the word', s.words[2].c.includes('sel'), s.words[2]);
await click('#pWord'); await sleep(200);
const w2 = Number(s.words[2].ms), w3 = Number(s.words[3].ms);
for (let n = 0; n < 60; n++) { await sleep(250); s = await state(); if (s.paused) break; }
check('▶ الكلمة وحدها stops by itself before the next word', s.paused && s.t >= w2 - 0.15 && s.t <= w3 + 0.25, { t: s.t, w2, w3 });
// nudge the selected word by +50 ms and −10 ms, toggle a jumla, save and accept
const before = Number(s.words[2].ms);
await click('[data-d="50"]'); await click('[data-d="-10"]');
s = await state();
check('nudges move the shown onset (+50 −10 = +40 ms)', Math.abs(Number(s.words[2].ms) - (before + 0.04)) < 0.006, { before, now: s.words[2].ms });
const wasJ = s.words[2].c.includes(' j');
await click('#jumla'); s = await state();
check('«بداية جملة» toggles the green bar', s.words[2].c.includes(' j') !== wasJ, s.words[2].c);
await click('#save'); await sleep(1500);
s = await state();
check('«احفظ التصحيح واقبلها»: saved, the ayah is accepted and struck in the list', /حُفظ|✓/.test(s.state + s.title) && s.title.includes('✓') && s.list.includes(key + '*'), { state: s.state, title: s.title });
check('the reopened ayah shows the corrected onset and jumla', Math.abs(Number(s.words[2].ms) - (before + 0.04)) < 0.006 && s.words[2].c.includes(' j') !== wasJ, s.words[2]);
console.log('    after save:', s.title, '|', s.count, '|', s.state);
// a bad correction is refused: word 3 put before word 2
await ev(`document.querySelectorAll('.w')[3].click()`);
for (let n = 0; n < 12; n++) await click('[data-d="-200"]');
await click('#save'); await sleep(1500);
s = await state();
console.log('    bad mark →', s.state, '|', s.why.split('\n').slice(-1)[0]);
check('a correction that breaks the order is reported, not silently kept', /does not come after|ends|word/.test(s.state + s.why), { state: s.state, why: s.why });
// unmark: the aligner's entry returns and the ayah is held again
await click('#unmark'); await sleep(1500);
s = await state();
check('«امحُ تصحيحات هذه الآية» restores the aligner\'s entry and the ayah is held again', Math.abs(Number(s.words[2].ms) - before) < 0.006 && !s.title.includes('✓') && s.list.includes(key), { now: s.words[2].ms, before, title: s.title });
// next / goto
await click('#next'); await sleep(800); s = await state();
check('«الآية التالية» opens the next ayah', !s.title.includes(key + ' ') && /\d+:\d+/.test(s.title), s.title);
await ev(`document.getElementById('goto').value = '112:1'`); await click('#open'); await sleep(800); s = await state();
check('goto 112:1 opens an ayah that passed (published with word times)', s.title.includes('112:1') && !s.title.includes('بلا توقيت') && s.words.every((w) => w.ms !== '—'), { title: s.title, why: s.why });
await click('#pJumla'); await sleep(2500); s = await state();
check('▶ جملة الكلمة plays', s.t > 0 && !s.err, { t: s.t, err: s.err });
await click('#stop');
if (logs.length) console.log('console:', logs.slice(0, 5));
console.log(fails ? `${fails} FAILED` : 'all passed');
await fetch(`http://127.0.0.1:${port}/json/close/${tabs.id}`);
ws.close();
process.exit(fails ? 1 : 0);
