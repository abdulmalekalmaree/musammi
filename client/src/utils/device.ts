// What a device is, and which sessions are worth keeping, for whoever reads the saved sessions later. On 2026-11-10 a
// session on an old phone left no trace on the server and nothing told why: no session was saved without a line, a
// failed start was only ever on that screen, and Chrome's user agent no longer names the phone («Android 10; K» for
// every one). Pure but for the browser's own globals (archive/campaign-2026-11-10/R1-reconnect.md; test/session_saving.ts).

/** What every start logs before anything happens: a session holding only these (two taps in a row) is not kept. */
const START_EVENT = /^\d+s (build|env|device|audio-start|audio-unsupported|no-wakelock|wakelock-refused|resumed)\b/;

/** Whether a session is worth a save. One with a line: always (the phone's own list, and the server for the owner).
 *  One with no line: only where there is a server to save to, and only when something happened in it — a start that
 *  failed, a stretch cut, an end — or it has run ten seconds (the save made as the page is hidden may be the last one
 *  a phone allows, and comes before anything of note is logged). Up to 2026-11-10 only sessions with a line were
 *  saved: 23 recordings in R2 have no session beside them (two with his voice and nothing written, five a mic that
 *  gave near silence for a minute or more), and three more came on 11-10 while this was written. */
export function worthSaving(lines: number, events: string[], toServer: boolean, ranMs = 0): boolean {
  return lines > 0 || (toServer && (ranMs >= 10_000 || events.some((e) => !START_EVENT.test(e))));
}

/** What this browser has, as one of the session's first events: the first thing to read when a device misbehaves.
 *  key: how the session is paid for and saved — `link` the owner's private link (his server, with its audio),
 *  `guest`, `none+own` a Gemini key alone (kept on that phone only). load/page: how the page was loaded and its age. */
export function envLine(accessKey: string | null, geminiKey: string | null, guest: boolean, page?: { load: string; age: number }): string {
  const has = (x: unknown) => (x ? 1 : 0);
  const nav = (typeof navigator === 'undefined' ? {} : navigator) as Navigator & { deviceMemory?: number; connection?: { effectiveType?: string } };
  let recorder = 'none';
  try {
    if (typeof MediaRecorder !== 'undefined') recorder = ['audio/webm;codecs=opus', 'audio/mp4'].find((t) => MediaRecorder.isTypeSupported(t))?.split(/[/;]/)[1] ?? 'unsupported';
  } catch {}
  let standalone = 0;
  try {
    standalone = has(matchMedia('(display-mode: standalone)').matches);
  } catch {}
  return [
    `key=${accessKey ? (guest ? 'guest' : 'link') : 'none'}${geminiKey ? '+own' : ''}`,
    `worklet=${has(typeof AudioWorkletNode !== 'undefined')}`,
    `mic=${has(nav.mediaDevices?.getUserMedia)}`,
    `recorder=${recorder}`,
    `wakelock=${has('wakeLock' in nav)}`,
    `gzip=${has(typeof CompressionStream !== 'undefined')}`,
    `standalone=${standalone}`,
    `online=${has(nav.onLine)}`,
    `mem=${nav.deviceMemory ?? '?'}`,
    `cores=${nav.hardwareConcurrency ?? '?'}`,
    `net=${nav.connection?.effectiveType ?? '?'}`,
    `screen=${typeof screen === 'undefined' ? '?' : `${screen.width}x${screen.height}`}`,
    // how the page was loaded (autoStart.ts pageLoad) and how long before this start: a start at page=0s came by itself
    ...(page ? [`load=${page.load}`, `page=${Math.round(page.age / 1000)}s`] : []),
  ].join(' ');
}

/** The phone's model, its system and the browser's full version, from the browser's own answer (userAgentData's high
 *  entropy values, Chromium only): «ANE-LX1 · Android 9.0.0 · Google Chrome 119.0.6045.193». */
export function deviceLine(v: { model?: string; platform?: string; platformVersion?: string; fullVersionList?: { brand: string; version: string }[] }): string {
  const browser = (v.fullVersionList ?? [])
    .filter((b) => !/not.?a.?brand/i.test(b.brand) && b.brand !== 'Chromium')
    .map((b) => `${b.brand} ${b.version}`)
    .join(', ');
  return [v.model, [v.platform, v.platformVersion].filter(Boolean).join(' '), browser].filter(Boolean).join(' · ');
}

/** What a session needs and this browser lacks, in the reciter's words; '' when it has it all. Said before the
 *  session starts instead of «Cannot read properties of undefined (reading 'addModule')». */
export function unsupported(): string {
  if (typeof AudioContext === 'undefined' || typeof AudioWorkletNode === 'undefined' || typeof WebSocket === 'undefined')
    return 'هذا المتصفح قديم لا يشغّل المُسَمِّع. حدِّثه (Chrome 92 أو أحدث) ثم أعد المحاولة.';
  if (!navigator.mediaDevices?.getUserMedia) return 'لا يصل هذا المتصفح إلى الميكروفون. افتح التطبيق في Chrome من عنوانه الذي يبدأ بـ https.';
  return '';
}
