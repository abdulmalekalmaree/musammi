// The installed app starts listening when it is opened («Hey Google, open حفظ ورش»): no tap. Only on a page he can
// see. Opened and put away at once, before a word of his was heard, the session ends (AUTO_HIDDEN_MS) and starts
// again, like a new launch, when the page is shown. On 12-01 → 12-03 the app opened by itself on a whole minute
// (03:25:00, 19:09:00, 10:00:59 UTC), was hidden 3-8 s later, and held the mic and a Live connection in silence until
// Chrome froze it (archive/campaign-2026-12-05/M2-empty-sessions.md; the same shape on 11-26 and 11-27).
// A session he started with a tap is never ended here.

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

  /** The app was opened as the installed app (or with ?start). */
  launched() {
    if (this.act.hidden()) this.state = 'again';
    else this.act.start();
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
