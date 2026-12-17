// The recorded mushaf on the page with no session running («استمع» / «من هنا» in the ayah menu, before the orb is
// pressed): listening needs neither Gemini nor a key. The place in the recording comes from the same function the
// session's play_recitation uses (live/audio.ts recitationSpan: from the reciter's stop to his stop), and the page is
// told what the session tells it: the label, the word the reciter is at (al-Kouchi and the others with word timings),
// the page to follow. In a session the session itself plays (RecitationSession.playAyat): the mic and the teacher
// have to know.
import { RECITERS, recitationSpan, surahWords, type AyahWords } from '../live/audio';
import type { Ayah, HafsDiffs, SurahInfo } from '../live/reference';
import type { RiwayaKey } from '../live/riwayat';
import type { WordAt } from '../live/session';

const REPEAT_GAP_MS = 1500; // between two playings of «×3», as the session's
const END_WATCH_S = 0.6; // from this long before the end a timer stops the element at it (timeupdate comes every 250 ms)

export interface PlayerEvents {
  onLabel: (label: string | null) => void; // what plays («العيون الكوشي · سورة الملك 3 (2/3)»), null when it stops
  onShow: (ayahId: number) => void; // turn to this ayah's page and show it
  onWord: (at: WordAt | null) => void; // the word the reciter is at
}

export interface PlayerMushaf {
  key: RiwayaKey;
  quran: Ayah[];
  surahs: SurahInfo[];
  diffs: HafsDiffs;
}

export class PagePlayer {
  private el: HTMLAudioElement | null = null;
  private run = 0; // each play() and stop() ends what the one before it started
  constructor(private ev: PlayerEvents) {}

  get playing() {
    return !!this.el;
  }

  /** Ayat from..to of a surah, `times` times, in the reciter asked for (the riwaya's default without one). '' when it
   *  plays, else why it does not (the recording lacks the ayah, no network). */
  async play(m: PlayerMushaf, s: number, from: number, to: number, times = 1, reciter?: string): Promise<string> {
    this.stop();
    const run = ++this.run;
    let r: Awaited<ReturnType<typeof recitationSpan>>;
    try {
      r = await recitationSpan(m, { surah: s, from_ayah: from, to_ayah: Math.max(from, to), reciter }, s);
    } catch {
      return 'تعذّر تحميل التسجيل. تحقّق من الاتصال.';
    }
    if (run !== this.run) return '';
    if ('error' in r) return r.error;
    const { span, label, ayat } = r;
    const el = new Audio();
    el.preload = 'auto';
    el.src = span.url + (span.end < Infinity ? `#t=${span.start},${span.end}` : span.start ? `#t=${span.start}` : '');
    this.el = el;
    let left = Math.max(1, Math.min(20, Math.round(times) || 1)) - 1;
    const total = left + 1;
    let gap = false;
    let endTimer: ReturnType<typeof setTimeout> | undefined;
    const mine = () => this.el === el && run === this.run;
    const say = (n: number) => this.ev.onLabel(label + (total > 1 ? ` (${n}/${total})` : ''));
    const done = (ended: boolean) => {
      if (!mine() || gap) return;
      clearTimeout(endTimer);
      endTimer = undefined;
      if (ended && left > 0) {
        left--;
        gap = true;
        el.pause();
        setTimeout(() => {
          gap = false;
          if (!mine()) return;
          say(total - left);
          el.currentTime = span.start;
          el.play().catch(() => done(false));
        }, REPEAT_GAP_MS);
        return;
      }
      this.stop();
    };
    const nearEnd = () => {
      if (!mine() || gap || span.end === Infinity || endTimer !== undefined) return;
      const rest = span.end - el.currentTime;
      if (rest <= 0) return done(true);
      if (rest <= END_WATCH_S) endTimer = setTimeout(() => ((endTimer = undefined), done(true)), rest * 1000);
    };
    el.addEventListener('timeupdate', nearEnd);
    el.addEventListener('ended', () => done(true));
    // the media fragment's own end pauses the element; any other pause is not ours to continue
    // (a whole file's natural end pauses it too, before `ended`, with span.end = Infinity: review S4)
    el.addEventListener('pause', () => !gap && done(el.ended || el.currentTime >= span.end - 0.25));
    el.addEventListener('error', () => done(false));
    say(1);
    if (ayat[0]) {
      this.ev.onShow(ayat[0].id);
      void this.follow(el, m, ayat, span.reciter, mine);
    }
    try {
      await el.play();
    } catch {
      if (mine()) this.stop();
      return 'تعذّر تشغيل التسجيل. تحقّق من الاتصال ثم أعد المحاولة.';
    }
    return '';
  }

  /** The word the recording is at, from its word timings, while it plays (as the session's followRecording). */
  private async follow(el: HTMLAudioElement, m: PlayerMushaf, ayat: Ayah[], reciter: string, mine: () => boolean) {
    const r = RECITERS[m.key].find((x) => x.name === reciter);
    const list: AyahWords[] | null = r ? await surahWords(m.key, r, ayat[0].s) : null;
    if (!list || !mine()) return;
    const ids = new Map(m.quran.filter((x) => x.s === ayat[0].s).map((x) => [x.a, x.id]));
    let last = '';
    const tick = () => {
      if (!mine()) return;
      const t = el.currentTime * 1000;
      const x = list.find((y) => y.w[0] != null && y.w[0]! <= t && t < y.e);
      let k = -1;
      if (x) x.w.forEach((w, i) => w != null && w <= t && (k = i));
      const id = x && ids.get(x.a);
      const key = id && k >= 0 ? `${id}:${k}` : '';
      if (key !== last) {
        last = key;
        if (id && k >= 0) this.ev.onWord({ id, k });
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  stop() {
    const el = this.el;
    this.run++;
    if (!el) return;
    this.el = null;
    el.pause();
    el.removeAttribute('src');
    this.ev.onWord(null);
    this.ev.onLabel(null);
  }
}
