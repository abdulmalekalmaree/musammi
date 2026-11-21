// What the translation screens share: which ayah the sheet shows, the chosen translation, and the line under what
// he recites. A tiny store (no React), so the session's tool can open the sheet, and App mounts it in one place.

const LANG_KEY = 'hifz_tr_lang'; // the chosen translation's key (QuranEnc's); unset: none, the reciter picks one
const LINE_KEY = 'hifz_tr_line'; // '1': the translation of each ayah he finishes is written under it

export interface TrState {
  open: { ayahId: number; riwaya?: string; lang?: string } | null; // the sheet, on this ayah of the riwaya (else the app's); lang: this time only
  lang: string | null;
  line: boolean;
  recited: { id: number; riwaya?: string } | null; // the last ayah he finished (the line's)
}

const read = (k: string): string | null => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const write = (k: string, v: string | null) => {
  try {
    if (v === null) localStorage.removeItem(k);
    else localStorage.setItem(k, v);
  } catch {
    /* private mode: for this visit only */
  }
};

let state: TrState = { open: null, lang: read(LANG_KEY), line: read(LINE_KEY) === '1', recited: null };
const subs = new Set<() => void>();
const set = (patch: Partial<TrState>) => {
  state = { ...state, ...patch };
  subs.forEach((f) => f());
};

export const trState = (): TrState => state;
export function subscribeTr(f: () => void): () => void {
  subs.add(f);
  return () => void subs.delete(f);
}

/**
 * Opens the translation sheet on this ayah (its id in the riwaya's quran.json). lang: in that translation this time
 * (a voice request in another language), without changing the one he chose; the sheet keeps it for its next and
 * previous ayat.
 */
export function openTranslation(ayahId: number, opts: { lang?: string; riwaya?: string } = {}): void {
  const lang = opts.lang ?? (state.open && state.open.riwaya === opts.riwaya ? state.open.lang : undefined);
  set({ open: { ayahId, riwaya: opts.riwaya, ...(lang ? { lang } : {}) } });
}

export function closeTranslation(): void {
  if (state.open) set({ open: null });
}

/** The chosen translation (a key); null: none. Kept for the next visits. */
export function setTranslationLang(key: string | null): void {
  write(LANG_KEY, key);
  // a choice in the picker is the one shown from now on, over a voice request's
  set({ lang: key, open: state.open && { ayahId: state.open.ayahId, riwaya: state.open.riwaya } });
}

/** The line under what he recites, on or off (kept). */
export function setTranslationLine(on: boolean): void {
  write(LINE_KEY, on ? '1' : '0');
  set({ line: on });
}

let at: { id: number; riwaya?: string } | null = null;
/**
 * The next word to recite moved (the session's onPlace): when it went on to the next ayah, the one before is
 * finished. A jump elsewhere finishes nothing. `notHis`: the place moved with a recording (the reciter's words) or a
 * shown ayah, not his recitation: nothing is finished, and his next ayah does not count from it (review N5).
 */
export function followForTranslation(next: { id: number; k: number }, riwaya?: string, notHis = false): void {
  if (notHis) {
    at = null;
    return;
  }
  if (at && at.riwaya === riwaya && next.id === at.id + 1) set({ recited: { id: at.id, riwaya } });
  else if (at && (at.riwaya !== riwaya || next.id !== at.id)) set({ recited: null });
  at = { id: next.id, riwaya };
}

/** A new session, or a riwaya switch: nothing finished yet. */
export function resetRecited(): void {
  at = null;
  if (state.recited) set({ recited: null });
}
