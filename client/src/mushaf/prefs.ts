// What the reader keeps on the page between visits, on this phone only (localStorage): his bookmarks («علامة» in the
// ayah menu), the page's tone, the larger page, and how many times «استمع» repeats. The parsing is pure (tested);
// only `store` touches the browser.

export interface Bookmark {
  id: number; // ayah id
  at: number; // when it was set (ms)
}

export const BOOKMARKS_KEY = 'hifz_warsh_bookmarks';
export const TONE_KEY = 'hifz_warsh_page_tone';
export const ZOOM_KEY = 'hifz_warsh_page_zoom';
export const REPEAT_KEY = 'hifz_warsh_repeat';
export const MAX_BOOKMARKS = 200;

/** The stored list as it is safe to use: ayah ids of the mushaf, one mark each, newest first. */
export function parseBookmarks(raw: string | null): Bookmark[] {
  let list: unknown;
  try {
    list = JSON.parse(raw || '[]');
  } catch {
    return [];
  }
  if (!Array.isArray(list)) return [];
  const seen = new Set<number>();
  const out: Bookmark[] = [];
  for (const b of list as Partial<Bookmark>[]) {
    const id = Number(b?.id);
    if (!Number.isInteger(id) || id < 1 || id > 6236 || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, at: Number(b?.at) || 0 });
  }
  return out.sort((a, b) => b.at - a.at).slice(0, MAX_BOOKMARKS);
}

/** The mark set on an ayah, or taken off it if it was there. */
export function toggleBookmark(list: Bookmark[], id: number, now: number): Bookmark[] {
  if (list.some((b) => b.id === id)) return list.filter((b) => b.id !== id);
  return [{ id, at: now }, ...list].slice(0, MAX_BOOKMARKS);
}

// The page's tones: the app's night (the default), a paper page for daylight, and black for a dark room.
export const TONES = [
  { key: 'night', name: 'ليلي' },
  { key: 'paper', name: 'ورقي' },
  { key: 'black', name: 'أسود' },
] as const;
export type Tone = (typeof TONES)[number]['key'];
export const toneOf = (raw: string | null): Tone => (TONES.some((t) => t.key === raw) ? (raw as Tone) : 'night');

// «استمع» plays the ayah this many times («خمس مرات» by voice).
export const REPEATS = [1, 2, 3, 5, 10] as const;
export const repeatOf = (raw: string | null): number => ((REPEATS as readonly number[]).includes(Number(raw)) ? Number(raw) : 1);
export const nextRepeat = (n: number): number => REPEATS[((REPEATS as readonly number[]).indexOf(n) + 1) % REPEATS.length];

/** The larger page (settings «تكبير الصفحة»): the font for a box where the fitted page's font is `fit` and a full line
 *  would fill the width at `byWidth`. Where the page is held by its height (a wide window, a phone turned sideways)
 *  it grows to the width and scrolls down only; where it already fills the width (a phone held upright) it grows by
 *  a third and is moved sideways too: a line of the mushaf cannot be made wider than the screen that shows it. */
export const ZOOM = 1.35;
export const zoomedFont = (fit: number, byWidth: number): number => (byWidth >= fit * 1.15 ? byWidth : fit * ZOOM);

export const store = {
  get(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string | null) {
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    } catch {
      /* private mode */
    }
  },
};
