// Warsh reference ranges + live position tracking (pure; runs in browser and Node tests).
import { normalizeTranscript } from '../utils/arabic';

export interface Ayah {
  id: number;
  s: number;
  a: number;
  p: number;
  j: number;
  t: string; // KFGQPC Warsh text (ends with the ayah number glyph)
  c: string; // normalized
}

export interface SurahInfo {
  no: number;
  name_ar: string;
  ayah_count: number;
}

const ind = (n: number) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[+d]);

/** From the chosen ayah to ~one hizb ahead (10 muṣḥaf pages; KFGQPC data has no hizb markers). */
export function rangeFrom(quran: Ayah[], s: number, a: number, pages = 10, maxAyat = 160): Ayah[] {
  let i = quran.findIndex((x) => x.s === s && x.a === a);
  if (i < 0) i = quran.findIndex((x) => x.s === s);
  if (i < 0) return [];
  const lastPage = quran[i].p + pages - 1;
  const out: Ayah[] = [];
  for (let k = i; k < quran.length && quran[k].p <= lastPage && out.length < maxAyat; k++) out.push(quran[k]);
  return out;
}

/** Words a riwaya reads differently from Hafs, keyed by "surah:ayah" in its numbering (scripts/build_riwayat.py). */
export type HafsDiffs = Record<string, [warsh: string, hafs: string][]>;

export function formatReference(
  ayat: Ayah[],
  surahs: SurahInfo[],
  diffs: HafsDiffs = {},
  riwaya = 'ورش',
): string {
  if (!ayat.length) return '';
  const lines: string[] = [`REFERENCE TEXT (KFGQPC، رواية ${riwaya}) — كل آية مضبوطة برسم مصحف الرواية، وبعدها ‹الكلمات مجردة› لتسهيل المقارنة:`];
  let cur = -1;
  for (const x of ayat) {
    if (x.s !== cur) {
      cur = x.s;
      const name = surahs.find((q) => q.no === x.s)?.name_ar ?? String(x.s);
      lines.push(`— سورة ${name} (رقمها ${x.s}) —`);
    }
    lines.push(`[${x.s}:${x.a}] ${x.t.replace(/\u00a0?[\u0660-\u0669]+\s*$/, '').trim()} (${ind(x.a)})  ‹${x.c}›`);
  }
  const farsh = ayat.flatMap((x) => (diffs[`${x.s}:${x.a}`] ?? []).map(([w, h]) => `[${x.s}:${x.a}] ${riwaya}: ${w} — (حفص: ${h})`));
  if (farsh.length) {
    lines.push('', `فروق ${riwaya} عن حفص في هذا المقطع (صيغة ${riwaya} هي الصواب هنا، وصيغة حفص خطأ):`, ...farsh);
  }
  return lines.join('\n');
}

const sim = (a: string, b: string) => {
  if (a === b) return 1;
  const m = a.length, n = b.length;
  if (!m || !n) return 0;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++)
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return 1 - prev[n] / Math.max(m, n);
};

/** Follows the reciter through the reference range using the live input transcription. */
export class PositionTracker {
  private words: { w: string; idx: number }[] = []; // idx → index in ayat
  private ptr = 0;
  private pending = '';
  ayat: Ayah[] = [];
  /** Set when a stretch was found further on than where the reciter was: the ayat in between were left out. */
  skipped: { from: Ayah; to: Ayah } | null = null;
  private matched = 0; // words matched since the range was opened

  /**
   * A whole stretch (the transcript arrives per stretch): where in the range does it fit best? If clearly
   * further on than the current place, the reciter jumped (often to a similar ayah) and left ayat out.
   */
  private placeStretch(ws: string[]): void {
    if (ws.length < 4 || this.matched < 6) return; // not before the starting place is confirmed
    const fits = (k: number) => {
      let hit = 0, j = k;
      for (const w of ws) {
        for (let t = j; t < Math.min(j + (hit ? 3 : 6), this.words.length); t++) {
          if (sim(w, this.words[t].w) >= 0.8) { hit++; j = t + 1; break; }
        }
      }
      return { hit, end: j };
    };
    const here = fits(Math.max(0, this.ptr - 3));
    if (here.hit >= ws.length * 0.5) return; // continues where it was
    let best = -1, bestHit = 0, bestEnd = 0;
    for (let k = this.ptr + 8; k < this.words.length; k++) {
      const f = fits(k);
      if (f.hit > bestHit) { best = k; bestHit = f.hit; bestEnd = f.end; }
    }
    if (best < 0 || bestHit < Math.max(4, ws.length * 0.7)) return;
    const from = this.ayat[this.words[Math.max(0, Math.min(this.ptr, this.words.length) - 1)].idx]; // last ayah reached
    const to = this.ayat[this.words[best].idx];
    if (to.id - from.id >= 2) {
      this.skipped = { from, to };
      this.ptr = bestEnd;
    }
  }

  setRange(ayat: Ayah[], keepPosition = false) {
    const curId = keepPosition ? this.current()?.id : undefined;
    this.ayat = ayat;
    this.words = [];
    ayat.forEach((x, idx) => {
      for (const w of normalizeTranscript(x.c || x.t).split(' ')) if (w) this.words.push({ w, idx });
    });
    this.ptr = 0;
    if (curId !== undefined) {
      const k = this.words.findIndex((x) => ayat[x.idx].id === curId);
      if (k >= 0) this.ptr = k;
    }
    this.pending = '';
    this.matched = 0;
  }

  /** Feed incremental transcription chunks. Returns true when the position moved. */
  feed(chunk: string): boolean {
    this.pending += chunk;
    // Only consume complete words (a chunk may end mid-word).
    const lastSpace = this.pending.lastIndexOf(' ');
    if (lastSpace < 0) return false;
    const done = this.pending.slice(0, lastSpace);
    this.pending = this.pending.slice(lastSpace + 1);
    const before = this.ptr;
    this.placeStretch(normalizeTranscript(done).split(' ').filter((w) => w.length >= 2));
    if (this.ptr !== before) return true;
    for (const w of normalizeTranscript(done).split(' ')) {
      if (!w || w.length < 2) continue;
      let best = -1, bestScore = 0.72;
      // search a little backwards (repetition after «أعد») and forwards (skips, mis-hearings)
      const from = Math.max(0, this.ptr - 8), to = Math.min(this.words.length, this.ptr + 14);
      for (let k = from; k < to; k++) {
        const sc = sim(w, this.words[k].w) - Math.abs(k - this.ptr) * 0.004;
        if (sc > bestScore) { bestScore = sc; best = k; }
      }
      if (best >= 0) {
        this.ptr = best + 1;
        this.matched++;
      }
    }
    return this.ptr !== before;
  }

  /** The ayah the reciter is in (or about to start). */
  current(): Ayah | undefined {
    if (!this.words.length) return undefined;
    const k = Math.min(this.ptr, this.words.length - 1);
    return this.ayat[this.words[k].idx];
  }

  /** True when the reciter stopped inside an ayah (not at its end): in salat that pause may be a lapse. */
  midAyah(): boolean {
    if (!this.ptr || this.ptr >= this.words.length) return false;
    return this.words[this.ptr].idx === this.words[this.ptr - 1].idx;
  }

  /** Last ayah fully passed. */
  lastDone(): Ayah | undefined {
    if (!this.ptr) return undefined;
    const idx = this.words[this.ptr - 1].idx;
    const endOfAyah = this.ptr >= this.words.length || this.words[this.ptr].idx !== idx;
    return endOfAyah ? this.ayat[idx] : idx > 0 ? this.ayat[idx - 1] : undefined;
  }

  progress(): number {
    return this.words.length ? this.ptr / this.words.length : 0;
  }
}
