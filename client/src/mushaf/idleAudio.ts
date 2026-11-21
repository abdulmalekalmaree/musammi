// What the page plays with no session running (no Gemini, no key): an ayah's recitation («استمع» / «من هنا»,
// player.ts) and its recorded translation («ترجمة مسموعة», translationAudio.ts playClipsAlone). One owner for both, so
// that the screen says what plays and the same control stops either (the orb, as for «استمع»), starting one stops the
// other, and whatever stops the one stops the other too: a session's start (the session has the sound then, and the
// mic must not send a recording to the teacher), the switch to the conversation, the page's unmount (review M2,
// 2026-11-21: the translation played unseen, could not be stopped, and ran on into a session and over al-Kushi).
import { PagePlayer, type PlayerEvents, type PlayerMushaf } from './player';
import { loadTranslationAudio, menuLanguage, playTranslationAudio, sourceFor, type Clip, type StopHandle, type TrManifest } from '../live/translationAudio';
import type { Ayah } from '../live/reference';
import type { RiwayaKey } from '../live/riwayat';

export interface IdleEvents extends PlayerEvents {
  /** a playlist that started and then failed (every clip: offline, the host down): why, for the screen */
  onError?: (why: string) => void;
}

export interface TranslationAsk {
  riwaya: RiwayaKey;
  ayahId: number;
  toAyahId?: number;
  lang: string;
  withArabic?: boolean;
  reciter?: string;
  /** the mushaf's data the app already holds (else translationAudio fetches quran.json, 2.6 MB) */
  mushaf?: { key: RiwayaKey; quran: Ayah[]; toHafs?: Record<string, number>; diffs?: Record<string, unknown> };
  base?: string;
  make?: () => HTMLAudioElement;
}

/**
 * The ayah menu's «ترجمة مسموعة», with a session or without: the language (menuLanguage), the mushaf the app holds,
 * the session's own playback when one runs (playClips: the echo guard, «حسبك»), else the page's. Resolves to '' when
 * it plays, else why not, for the screen: never a silent fallback (review S6). openSheet: no language chosen and the
 * phone's has no recording, so the written sheet opens on its picker.
 */
export async function menuTranslationAudio(o: {
  ayahId: number;
  riwaya: RiwayaKey;
  chosenKey: string | null;
  device: readonly string[];
  mushaf: NonNullable<TranslationAsk['mushaf']>;
  idle: IdleAudio;
  session?: { playClips: (clips: Clip[]) => boolean } | null;
  openSheet: (ayahId: number) => void;
  base?: string;
}): Promise<string> {
  let man: TrManifest;
  try {
    man = await loadTranslationAudio(o.base);
  } catch {
    return 'تعذّر تحميل قائمة الترجمات المسموعة. تحقّق من الاتصال.';
  }
  const lang = menuLanguage(man, o.chosenKey, o.device);
  if (!lang) {
    o.openSheet(o.ayahId);
    return 'اختر لغة الترجمة أولاً، ثم اضغط «ترجمة مسموعة» من جديد.';
  }
  // (a toast is a line or two: the 22 recorded languages are in «ماذا أقول؟» and «عن التطبيق», not here)
  if (!sourceFor(man, lang)) return 'لا تسجيل بشري للترجمة باللغة التي اخترتَها؛ تجدها مكتوبةً في «الترجمة».';
  const ask = { riwaya: o.riwaya, ayahId: o.ayahId, lang, mushaf: o.mushaf, base: o.base };
  const s = o.session;
  if (!s) return o.idle.translation(ask);
  let played = true;
  try {
    const r = await playTranslationAudio({ ...ask, withArabic: false, play: (clips) => void (played = s.playClips(clips)) });
    if ('error' in r) return r.error;
  } catch {
    return 'تعذّر تشغيل الترجمة المسموعة. تحقّق من الاتصال.';
  }
  return played ? '' : 'لا تُشغَّل الترجمة الآن.';
}

export class IdleAudio {
  private page: PagePlayer | null = null;
  private tr: StopHandle | null = null;
  private run = 0; // each start and stop ends what the one before it started (a tap while the playlist is still built)
  constructor(private ev: IdleEvents, private makePlayer = (ev: PlayerEvents) => new PagePlayer(ev)) {}

  get playing(): boolean {
    return !!this.tr || !!this.page?.playing;
  }

  /** «استمع» / «من هنا»: '' when it plays, else why not. */
  listen(m: PlayerMushaf, s: number, from: number, to: number, times = 1, reciter?: string): Promise<string> {
    this.stopTranslation();
    ++this.run;
    this.page ??= this.makePlayer(this.ev);
    return this.page.play(m, s, from, to, times, reciter);
  }

  /** «ترجمة مسموعة»: '' when it plays, else why not (shown to him). */
  async translation(o: TranslationAsk): Promise<string> {
    this.stop();
    const run = ++this.run;
    const mine = () => run === this.run;
    let r: Awaited<ReturnType<typeof playTranslationAudio>>;
    try {
      r = await playTranslationAudio({
        ...o,
        onClip: (c) => {
          if (!mine()) return;
          if (!c) this.tr = null; // ended (or stopped): the orb is «ابدأ» again
          this.ev.onLabel(c?.label ?? null);
          if (c) this.ev.onShow(c.ayah.id);
        },
      });
    } catch {
      return mine() ? 'تعذّر تحميل الترجمة المسموعة. تحقّق من الاتصال.' : '';
    }
    if ('error' in r) return mine() ? r.error : '';
    if (!mine()) {
      r.stop(); // stopped while it was being prepared
      return '';
    }
    this.tr = r;
    void r.done.then((why) => {
      if (mine() && this.tr === r) this.tr = null;
      if (why === 'error' && mine()) this.ev.onError?.('تعذّر تشغيل تسجيل الترجمة: الشبكة أو موقع التسجيل.');
    });
    return '';
  }

  private stopTranslation() {
    const t = this.tr;
    this.tr = null;
    t?.stop();
  }

  /** Whatever plays stops (the orb, a session's start, the switch to the conversation, the page's unmount). */
  stop() {
    ++this.run;
    const t = this.tr;
    this.tr = null;
    t?.stop();
    if (t) this.ev.onLabel(null); // (its own onClip(null) is ignored once the run moved on)
    this.page?.stop();
  }
}
