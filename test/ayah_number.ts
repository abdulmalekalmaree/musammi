// The mushaf page's ayah number (user 2026-11-10: plain digits, centred, not low): for every number a surah has, the
// digits' ink box is centred where the Complex centres its own digits in the ornament, one and two digits are as tall
// as allowed and three no wider than allowed, and the ink stays inside the ring's opening in every riwaya's font.
// Build: client/node_modules/.bin/esbuild test/ayah_number.ts --bundle --platform=node --format=esm --outfile=/tmp/hw/anum.mjs
// Run:   node /tmp/hw/anum.mjs   (from the repo root; exit 1 on a failure)
import { readFileSync, statSync } from 'node:fs';
import { AYAH_INK, DIGITS, ORNAMENT, ayahNumberLayout } from '../client/src/mushaf/ayahNumber';

let fails = 0;
const check = (label: string, ok: boolean, info: unknown = '') => {
  if (!ok || process.env.VERBOSE) console.log(`${ok ? 'OK  ' : 'FAIL'} ${label} ${typeof info === 'string' ? info : JSON.stringify(info)}`);
  fails += +!ok;
};

// The ring's opening (the enclosed background region, its box), measured on FreeType renders of ۝ at 1000 px/em
// (archive/campaign-2026-11-10/N3, measure_ring.py). Warsh's is the tightest from below (the beads), Hafs' kind the
// tightest on the sides. A margin of 0.06em is left on every side.
const OPENING: Record<string, { x0: number; x1: number; y0: number; y1: number }> = {
  warsh: { x0: 0.06, x1: 0.701, y0: 0.02, y1: 0.42 }, // y: the beads' top and the dome's shoulders, not the box's
  qaloon: { x0: 0.053, x1: 0.707, y0: -0.182, y1: 0.639 },
  'hafs, shouba, bazzi, qumbul, doori, soosi': { x0: 0.043, x1: 0.714, y0: 0.0, y1: 0.45 }, // the inner ellipse
};
const M = 0.06;

const quran: { a: number }[] = JSON.parse(readFileSync('client/public/riwayat/warsh/quran.json', 'utf8'));
const max = Math.max(...quran.map((x) => x.a));
check('the longest surah has 3-digit numbers', max >= 100, String(max));
let worst = { dx: 0, dy: 0 };
for (let n = 1; n <= max; n++) {
  const L = ayahNumberLayout(n);
  const cx = L.x + (L.ink.x0 + L.ink.x1) / 2, cy = L.y + (L.ink.y0 + L.ink.y1) / 2;
  worst = { dx: Math.max(worst.dx, Math.abs(cx - ORNAMENT.cx)), dy: Math.max(worst.dy, Math.abs(cy - ORNAMENT.cy)) };
  const h = L.ink.y1 - L.ink.y0, w = L.ink.x1 - L.ink.x0;
  if (n < 100) check(`${n}: as tall as allowed`, Math.abs(h - AYAH_INK.h) < 1e-9, { h });
  else check(`${n}: no wider than allowed`, w <= AYAH_INK.w + 1e-9 && h <= AYAH_INK.h + 1e-9, { w, h });
  for (const [k, o] of Object.entries(OPENING)) {
    const inside = L.x + L.ink.x0 >= o.x0 + M && L.x + L.ink.x1 <= o.x1 - M && L.y + L.ink.y0 >= o.y0 + M - 0.01 && L.y + L.ink.y1 <= o.y1 - M + 0.01;
    check(`${n}: inside the opening of ${k}`, inside, { x: [L.x + L.ink.x0, L.x + L.ink.x1], y: [L.y + L.ink.y0, L.y + L.ink.y1] });
  }
}
check('ink centred on the Complex digits\' centre (1..max)', worst.dx < 1e-9 && worst.dy < 1e-9, worst);
check('the centre is the ring\'s, not the glyph box\'s (0.27em: "low")', ORNAMENT.cy < 0.25);
check('Amiri\'s digits are tabular', DIGITS.adv.every((a) => a === DIGITS.adv[0]));

// the font ships with the page, small, with its licence; the CSS loads it and the number uses it
const woff = statSync('client/public/fonts/ayah-digits.woff2').size;
check('ayah-digits.woff2 is small', woff > 1000 && woff < 6000, String(woff));
check('its licence ships beside it', /SIL OPEN FONT LICENSE/i.test(readFileSync('client/public/fonts/ayah-digits-OFL.txt', 'utf8')));
const css = readFileSync('client/src/mushaf/mushaf.css', 'utf8');
check('mushaf.css loads it', css.includes("url(/fonts/ayah-digits.woff2)") && /\.num \.d \{[^}]*'Ayah Digits'/.test(css));
const view = readFileSync('client/src/mushaf/MushafView.tsx', 'utf8');
// (the sign is a button since 2026-11-21 and takes more than its number: the number it draws is still x.a, in plain digits)
check('no Eastern digits on the page', !/٠١٢٣٤٥٦٧٨٩/.test(view) && view.includes('<AyahNumber n={x.a} '));

console.log(fails ? `${fails} FAILED` : `all passed (numbers 1..${max})`);
process.exit(fails ? 1 : 0);
