// The ayah's end: the font's own ornament (۝) with the number in plain digits (1, 2, 3) inside it. User 2026-11-10:
// plain digits, not Eastern; earlier tries sat low (11-08 «يظهر الرقم نازلاً», «الأرقام نازلة… بخلاف الأصل») because
// the digits were placed against a box whose baseline was guessed from the line box (0.18em off), and their typeface
// was disliked («لا يعجبني خطّ الرقم»). Now the ornament and the digits are one SVG with a single baseline, so nothing
// depends on line metrics, and the digits' ink box (not their line box) is centred where the Complex centres its own
// digits in this ornament: measured on the KFGQPC fonts' ligatures (٧, ٤٩, ٢٨٦), the same in all 8 riwayat.
// The digits are Amiri Bold's (client/public/fonts/ayah-digits.woff2, scripts/build_ayah_digits.py prints DIGITS);
// the other typefaces tried are in archive/campaign-2026-11-10/N3.

/** Amiri Bold's digits 0-9, in em: advances and ink boxes [xMin, yMin, xMax, yMax], y up from the baseline. */
export const DIGITS = { adv: [0.532, 0.532, 0.532, 0.532, 0.532, 0.532, 0.532, 0.532, 0.532, 0.532], ink: [[0.051, -0.003, 0.481, 0.61], [0.114, -0.004, 0.4186, 0.628], [0.055, 0.0, 0.478, 0.627], [0.064, -0.006, 0.468, 0.627], [0.047, -0.005, 0.486, 0.629], [0.066, -0.006, 0.466, 0.631], [0.063, -0.006, 0.469, 0.63], [0.057, -0.011, 0.476, 0.626], [0.062, -0.006, 0.471, 0.618], [0.063, -0.006, 0.469, 0.63]] };

/** The ornament, in em of its font: ۝'s advance in every riwaya's KFGQPC font, the centre of the Complex's own digits
 *  in it (x from the glyph's origin, y up from the baseline), and the most the number's ink may take (one and two
 *  digits are as tall as AYAH_INK.h; three are narrowed to AYAH_INK.w). */
export const ORNAMENT = { advance: 0.779, cx: 0.381, cy: 0.221 };
export const AYAH_INK = { h: 0.28, w: 0.43 };

/** Where the number goes: its text, font size, and the start of its baseline (x, y up), in em of the ornament. */
export function ayahNumberLayout(n: number) {
  const ds = String(n).split('').map(Number);
  const x0 = DIGITS.ink[ds[0]][0];
  const x1 = ds.slice(0, -1).reduce((s, d) => s + DIGITS.adv[d], 0) + DIGITS.ink[ds[ds.length - 1]][2];
  const y0 = Math.min(...ds.map((d) => DIGITS.ink[d][1]));
  const y1 = Math.max(...ds.map((d) => DIGITS.ink[d][3]));
  const size = Math.min(AYAH_INK.h / (y1 - y0), AYAH_INK.w / (x1 - x0));
  return {
    text: String(n),
    size,
    x: ORNAMENT.cx - ((x0 + x1) / 2) * size,
    y: ORNAMENT.cy - ((y0 + y1) / 2) * size,
    ink: { x0: x0 * size, x1: x1 * size, y0: y0 * size, y1: y1 * size },
  };
}
