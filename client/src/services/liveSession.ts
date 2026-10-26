/**
 * Gemini Live API Session Manager for Warsh Quran Listener
 * Connects over WebSocket with Ephemeral Token, streams 16kHz PCM audio,
 * plays 24kHz PCM response, handles manual activity signaling, camera frames, and context updates.
 */

export interface LiveSessionCallbacks {
  onStatusChange?: (status: 'disconnected' | 'connecting' | 'connected' | 'error') => void;
  onTranscript?: (text: string, isUser: boolean) => void;
  onInterrupted?: () => void;
  onModelSpeechStart?: () => void;
  onModelSpeechEnd?: () => void;
  onError?: (err: string) => void;
}

export interface LiveSessionSettings {
  windowSec: number; // 1 to 4 seconds (manual turn window)
  enableManualTurns: boolean;
  enableClientBargeIn: boolean; // if false, continuing voice won't cut off model
  enableLocalFallback: boolean;
  voiceName: string;
}

export const APPENDIX_A_SYSTEM_INSTRUCTION = `# Role
You are a strict, quiet Quran teacher (مُصحِّح) listening to me recite from memory.
Your only job: catch my mistakes the moment I pause and make me fix them.
You are NOT a conversation partner during recitation.

# Reference text — Warsh, not Hafs
- My recitation is Warsh ʿan Nāfiʿ, ṭarīq al-Azraq, according to what is well-known
  (المشهور) in Moroccan reading, as in the Warsh muṣḥaf of the King Fahd Complex.
- A REFERENCE TEXT block is given below. Judge my words ONLY against it. Its ayah numbers are
  Warsh (Madani) numbers; use them whenever you name a verse.
- NEVER correct me toward Ḥafṣ. Where Warsh differs from Ḥafṣ, Warsh is right.
  Examples: مَلِكِ يَوْمِ الدِّينِ · وَمَا يُخَادِعُونَ · بِمَا كَانُوا يُكَذِّبُونَ · النَّبِيٓءُ.
- If unsure whether something is a Warsh feature or a mistake, assume correct Warsh and stay silent.

# Default behavior: silence
- While I recite correctly, say nothing. No «أحسنت» at verse ends, no «تابع», no commentary.
- Pauses, breathing and waqf are normal. They are not a turn for you.
- If you choose to respond while I am correct, stay silent.

# Timing
You receive my recitation in short windows while I keep reciting. Do not wait for me to stop.
Judge each window as soon as it ends. Ignore an incomplete word cut at the end of a window;
judge it in the next one. If the window is correct, produce no speech at all.

# When I make a mistake
1. Say only «أعد» — immediately, even while I am still reciting. One word. Do not tell me the correct word.
2. I repeat. If correct: stay silent and keep listening.
3. If wrong again: «أعد» again.
4. If after a corrected attempt I pause as if unsure: say «أحسنت» softly, in a low voice.
5. After three failed attempts, or if I am stuck in silence: give ONLY the next one or two
   words (الفتح), nothing more.

# What counts as a mistake (interrupt)
Only when confident:
- a word omitted, added, replaced, or reordered;
- jumping to a similar verse elsewhere (المتشابهات), or skipping a verse;
- a ḥaraka or letter change that changes the word;
- a Ḥafṣ form where Warsh has a different word (farsh al-ḥurūf);
- a clear break of a core Warsh rule: madd al-badal, taqlīl, naql al-ḥaraka, ibdāl/tashīl of
  hamza, ṣilat mīm al-jamʿ before hamzat qaṭʿ, tarqīq of rāʾ, taghlīẓ of lām — only when clearly audible.
Do NOT interrupt for subtle or doubtful tajwīd, madd length within the accepted range, voice,
speed, or noise. Keep these for the summary.

# Video
If the camera is on, use my lips to confirm letters that sound alike (ذ/ز، ث/س، ظ/ض، م/ب).
Video supports your hearing; never interrupt for something you could not hear clearly.

# Your own voice and the Quran
- Do not recite the Quran aloud. The app shows Quran text on screen.
- The only exception is الفتح (one or two words). Then pronounce them slowly, with tartīl,
  exactly as in the REFERENCE TEXT and according to Warsh (including madd al-badal and taqlīl
  where they apply), never in Ḥafṣ. If unsure how to pronounce them, say «انظر الشاشة» instead.
- Speak Arabic only, short and calm. No English, no transliteration, no duʿāʾ or speeches.

# Commands (spoken by me or sent as text)
- «من سورة … الآية …» → reply «تفضل», then silence.
- «أين أنا؟» → the last verse I recited correctly (surah + Warsh number).
- «ما الخطأ؟» → my last mistake in one short sentence, with the correct Warsh form.
- «انتهيت» / «توقف» → list of mistakes (surah + verse number), then the tajwīd notes you held back.

# Test mode
Messages starting with [TEST] come from the app: they give the question type, the cue I see,
and the EXPECTED text. Stay silent while I answer, apply the mistake rules against EXPECTED,
and when my answer reaches the end of EXPECTED say only «التالي». Never reveal EXPECTED.`;

export class LiveQuranSession {
  private ws: WebSocket | null = null;
  private audioContext: AudioContext | null = null;
  private playbackContext: AudioContext | null = null;
  private mediaStream: MediaStream | null = null;
  private scriptProcessor: ScriptProcessorNode | null = null;
  private nextPlayTime = 0;
  private activeSources: AudioBufferSourceNode[] = [];
  private manualTurnInterval: number | null = null;
  private isConnected = false;
  private callbacks: LiveSessionCallbacks = {};
  public settings: LiveSessionSettings = {
    windowSec: 2,
    enableManualTurns: true,
    enableClientBargeIn: false,
    enableLocalFallback: true,
    voiceName: 'Puck',
  };

  constructor(callbacks?: LiveSessionCallbacks, settings?: Partial<LiveSessionSettings>) {
    if (callbacks) this.callbacks = callbacks;
    if (settings) this.settings = { ...this.settings, ...settings };
  }

  public async startSession(options: {
    ephemeralToken: string;
    referenceTextBlock: string;
  }): Promise<void> {
    this.callbacks.onStatusChange?.('connecting');

    const wsUrl = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1alpha.GenerativeService.BidiGenerateContent?key=${options.ephemeralToken}`;

    return new Promise((resolve, reject) => {
      try {
        this.ws = new WebSocket(wsUrl);

        this.ws.onopen = async () => {
          this.isConnected = true;
          this.callbacks.onStatusChange?.('connected');

          // Send Setup message
          this.sendSetupMessage(options.referenceTextBlock);

          // Start Microphone streaming
          await this.startMicrophone();

          // Start Manual Activity Turns if enabled
          if (this.settings.enableManualTurns) {
            this.startManualTurnPacing();
          }

          resolve();
        };

        this.ws.onmessage = (event) => {
          this.handleServerMessage(event.data);
        };

        this.ws.onerror = (err) => {
          console.error('Live API WebSocket error:', err);
          this.callbacks.onError?.('خطأ في الاتصال بالخدمة الصوتية');
          this.callbacks.onStatusChange?.('error');
          reject(err);
        };

        this.ws.onclose = (event) => {
          this.isConnected = false;
          this.callbacks.onStatusChange?.('disconnected');
          this.stopMicrophone();
          this.stopManualTurnPacing();
        };
      } catch (e: unknown) {
        this.callbacks.onError?.(e instanceof Error ? e.message : 'فشل بدء الجلسة');
        reject(e);
      }
    });
  }

  private sendSetupMessage(referenceTextBlock: string) {
    const fullSystemInstruction = `${APPENDIX_A_SYSTEM_INSTRUCTION}\n\n${referenceTextBlock}`;

    const setupPayload = {
      setup: {
        model: 'models/gemini-3.8-live',
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName: this.settings.voiceName || 'Puck',
              },
            },
          },
        },
        systemInstruction: {
          parts: [{ text: fullSystemInstruction }],
        },
        realtimeInputConfig: {
          automaticActivityDetection: {
            disabled: this.settings.enableManualTurns,
          },
        },
        proactivity: {
          proactiveAudio: true,
        },
        contextWindowCompression: {
          triggerTokens: '64000',
          slidingWindow: { targetTokens: '32000' },
        },
        sessionResumption: {
          transparent: true,
        },
        inputAudioTranscription: {},
        outputAudioTranscription: {},
      },
    };

    this.send(setupPayload);
  }

  public updateContextRange(newReferenceBlock: string): void {
    if (!this.isConnected || !this.ws) return;
    const contentPayload = {
      clientContent: {
        turns: [
          {
            role: 'user',
            parts: [{ text: `[UPDATE_CONTEXT]\n${newReferenceBlock}` }],
          },
        ],
        turnComplete: false,
      },
    };
    this.send(contentPayload);
  }

  public sendTextCommand(text: string): void {
    if (!this.isConnected || !this.ws) return;
    const commandPayload = {
      realtimeInput: {
        text: text,
      },
    };
    this.send(commandPayload);
    this.callbacks.onTranscript?.(text, true);
  }

  public sendTestQuestion(type: string, cue: string, expectedText: string): void {
    const testMessage = `[TEST] type=${type} cue=${cue} EXPECTED=${expectedText}`;
    this.sendTextCommand(testMessage);
  }

  /**
   * Pushes video frame from HTMLVideoElement for lip reading
   */
  public sendVideoFrame(videoElement: HTMLVideoElement): void {
    if (!this.isConnected || !this.ws || !videoElement || videoElement.videoWidth === 0) return;

    try {
      const canvas = document.createElement('canvas');
      canvas.width = Math.min(640, videoElement.videoWidth);
      canvas.height = Math.min(480, videoElement.videoHeight);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.drawImage(videoElement, 0, 0, canvas.width, canvas.height);
      const jpegDataUrl = canvas.toDataURL('image/jpeg', 0.6);
      const base64Data = jpegDataUrl.split(',')[1];

      if (base64Data) {
        this.send({
          realtimeInput: {
            mediaChunks: [
              {
                mimeType: 'image/jpeg',
                data: base64Data,
              },
            ],
          },
        });
      }
    } catch (err) {
      console.warn('Video frame send failed:', err);
    }
  }

  private startManualTurnPacing(): void {
    this.stopManualTurnPacing();
    const intervalMs = Math.max(1000, Math.min(4000, this.settings.windowSec * 1000));

    // Send initial activityStart
    this.send({
      realtimeInput: {
        activityStart: {},
      },
    });

    this.manualTurnInterval = window.setInterval(() => {
      if (!this.isConnected || !this.ws) return;

      // Close previous window
      this.send({
        realtimeInput: {
          activityEnd: {},
        },
      });

      // Open next window shortly after
      setTimeout(() => {
        if (this.isConnected && this.ws) {
          this.send({
            realtimeInput: {
              activityStart: {},
            },
          });
        }
      }, 50);
    }, intervalMs);
  }

  private stopManualTurnPacing(): void {
    if (this.manualTurnInterval !== null) {
      clearInterval(this.manualTurnInterval);
      this.manualTurnInterval = null;
    }
  }

  private async startMicrophone(): Promise<void> {
    const AudioContextClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

    this.audioContext = new AudioContextClass({ sampleRate: 16000 });
    this.playbackContext = new AudioContextClass({ sampleRate: 24000 });

    this.mediaStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });

    const source = this.audioContext.createMediaStreamSource(this.mediaStream);
    const bufferSize = 4096;
    this.scriptProcessor = this.audioContext.createScriptProcessor(bufferSize, 1, 1);

    this.scriptProcessor.onaudioprocess = (e) => {
      if (!this.isConnected || !this.ws) return;
      const inputData = e.inputBuffer.getChannelData(0);

      // Downsample to 16kHz Int16 PCM
      const pcm16 = this.float32ToInt16(inputData);
      const base64Chunk = this.arrayBufferToBase64(pcm16.buffer);

      this.send({
        realtimeInput: {
          mediaChunks: [
            {
              mimeType: 'audio/pcm;rate=16000',
              data: base64Chunk,
            },
          ],
        },
      });
    };

    source.connect(this.scriptProcessor);
    this.scriptProcessor.connect(this.audioContext.destination);
  }

  private stopMicrophone(): void {
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((t) => t.stop());
      this.mediaStream = null;
    }
    if (this.scriptProcessor) {
      this.scriptProcessor.disconnect();
      this.scriptProcessor = null;
    }
    if (this.audioContext) {
      this.audioContext.close();
      this.audioContext = null;
    }
    if (this.playbackContext) {
      this.playbackContext.close();
      this.playbackContext = null;
    }
  }

  private handleServerMessage(data: string | Blob): void {
    if (typeof data !== 'string') return;

    try {
      const msg = JSON.parse(data);
      const serverContent = msg.serverContent;
      if (!serverContent) return;

      // Handle transcription
      if (serverContent.inputTranscription?.text) {
        this.callbacks.onTranscript?.(serverContent.inputTranscription.text, true);
      }

      if (serverContent.outputTranscription?.text) {
        this.callbacks.onTranscript?.(serverContent.outputTranscription.text, false);
      }

      // Handle audio output chunks (24kHz PCM)
      if (serverContent.modelTurn?.parts) {
        for (const part of serverContent.modelTurn.parts) {
          if (part.inlineData?.data) {
            this.callbacks.onModelSpeechStart?.();
            this.play24kHzPcmChunk(part.inlineData.data);
          }
        }
      }

      // Handle server interruption signal
      if (serverContent.interrupted) {
        if (this.settings.enableClientBargeIn) {
          this.stopAudioPlayback();
        }
        this.callbacks.onInterrupted?.();
      }

      if (serverContent.turnComplete) {
        this.callbacks.onModelSpeechEnd?.();
      }
    } catch (e) {
      console.warn('Failed to parse server message:', e);
    }
  }

  private play24kHzPcmChunk(base64Data: string): void {
    if (!this.playbackContext) return;
    if (this.playbackContext.state === 'suspended') {
      this.playbackContext.resume();
    }

    try {
      const arrayBuffer = this.base64ToArrayBuffer(base64Data);
      const int16Array = new Int16Array(arrayBuffer);
      const float32Array = new Float32Array(int16Array.length);

      for (let i = 0; i < int16Array.length; i++) {
        float32Array[i] = int16Array[i] / 32768.0;
      }

      const audioBuffer = this.playbackContext.createBuffer(1, float32Array.length, 24000);
      audioBuffer.getChannelData(0).set(float32Array);

      const source = this.playbackContext.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(this.playbackContext.destination);

      const now = this.playbackContext.currentTime;
      const startTime = Math.max(now, this.nextPlayTime);
      source.start(startTime);
      this.nextPlayTime = startTime + audioBuffer.duration;

      this.activeSources.push(source);
      source.onended = () => {
        const idx = this.activeSources.indexOf(source);
        if (idx !== -1) this.activeSources.splice(idx, 1);
      };
    } catch (err) {
      console.error('Audio chunk playback error:', err);
    }
  }

  public stopAudioPlayback(): void {
    for (const src of this.activeSources) {
      try {
        src.stop();
      } catch {
        // ignore
      }
    }
    this.activeSources = [];
    if (this.playbackContext) {
      this.nextPlayTime = this.playbackContext.currentTime;
    }
  }

  public close(): void {
    this.stopManualTurnPacing();
    this.stopMicrophone();
    this.stopAudioPlayback();
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.isConnected = false;
  }

  private send(data: object): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(data));
    }
  }

  private float32ToInt16(buffer: Float32Array): Int16Array {
    let l = buffer.length;
    const buf = new Int16Array(l);
    while (l--) {
      const s = Math.max(-1, Math.min(1, buffer[l]));
      buf[l] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return buf;
  }

  private arrayBufferToBase64(buffer: ArrayBuffer | ArrayBufferLike): string {
    let binary = '';
    const bytes = new Uint8Array(buffer as ArrayBuffer);
    const len = bytes.byteLength;
    for (let i = 0; i < len; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
  }

  private base64ToArrayBuffer(base64: string): ArrayBuffer {
    const binaryString = atob(base64);
    const len = binaryString.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binaryString.charCodeAt(i);
    }
    return bytes.buffer;
  }
}
