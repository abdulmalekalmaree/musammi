// The installed app starts listening when it is opened («Hey Google, open حفظ ورش»): no tap. Only on a page he can
// see. Opened and put away at once, before a word of his was heard, the session ends (AUTO_HIDDEN_MS) and starts
// again, like a new launch, when the page is shown. On 12-01 → 12-03 the app opened by itself on a whole minute
// (03:25:00, 19:09:00, 10:00:59 UTC), was hidden 3-8 s later, and held the mic and a Live connection in silence until
// Chrome froze it (archive/campaign-2026-12-05/M2-empty-sessions.md; the same shape on 11-26 and 11-27).
// A session he started with a tap is never ended here.
// After an update (owner's lean 2026-12-16, e-autostart: «لمسة واحدة بعد كل تحديث»; 12-07 01:32 an empty session started
// by itself after one): the first open of each new build, by update.ts's reload or a cold launch onto it (he cannot
// tell them apart), starts nothing and waits for one tap; once a session has started on that build, by tap or by
// voice, the app starts by itself again as before (newBuild / startedBuild below).

export const AUTO_HIDDEN_MS = 10_000;

/** none: no session started by itself (or one he started); running: the app started it; again: it starts when the
 *  page is shown (opened hidden, or ended for being put away before a word). */
export type AutoState = 'none' | 'running' | 'again';

export interface AutoActs {
  start: () => void; // start(true): it calls started(true)
  stop: (event: string) => void; // ends the running session, the event logged first
  session: () => { heardVoice(): boolean } | null;
  hidden: () => boolean;
}

export class AutoStart {
  state: AutoState = 'none';
  private timer: ReturnType<typeof setTimeout> | undefined;
  constructor(private act: AutoActs) {}

  /** The app was opened as the installed app (or with ?start). fresh: on a build no session has started on yet
   *  (newBuild): nothing starts, now or when shown, until his tap; 'update' then, for the line that says so. */
  launched(fresh = false): 'update' | 'again' | 'started' {
    if (fresh) {
      this.state = 'none';
      return 'update';
    }
    if (this.act.hidden()) {
      this.state = 'again';
      return 'again';
    }
    this.act.start();
    return 'started';
  }

  /** A session starts: by itself (auto) or by his tap. */
  started(auto: boolean) {
    clearTimeout(this.timer);
    this.state = auto ? 'running' : 'none';
  }

  /** He touched the screen or a key: the session is his, as if he had started it (never ended here). */
  touched() {
    if (this.state !== 'running') return;
    clearTimeout(this.timer);
    this.state = 'none';
  }

  /** The page was hidden or shown. */
  visibility() {
    clearTimeout(this.timer);
    if (!this.act.hidden()) {
      if (this.state === 'again' && !this.act.session()) this.act.start();
      return;
    }
    if (this.state !== 'running') return;
    this.timer = setTimeout(() => {
      const s = this.act.session();
      if (!this.act.hidden() || this.state !== 'running' || !s || s.heardVoice()) return;
      this.act.stop('auto-start: hidden before a word of his, ended');
      this.state = 'again';
    }, AUTO_HIDDEN_MS);
  }

  dispose() {
    clearTimeout(this.timer);
  }
}

// The build a session last started on, on this phone (localStorage: both installed apps and every tab share it).
export const STARTED_BUILD_KEY = 'hifz_warsh_started_build';
function phoneStore(): PageStore | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

/** This page runs a build no session has started on yet: the first open after an update. '' (dev) or no storage
 *  (a browser that refuses it): never new, or such a browser would never start by itself. */
export function newBuild(build: string, store: PageStore | null = phoneStore()): boolean {
  if (!build || !store) return false;
  try {
    return store.getItem(STARTED_BUILD_KEY) !== build;
  } catch {
    return false;
  }
}

/** A session starts on this build (by his tap, or by itself on a build already started on): the next open starts by
 *  itself. */
export function startedBuild(build: string, store: PageStore | null = phoneStore()) {
  if (!build) return;
  try {
    store?.setItem(STARTED_BUILD_KEY, build);
  } catch {}
}

// The mark update.ts leaves for the page it reloads (sessionStorage: this tab only, kept across its reload). It only
// names the load in the session's env line (`load=reload+update`); whether the page waits for a tap is newBuild's.
export const UPDATE_RELOAD_KEY = 'hifz_warsh_update_reload';
export const UPDATE_RELOAD_MS = 60_000; // an older mark is not this page's reload
type PageStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
function tabStore(): PageStore | null {
  try {
    return sessionStorage;
  } catch {
    return null;
  }
}

/** update.ts reloads this page onto a newer build: say so to the page it loads. */
export function markUpdateReload(store: PageStore | null = tabStore(), now = Date.now()) {
  try {
    store?.setItem(UPDATE_RELOAD_KEY, String(now));
  } catch {}
}

/** Whether this page was loaded by update.ts's reload (read once, at the page's start: the mark is removed). */
export function takeUpdateReload(store: PageStore | null = tabStore(), now = Date.now()): boolean {
  try {
    const raw = store?.getItem(UPDATE_RELOAD_KEY);
    if (!raw) return false;
    store!.removeItem(UPDATE_RELOAD_KEY);
    const age = now - Number(raw);
    return age >= 0 && age < UPDATE_RELOAD_MS;
  } catch {
    return false;
  }
}

/** How this page was loaded, for the session's env line: navigate | reload | back_forward | prerender, `+discarded`
 *  (the browser reloaded a page it had discarded), `+update` (update.ts's reload). */
export function pageLoad(update: boolean): string {
  let type = '?';
  let discarded = false;
  try {
    type = (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.type ?? '?';
    discarded = !!(document as Document & { wasDiscarded?: boolean }).wasDiscarded;
  } catch {}
  return [type, discarded && 'discarded', update && 'update'].filter(Boolean).join('+');
}
