// A session's saves to the owner's server (POST /api/sessions, worker/index.ts), so that its last one is not the one
// lost. A session is saved whole, again and again, under its start time; the save made at «إنهاء», when the session ends
// itself, or as the app is hidden has no save after it, and it was sent once: a request that failed, or a page killed
// before its (asynchronous) gzip was done, left the server with the save of up to a minute before. 2026-11-08 23:04: the
// saved session ends at 60 s (the minute's save), its audio at 105 s; nothing of the last 45 s, nor how it ended.
//
// - A save that fails is tried again (the last one of a session three times, 1.5 s, 5 s and 15 s later).
// - The last save is first kept on the phone, at once (localStorage is synchronous: it is done before the page can
//   die); the copy goes when the server has that save or a later one, and a copy still there at the next launch is
//   sent then (`resend`).
// - Two saves of one session less than 1.2 s apart: the second waits (Workers KV takes one write a second for a key,
//   and the minute's save can fall on the session's end), and gives way to a newer one.
// Pure but for what it is given (fetch, the store, the clock): test/session_saving.ts.

export const UNSENT_KEY = 'hifz_warsh_unsent';
export const RETRY_MS = [1500, 5000, 15000];
export const SPACING_MS = 1200;
const KEEPALIVE_MAX = 60_000; // a keepalive request body must stay under 64 KB
const UNSENT_MAX = 3; // sessions kept unsent at most (the newest)
const KEPT_EVENTS = 3000; // …of a session too long for the phone's store: its last events

export interface SenderDeps {
  fetch: (url: string, init: RequestInit) => Promise<{ ok: boolean; status: number }>;
  store: { get(k: string): string | null; set(k: string, v: string | null): void };
  gzip: (json: string) => Promise<{ body: Blob; type: string }>;
  wait?: (ms: number) => Promise<void>;
  now?: () => number;
}

interface Unsent {
  at: number;
  end: number;
  json: string;
}

export class SessionSender {
  private sentAt = new Map<number, number>(); // session (its start time) → when its last request left
  private newest = new Map<number, number>(); // session → its newest save: an older one still waiting gives way
  private n = 0;
  private wait: (ms: number) => Promise<void>;
  private now: () => number;

  constructor(private d: SenderDeps) {
    this.wait = d.wait ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.now = d.now ?? (() => Date.now());
  }

  /** The sessions kept unsent on this phone. */
  unsent(): Unsent[] {
    try {
      const list = JSON.parse(this.d.store.get(UNSENT_KEY) || '[]');
      return Array.isArray(list) ? list.filter((x) => x && typeof x.at === 'number' && typeof x.json === 'string') : [];
    } catch {
      return [];
    }
  }

  private setUnsent(list: Unsent[]) {
    this.d.store.set(UNSENT_KEY, list.length ? JSON.stringify(list) : null);
  }

  /** The save is kept on the phone until the server has it. A store that is full takes the session with its last
   *  events only; one that still refuses keeps nothing (the request itself goes on). */
  private keep(at: number, end: number, json: string) {
    const others = this.unsent().filter((x) => x.at !== at).slice(-(UNSENT_MAX - 1));
    const kept = () => this.unsent().some((x) => x.at === at && x.end === end);
    try {
      this.setUnsent([...others, { at, end, json }]);
    } catch {}
    if (kept()) return; // (read back: the app's store swallows a write the phone refuses)
    try {
      const o = JSON.parse(json);
      if (Array.isArray(o.events)) o.events = o.events.slice(-KEPT_EVENTS);
      this.setUnsent([{ at, end, json: JSON.stringify(o) }]);
    } catch {}
  }

  /** The server has this session up to `end`: a copy kept of it up to there is no longer needed. */
  private forget(at: number, end: number) {
    const list = this.unsent();
    const left = list.filter((x) => x.at !== at || x.end > end);
    if (left.length !== list.length) {
      try {
        this.setUnsent(left);
      } catch {}
    }
  }

  /**
   * Send a session's save: `json` the whole session so far, `at` its start, `end` the time of this save. `last`: no
   * save comes after it (the session's end, or the app being hidden). True when the server has it; false when it does
   * not (the caller sends the next save anyway) or when a newer save of the session took its place.
   */
  async send(at: number, end: number, json: string, key: string, opts: { last?: boolean; onRefused?: () => void } = {}): Promise<boolean> {
    const mine = ++this.n;
    this.newest.set(at, mine);
    if (opts.last) this.keep(at, end, json); // before anything asynchronous
    const stale = () => this.newest.get(at) !== mine;
    const since = this.now() - (this.sentAt.get(at) ?? -Infinity);
    if (since < SPACING_MS) {
      await this.wait(SPACING_MS - since);
      if (stale()) return false;
    }
    for (let i = 0; ; i++) {
      this.sentAt.set(at, this.now());
      let status = 0;
      try {
        const { body, type } = await this.d.gzip(json);
        const r = await this.d.fetch('/api/sessions', { method: 'POST', headers: { 'X-Access-Key': key, 'Content-Type': type }, body, keepalive: body.size < KEEPALIVE_MAX });
        if (r.ok) {
          this.forget(at, end);
          return true;
        }
        status = r.status;
      } catch {}
      if (status === 401) {
        // the key kept on this device is not (or no longer) the server's: no later try will do better
        this.forget(at, end);
        opts.onRefused?.();
        return false;
      }
      // a request the server will never take, a save that has one after it, or the tries are spent
      if (status === 400 || status === 413 || !opts.last || i >= RETRY_MS.length || stale()) return false;
      await this.wait(RETRY_MS[i]);
      if (stale()) return false;
    }
  }

  /** At launch: what the last run could not send (the page was killed, or the network was gone until it closed). */
  async resend(key: string): Promise<number> {
    let sent = 0;
    for (const x of this.unsent()) {
      try {
        const r = await this.d.fetch('/api/sessions', { method: 'POST', headers: { 'X-Access-Key': key, 'Content-Type': 'application/json' }, body: x.json });
        // (401: this key is not the server's; 400/413: it will never be taken. Kept no longer either way.)
        if (r.ok || r.status === 401 || r.status === 400 || r.status === 413) this.forget(x.at, x.end);
        if (r.ok) sent++;
      } catch {}
    }
    return sent;
  }
}
