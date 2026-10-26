/**
 * Instant local speech alert for «أعد» with zero model round-trip
 */

class SoundAlertService {
  private audioCtx: AudioContext | null = null;
  private arabicVoice: SpeechSynthesisVoice | null = null;

  constructor() {
    this.initVoice();
  }

  private initVoice() {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      const load = () => {
        const voices = window.speechSynthesis.getVoices();
        // Look for Arabic voice
        const ar = voices.find((v) => v.lang.startsWith('ar') || v.lang.includes('Arab'));
        if (ar) this.arabicVoice = ar;
      };
      load();
      if (window.speechSynthesis.onvoiceschanged !== undefined) {
        window.speechSynthesis.onvoiceschanged = load;
      }
    }
  }

  public playAidLocally(): void {
    try {
      // 1. Play soft warning chime via Web Audio API
      this.playChimeTone(380, 0.25);

      // 2. Pronounce «أَعِدْ» in Arabic
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance('أَعِدْ');
        utter.lang = 'ar-SA';
        utter.rate = 1.05;
        utter.pitch = 0.95;
        if (this.arabicVoice) utter.voice = this.arabicVoice;
        window.speechSynthesis.speak(utter);
      }
    } catch (e) {
      console.warn('Local speech alert error:', e);
    }
  }

  public playFathLocally(words: string): void {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(words);
      utter.lang = 'ar-SA';
      utter.rate = 0.9;
      if (this.arabicVoice) utter.voice = this.arabicVoice;
      window.speechSynthesis.speak(utter);
    }
  }

  private playChimeTone(freq: number, duration: number) {
    try {
      if (!this.audioCtx) {
        const AudioContextClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        this.audioCtx = new AudioContextClass();
      }
      if (this.audioCtx.state === 'suspended') {
        this.audioCtx.resume();
      }
      const osc = this.audioCtx.createOscillator();
      const gain = this.audioCtx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, this.audioCtx.currentTime);
      gain.gain.setValueAtTime(0.15, this.audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, this.audioCtx.currentTime + duration);

      osc.connect(gain);
      gain.connect(this.audioCtx.destination);

      osc.start();
      osc.stop(this.audioCtx.currentTime + duration);
    } catch {
      // ignore
    }
  }
}

export const soundAlerts = new SoundAlertService();
