// «ماذا أستطيع أن أقول؟»: the app's features by group, each with examples to tap (commandList.ts, pinned to the
// teacher's prompt). With a session running a tap sends the example to the teacher as typed words, and it answers as
// it answers the voice; with none, the tap shows how to say it. On both screens.
import React, { useState } from 'react';
import { Mic, Send } from 'lucide-react';
import type { Mode } from '../live/prompt';
import { commandsFor, type Command } from './commandList';
import { Sheet } from './Sheet';

interface Props {
  mode: Mode;
  /** a session is running and hears typed words (not in salat) */
  active: boolean;
  /** sends the example to the teacher; false when it could not be sent now */
  onSay: (text: string) => boolean;
  onClose: () => void;
}

export const Commands: React.FC<Props> = ({ mode, active, onSay, onClose }) => {
  const [shown, setShown] = useState<string | null>(null); // the example whose «how to say it» is open
  const tap = (c: Command) => {
    if (active && !c.voice && onSay(c.say)) return onClose();
    setShown((s) => (s === c.say ? null : c.say));
  };
  return (
    <Sheet title="ماذا أستطيع أن أقول؟" tall onClose={onClose} className="cmds">
      <p className="cmds-lead">
        {active ? 'اضغط مثالاً ليُرسَل إلى شيخك مكتوباً، أو قله بصوتك. وهي أمثلة: كلّمه كما تكلّم إنساناً.' : 'هذه أمثلة لما تقوله لشيخك بعد أن تضغط الدائرة. كلّمه كما تكلّم إنساناً: يفهم قصدك بغير هذه الألفاظ.'}
      </p>
      {commandsFor(mode).map((g) => (
        <section key={g.id} className="cmds-group" aria-labelledby={`cmds-${g.id}`}>
          <h3 id={`cmds-${g.id}`}>{g.title}</h3>
          <p className="cmds-about">{g.about}</p>
          <ul>
            {g.items.map((c) => {
              const typed = active && !c.voice;
              return (
                <li key={c.say}>
                  <button type="button" className="cmd" onClick={() => tap(c)} aria-expanded={typed ? undefined : shown === c.say} aria-label={typed ? `أرسل إلى شيخك: ${c.say}` : `${c.say}: ${c.hint}`}>
                    <span className="cmd-say">«{c.say}»</span>
                    <span className="cmd-hint">{c.hint}</span>
                    {typed ? <Send size={16} aria-hidden="true" className="cmd-icon flip" /> : <Mic size={16} aria-hidden="true" className="cmd-icon" />}
                  </button>
                  {shown === c.say && (
                    <p className="cmd-how" role="status">
                      {c.voice ? 'تُقال بصوتك في صلاتك، لا تُكتب: ' : active ? 'تعذّر إرسالها الآن؛ قلها بصوتك: ' : 'اضغط الدائرة ثم قل: '}
                      <strong>«{c.say}»</strong>
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </Sheet>
  );
};
