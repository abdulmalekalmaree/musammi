// What a browser a few years old lacks and the app uses. The build lowers the syntax (Vite's default target, ES2020 as
// Chrome 87 and Safari 14 read it: the bundle keeps `??` and parses from about Chrome 80) but adds no missing method,
// so on Chrome 80–91 the page loaded and the session then broke inside its handlers at the first `cuts.at(-1)`:
// nothing written, nothing on the screen to say why, and so nothing saved (2026-11-10, the search for a session an
// old phone never saved; checked on the built bundle, not on such a phone). Each is defined only where it is missing.
/* eslint-disable no-extend-native */
type At = (this: ArrayLike<unknown>, n: number) => unknown;
const at: At = function (n) {
  const i = Math.trunc(n) || 0;
  return this[i < 0 ? i + this.length : i];
};
for (const proto of [Array.prototype, String.prototype] as object[])
  if (!('at' in proto)) Object.defineProperty(proto, 'at', { value: at, writable: true, configurable: true });

if (!('replaceAll' in String.prototype))
  Object.defineProperty(String.prototype, 'replaceAll', {
    value(this: string, from: string | RegExp, to: string) {
      return typeof from === 'string' ? this.split(from).join(to) : this.replace(from, to);
    },
    writable: true,
    configurable: true,
  });

// AbortSignal.timeout (Chrome 103): the tafsir and library lookups, and the check for a newer build
if (typeof AbortSignal !== 'undefined' && !('timeout' in AbortSignal))
  (AbortSignal as unknown as { timeout: (ms: number) => AbortSignal }).timeout = (ms) => {
    const c = new AbortController();
    setTimeout(() => c.abort(), ms);
    return c.signal;
  };

export {};
