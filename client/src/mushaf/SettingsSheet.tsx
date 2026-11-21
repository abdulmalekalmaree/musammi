// The page's settings: what was only reachable by voice (set_option: the reciter, the teacher's volume, the ayat per
// playback, the writing) or not at all (the second ear, a key in localStorage), and the page's own (its tone, the
// larger page, how often «استمع» repeats). A voice setting goes the voice's own way: through the session's set_option
// path while one runs, and into the saved options it reads at its start otherwise (App.tsx changeOption).
import React from 'react';
import { RECITERS } from '../live/audio';
import type { Options } from '../live/session';
import { REPEATS, TONES, type Tone } from './prefs';
import { Sheet } from './Sheet';

type VoiceOption = 'reciter' | 'voice' | 'ayat_per_play';

interface Props {
  options: Options;
  onOption: (name: VoiceOption, value: string) => void;
  repeat: number;
  onRepeat: (n: number) => void;
  hidden: boolean;
  onHidden: (hidden: boolean) => void;
  ear: boolean;
  onEar: (on: boolean) => void;
  zoom: boolean;
  onZoom: (on: boolean) => void;
  tone: Tone;
  onTone: (t: Tone) => void;
  active: boolean;
  onClose: () => void;
}

const VOICES = [
  { key: 'low', name: 'منخفض' },
  { key: 'normal', name: 'عادي' },
  { key: 'loud', name: 'مرتفع' },
];

/** One choice among a few, as radio buttons drawn side by side (the keyboard's arrows move between them). */
function Choice<T extends string | number>({ name, legend, value, items, onPick }: { name: string; legend: string; value: T; items: { key: T; name: string }[]; onPick: (v: T) => void }) {
  return (
    <fieldset className="set-row">
      <legend>{legend}</legend>
      <div className="seg">
        {items.map((x) => (
          <label key={x.key} className={x.key === value ? 'on' : ''}>
            <input type="radio" name={name} checked={x.key === value} onChange={() => onPick(x.key)} />
            <span>{x.name}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Switch({ label, about, on, onToggle }: { label: string; about?: string; on: boolean; onToggle: (on: boolean) => void }) {
  return (
    <div className="set-row">
      <button type="button" role="switch" aria-checked={on} className="set-switch" onClick={() => onToggle(!on)}>
        <span>{label}</span>
        <span className="knob" aria-hidden="true" />
      </button>
      {about && <p className="set-about">{about}</p>}
    </div>
  );
}

export const SettingsSheet: React.FC<Props> = (p) => {
  const reciters = RECITERS.warsh;
  const reciter = reciters.find((r) => r.name === p.options.reciter)?.name ?? reciters[0].name;
  const per = Math.min(10, Math.max(1, Number(p.options.ayat_per_play) || 1));
  const voice = VOICES.some((v) => v.key === p.options.voice) ? p.options.voice! : 'normal';
  return (
    <Sheet title="الإعدادات" tall onClose={p.onClose} className="settings">
      <h3>الصفحة</h3>
      <Choice name="tone" legend="لون الصفحة" value={p.tone} items={TONES.map((t) => ({ key: t.key, name: t.name }))} onPick={p.onTone} />
      <Switch label="تكبير الصفحة" about="تكبر الصفحة وتُمرَّر بالإصبع، وأسطرها الخمسة عشر كما هي. أدِر الهاتف عرضاً لتملأ الأسطر الشاشة." on={p.zoom} onToggle={p.onZoom} />
      <Switch label="إخفاء الكتابة" about="يُكتب ما تقرؤه صواباً في موضعه. وبصوتك: «أخفِ الكتابة»." on={p.hidden} onToggle={p.onHidden} />

      <h3>الاستماع</h3>
      <fieldset className="set-row">
        <legend>القارئ</legend>
        <div className="set-list">
          {reciters.map((r, i) => (
            <label key={r.name} className={r.name === reciter ? 'on' : ''}>
              <input type="radio" name="reciter" checked={r.name === reciter} onChange={() => p.onOption('reciter', r.name)} />
              <span>{r.name}</span>
              <small>{i === 0 ? 'الافتراضي، تُعلَّم كلماته' : r.read || r.words ? '' : 'السور كاملة فقط'}</small>
            </label>
          ))}
        </div>
      </fieldset>
      <Choice name="repeat" legend="مرات «استمع» في قائمة الآية" value={p.repeat} items={REPEATS.map((n) => ({ key: n, name: `×${n}` }))} onPick={p.onRepeat} />
      <div className="set-row">
        <span className="set-label" id="set-per">عدد الآيات في كل تشغيل بصوتك</span>
        <div className="stepper" role="group" aria-labelledby="set-per">
          <button type="button" onClick={() => p.onOption('ayat_per_play', String(per - 1))} disabled={per <= 1} aria-label="أقل">
            −
          </button>
          <output aria-live="polite">{per}</output>
          <button type="button" onClick={() => p.onOption('ayat_per_play', String(per + 1))} disabled={per >= 10} aria-label="أكثر">
            +
          </button>
        </div>
      </div>

      <h3>الشيخ</h3>
      <Choice name="voice" legend="صوت الشيخ" value={voice} items={VOICES} onPick={(v) => p.onOption('voice', v)} />
      <Switch
        label="السمع الثاني قبل «أعِد»"
        about={`يسمع التطبيق كل مقطع مرة ثانية قبل أن يشغّل «أعِد»، فلا تُقال إذا قرأتَ صواباً. يرسل صوتك إلى Google مرة أخرى.${p.active ? ' يسري تغييره من الجلسة القادمة.' : ''}`}
        on={p.ear}
        onToggle={p.onEar}
      />
      <p className="set-about">ما غيّرتَه هنا محفوظ على هذا الجهاز. وتغيّره بصوتك أيضاً: «اجعل القارئ الحصري دائماً»، «اخفض صوتك».</p>
    </Sheet>
  );
};
