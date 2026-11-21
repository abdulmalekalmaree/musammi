// The Hafs ayat a riwaya's ayah covers. Translations (QuranEnc) number by Hafs (Kufi count, 6236); the other riwayat
// count otherwise (Warsh: 6214, Madani II). Each riwaya's to_hafs.json gives the Hafs global id of the Hafs ayah its
// ayah starts in; an ayah covers that one up to the next ayah's id − 1, or that one alone when the next ayah starts in
// it too (two or more of its ayat share one Hafs ayah: shown once).
// Warsh against Hafs: 6023 ayat one to one, 75 that span several Hafs ayat (and share none), 116 that share a Hafs
// ayah with a neighbour (11:82 both spans two and shares one); Hafs 1:1, the basmala, is no ayah of Warsh
// (test/translations.ts, every riwaya of client/public/riwayat/).
//
// Agent A (translation audio) imports hafsAyat with exactly this signature: keep it.
// Data first: `await loadHafsMap(riwaya)` (or registerRiwaya with data in hand); hafsAyat throws until then.

/** Ayat per surah in Hafs's count (client/public/riwayat/hafs/surahs.json). */
export const HAFS_COUNTS = [
  7, 286, 200, 176, 120, 165, 206, 75, 129, 109, 123, 111, 43, 52, 99, 128, 111, 110, 98, 135, 112, 78, 118, 64, 77, 227, 93, 88, 69, 60, 34, 30, 73, 54, 45, 83, 182, 88,
  75, 85, 54, 53, 89, 59, 37, 35, 38, 29, 18, 45, 60, 49, 62, 55, 78, 96, 29, 22, 24, 13, 14, 11, 11, 18, 12, 12, 30, 52, 52, 44, 28, 28, 20, 56, 40, 31, 50, 40, 46, 42,
  29, 19, 36, 25, 22, 17, 19, 26, 30, 20, 15, 21, 11, 8, 8, 19, 5, 8, 8, 11, 11, 8, 3, 9, 5, 4, 7, 3, 6, 3, 5, 4, 5, 6,
];
export const HAFS_TOTAL = 6236;
const HAFS_START: number[] = []; // global id of each surah's first ayah
HAFS_COUNTS.reduce((id, n, i) => ((HAFS_START[i] = id), id + n), 1);

export interface Ref {
  s: number;
  a: number;
}

/** Hafs global id (1–6236) → surah and ayah. */
export function hafsRef(id: number): Ref {
  let lo = 0;
  let hi = 113;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (HAFS_START[mid] <= id) lo = mid;
    else hi = mid - 1;
  }
  return { s: lo + 1, a: id - HAFS_START[lo] + 1 };
}

/** Hafs surah and ayah → global id (0 when there is no such ayah). */
export function hafsId(s: number, a: number): number {
  return s >= 1 && s <= 114 && a >= 1 && a <= HAFS_COUNTS[s - 1] ? HAFS_START[s - 1] + a - 1 : 0;
}

interface RiwayaMap {
  first: number[]; // first[id] = the Hafs id its ayah starts in (index 0 unused)
  refs: Ref[]; // refs[id] = its surah and ayah in the riwaya's count
  byHafs: Map<number, number[]>; // Hafs id → the riwaya's ayat that cover it
  farsh: Set<string>; // "s:a" of the riwaya's ayat holding words read otherwise than Hafs (diff.json)
}

const maps = new Map<string, RiwayaMap>();
const pending = new Map<string, Promise<void>>();

/**
 * Registers a riwaya from its to_hafs.json ("surah:ayah" → Hafs id) and, for the farsh label, its diff.json (by
 * "surah:ayah"). The riwaya's ayah ids are its ayat in mushaf order, 1-based, as its quran.json numbers them.
 */
export function registerRiwaya(riwaya: string, toHafs: Record<string, number>, diffs?: Record<string, unknown>): void {
  const keys = Object.keys(toHafs)
    .map((k) => {
      const [s, a] = k.split(':').map(Number);
      return { s, a, h: toHafs[k] };
    })
    .sort((x, y) => x.s - y.s || x.a - y.a);
  if (!keys.length) throw new Error(`no to_hafs data for ${riwaya}`);
  const first = [0];
  const refs: Ref[] = [{ s: 0, a: 0 }];
  for (const k of keys) {
    first.push(k.h);
    refs.push({ s: k.s, a: k.a });
  }
  const byHafs = new Map<number, number[]>();
  for (let id = 1; id < first.length; id++) {
    const [from, to] = span(first, id);
    for (let h = from; h <= to; h++) {
      const list = byHafs.get(h);
      if (list) list.push(id);
      else byHafs.set(h, [id]);
    }
  }
  maps.set(riwaya, { first, refs, byHafs, farsh: new Set(Object.keys(diffs ?? {})) });
}

function span(first: number[], id: number): [number, number] {
  const from = first[id];
  const next = id + 1 < first.length ? first[id + 1] : HAFS_TOTAL + 1;
  return [from, Math.max(from, next - 1)];
}

/** Fetches the riwaya's to_hafs.json and diff.json and registers them (once). */
export function loadHafsMap(riwaya: string, base = ''): Promise<void> {
  if (maps.has(riwaya)) return Promise.resolve();
  let p = pending.get(riwaya);
  if (!p) {
    const get = (f: string) => fetch(`${base}/riwayat/${riwaya}/${f}`).then((r) => (r.ok ? r.json() : {}), () => ({}));
    p = Promise.all([get('to_hafs.json'), get('diff.json')]).then(([toHafs, diffs]) => registerRiwaya(riwaya, toHafs, diffs));
    p.catch(() => pending.delete(riwaya));
    pending.set(riwaya, p);
  }
  return p;
}

export const hafsMapLoaded = (riwaya: string): boolean => maps.has(riwaya);

function mapOf(riwaya: string): RiwayaMap {
  const m = maps.get(riwaya);
  if (!m) throw new Error(`hafs map of ${riwaya} not loaded (await loadHafsMap)`);
  return m;
}

/** The Hafs global ids [from, to] the riwaya's ayah covers (none: an id outside the riwaya). */
export function hafsSpan(riwaya: string, ayahId: number): [number, number] | null {
  const m = mapOf(riwaya);
  return ayahId >= 1 && ayahId < m.first.length ? span(m.first, ayahId) : null;
}

/** The Hafs ayat a Warsh (or other riwaya's) ayah covers: its id in to_hafs.json up to the next ayah's id − 1. */
export function hafsAyat(riwaya: string, ayahId: number): { s: number; a: number }[] {
  const r = hafsSpan(riwaya, ayahId);
  if (!r) return [];
  const out: Ref[] = [];
  for (let h = r[0]; h <= r[1]; h++) out.push(hafsRef(h));
  return out;
}

/** The riwaya's ayat that cover this Hafs ayah (several when they share it). */
export function riwayaAyatOf(riwaya: string, hafs: number): number[] {
  return mapOf(riwaya).byHafs.get(hafs) ?? [];
}

/** The riwaya's ayah id of surah:ayah in its own count (0: none). */
export function ayahIdOf(riwaya: string, s: number, a: number): number {
  const m = mapOf(riwaya);
  let lo = 1;
  let hi = m.refs.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const r = m.refs[mid];
    if (r.s === s && r.a === a) return mid;
    if (r.s < s || (r.s === s && r.a < a)) lo = mid + 1;
    else hi = mid - 1;
  }
  return 0;
}

/** Surah and ayah (the riwaya's count) of one of its ayah ids. */
export function refOf(riwaya: string, ayahId: number): Ref | null {
  const m = mapOf(riwaya);
  return ayahId >= 1 && ayahId < m.refs.length ? m.refs[ayahId] : null;
}

/** How many ayat the riwaya has. */
export const ayahCount = (riwaya: string): number => mapOf(riwaya).refs.length - 1;

/** The ayah holds farsh words: its translation, made on Hafs's reading, may not say what this riwaya reads. */
export function isFarsh(riwaya: string, ayahId: number): boolean {
  const r = refOf(riwaya, ayahId);
  return !!r && mapOf(riwaya).farsh.has(`${r.s}:${r.a}`);
}

export interface HafsGroup {
  hafs: number; // Hafs global id
  ref: Ref; // its surah and ayah in Hafs's count
  ayat: number[]; // the riwaya's ayat among those asked that cover it
}

/**
 * The reverse grouping: the Hafs ayat to show for these ayat of the riwaya, each once and in order, with the ayat
 * of the riwaya each one stands for (two Warsh ayat sharing a Hafs ayah give one group with both).
 */
export function hafsGroups(riwaya: string, ayahIds: number[]): HafsGroup[] {
  const groups = new Map<number, HafsGroup>();
  for (const id of ayahIds) {
    const r = hafsSpan(riwaya, id);
    if (!r) continue;
    for (let h = r[0]; h <= r[1]; h++) {
      const g = groups.get(h);
      if (g) {
        if (!g.ayat.includes(id)) g.ayat.push(id);
      } else groups.set(h, { hafs: h, ref: hafsRef(h), ayat: [id] });
    }
  }
  return [...groups.values()].sort((x, y) => x.hafs - y.hafs);
}
