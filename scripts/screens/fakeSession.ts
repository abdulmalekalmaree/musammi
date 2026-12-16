// A stand-in for client/src/live/session.ts in the screen renders (scripts/screens/README in shoot.mjs): no Gemini, no
// mic. The page script drives the real App through window.__fake.ev (the SessionEvents App gave the real session).
/* eslint-disable @typescript-eslint/no-explicit-any */
export class RecitationSession {
  cfg: any;
  ev: any;
  constructor(cfg: any, ev: any) {
    this.cfg = cfg;
    this.ev = ev;
    (window as any).__fake = this;
  }
  async start() {
    this.ev.onState('connecting');
    this.ev.onState('listening'); // (at once: a state the page script sets next is not overtaken)
  }
  stop() {}
  // (check_ui_1216.mjs: the talk screen's ayah menu reads these; openAt true: the place was set)
  openAt(...args: unknown[]) {
    ((window as any).__opened ??= []).push(args);
    return true;
  }
  setMode(...args: unknown[]) {
    ((window as any).__modes ??= []).push(args);
  }
  stopPlace() {
    return undefined;
  }
  endedAt() {
    return undefined;
  }
  place() {
    return undefined;
  }
  hold() {}
  async pickRiwaya(k: string) {
    await this.cfg.switchRiwaya(k);
  }
  say() {
    return true;
  }
  stopMushaf() {}
  async playAyat(...args: unknown[]) {
    ((window as any).__played ??= []).push(args);
    return '';
  }
  option() {}
}
