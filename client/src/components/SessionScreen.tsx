import React, { useState, useEffect, useRef } from 'react';
import {
  Mic,
  MicOff,
  Video,
  VideoOff,
  RotateCw,
  Eye,
  EyeOff,
  ChevronDown,
  ChevronUp,
  Square,
  HelpCircle,
  AlertTriangle,
  Volume2,
} from 'lucide-react';
import { CompactAyah } from '../services/quranData';
import { LiveQuranSession } from '../services/liveSession';
import { toArabicIndic } from '../utils/arabic';

interface Props {
  session: LiveQuranSession;
  activeAyat: CompactAyah[];
  currentAyahIndex: number;
  transcripts: { text: string; isUser: boolean; time: string }[];
  isModelSpeaking: boolean;
  onFinishSession: () => void;
}

export const SessionScreen: React.FC<Props> = ({
  session,
  activeAyat,
  currentAyahIndex,
  transcripts,
  isModelSpeaking,
  onFinishSession,
}) => {
  const [isMuted, setIsMuted] = useState(false);
  const [isCameraOn, setIsCameraOn] = useState(false);
  const [cameraFacing, setCameraFacing] = useState<'user' | 'environment'>('user');
  const [showAyahText, setShowAyahText] = useState(false);
  const [showTranscript, setShowTranscript] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const videoIntervalRef = useRef<number | null>(null);

  const currentAyah = activeAyat[currentAyahIndex] || activeAyat[0];

  // Camera handling
  useEffect(() => {
    if (isCameraOn) {
      startCamera();
    } else {
      stopCamera();
    }
    return () => {
      stopCamera();
    };
  }, [isCameraOn, cameraFacing]);

  const startCamera = async () => {
    stopCamera();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: cameraFacing,
          width: { ideal: 640 },
          height: { ideal: 480 },
        },
      });
      cameraStreamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.play();
      }

      // Stream frames to Gemini Live at 1 frame per second
      videoIntervalRef.current = window.setInterval(() => {
        if (videoRef.current && session) {
          session.sendVideoFrame(videoRef.current);
        }
      }, 1000);
    } catch (e) {
      console.warn('Camera start failed:', e);
      setIsCameraOn(false);
    }
  };

  const stopCamera = () => {
    if (videoIntervalRef.current) {
      clearInterval(videoIntervalRef.current);
      videoIntervalRef.current = null;
    }
    if (cameraStreamRef.current) {
      cameraStreamRef.current.getTracks().forEach((t) => t.stop());
      cameraStreamRef.current = null;
    }
  };

  const toggleCameraFacing = () => {
    setCameraFacing((prev) => (prev === 'user' ? 'environment' : 'user'));
  };

  const handleCommand = (cmdText: string) => {
    session.sendTextCommand(cmdText);
  };

  return (
    <div className="flex-1 flex flex-col justify-between max-w-xl w-full mx-auto p-4 sm:p-6 min-h-[90vh]">
      {/* Top Session Status Bar */}
      <header className="flex items-center justify-between pb-4 border-b border-[#1f3f47]">
        <div>
          <span className="text-xs text-[#8faab0] block">الجلسة المباشرة</span>
          <h2 className="text-lg font-bold text-white">
            {currentAyah ? `الآية ${toArabicIndic(currentAyah.a)}` : 'تلاوة مستمرة'}
          </h2>
        </div>

        {/* Status Pill */}
        <div className="flex items-center gap-2">
          {isModelSpeaking ? (
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#e05252]/20 border border-[#e05252]/50 text-[#e05252] text-xs font-bold animate-pulse">
              <Volume2 className="w-3.5 h-3.5" />
              <span>المُصحِّح يتكلم...</span>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#152d32] border border-[#1f3f47] text-[#2eb872] text-xs font-medium">
              <span className="w-2 h-2 rounded-full bg-[#2eb872] animate-ping" />
              <span>يُنصت بهدوء تام</span>
            </div>
          )}
        </div>
      </header>

      {/* Center Minimal Visualizer / Ayah Display */}
      <main className="my-auto flex flex-col items-center justify-center text-center space-y-6 py-6">
        {/* Pulsing Mic Target */}
        <div className="relative flex items-center justify-center">
          <div
            className={`w-36 h-36 sm:w-44 sm:h-44 rounded-full flex items-center justify-center transition-all duration-300 ${
              isModelSpeaking
                ? 'bg-[#e05252]/20 border-2 border-[#e05252] glow-red'
                : 'bg-[#152d32] border-2 border-[#d4a73b]/40 glow-gold'
            }`}
          >
            <div className="w-28 h-28 sm:w-36 sm:h-36 rounded-full bg-[#0f2327] flex items-center justify-center border border-[#1f3f47]">
              {isMuted ? (
                <MicOff className="w-12 h-12 text-[#e05252]" />
              ) : (
                <Mic
                  className={`w-12 h-12 transition-colors ${
                    isModelSpeaking ? 'text-[#e05252]' : 'text-[#d4a73b] mic-active'
                  }`}
                />
              )}
            </div>
          </div>

          {/* Floating Camera Preview if enabled */}
          {isCameraOn && (
            <div className="absolute -bottom-4 -left-4 w-24 h-24 sm:w-28 sm:h-28 rounded-2xl overflow-hidden border-2 border-[#d4a73b] shadow-2xl bg-black">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover transform -scale-x-100"
              />
              <button
                onClick={toggleCameraFacing}
                title="قلب الكاميرا"
                className="absolute top-1 right-1 p-1 rounded-md bg-black/60 text-white"
              >
                <RotateCw className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Spoken Hint / Instruction */}
        <p className="text-sm text-[#8faab0] max-w-sm">
          واصل تلاوتك برواية ورش بشكل طبيعي دون توقف. سيتدخل المصحِّح بكلمة «أَعِدْ» فقط عند الخطأ.
        </p>

        {/* Revealed Ayah Box (Warsh Font) */}
        {showAyahText && currentAyah && (
          <div className="w-full glass-panel rounded-2xl p-5 border border-[#d4a73b]/40 transition-all">
            <span className="text-xs text-[#d4a73b] font-bold block mb-2">
              نص الآية المعتمد (رواية ورش — مجمع الملك فهد):
            </span>
            <p className="font-warsh text-xl sm:text-2xl text-[#f4ebd0] leading-loose">
              {currentAyah.t}
            </p>
          </div>
        )}
      </main>

      {/* Control Buttons & Drawer */}
      <footer className="space-y-3 pt-4 border-t border-[#1f3f47]">
        {/* Quick Voice / Text Command Buttons */}
        <div className="grid grid-cols-4 gap-2">
          <button
            onClick={() => handleCommand('أين أنا؟')}
            className="btn-secondary py-2.5 px-1 text-xs sm:text-sm font-semibold rounded-xl flex flex-col items-center gap-1"
          >
            <HelpCircle className="w-4 h-4 text-[#d4a73b]" />
            <span>أين أنا؟</span>
          </button>

          <button
            onClick={() => handleCommand('ما الخطأ؟')}
            className="btn-secondary py-2.5 px-1 text-xs sm:text-sm font-semibold rounded-xl flex flex-col items-center gap-1"
          >
            <AlertTriangle className="w-4 h-4 text-[#e05252]" />
            <span>ما الخطأ؟</span>
          </button>

          <button
            onClick={() => setShowAyahText(!showAyahText)}
            className={`btn-secondary py-2.5 px-1 text-xs sm:text-sm font-semibold rounded-xl flex flex-col items-center gap-1 ${
              showAyahText ? 'bg-[#d4a73b]/20 border-[#d4a73b] text-[#d4a73b]' : ''
            }`}
          >
            {showAyahText ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            <span>{showAyahText ? 'إخفاء الآية' : 'أظهر الآية'}</span>
          </button>

          <button
            onClick={() => setIsCameraOn(!isCameraOn)}
            className={`btn-secondary py-2.5 px-1 text-xs sm:text-sm font-semibold rounded-xl flex flex-col items-center gap-1 ${
              isCameraOn ? 'bg-[#3b82f6]/20 border-[#3b82f6] text-[#3b82f6]' : ''
            }`}
          >
            {isCameraOn ? <VideoOff className="w-4 h-4" /> : <Video className="w-4 h-4" />}
            <span>{isCameraOn ? 'إيقاف الكاميرا' : 'الكاميرا'}</span>
          </button>
        </div>

        {/* Finish Session Button */}
        <button
          onClick={() => {
            handleCommand('انتهيت');
            onFinishSession();
          }}
          className="w-full py-3.5 px-4 rounded-xl bg-[#e05252]/15 hover:bg-[#e05252]/25 border border-[#e05252]/50 text-[#e05252] font-bold text-sm sm:text-base flex items-center justify-center gap-2 transition-colors"
        >
          <Square className="w-4 h-4 fill-current" />
          <span>انْتَهَيْتُ / إِيقَاف الجَلْسَة وعَرْض التَّقْرِير</span>
        </button>

        {/* Collapsible Transcript Panel */}
        <div className="pt-2">
          <button
            onClick={() => setShowTranscript(!showTranscript)}
            className="w-full flex items-center justify-between py-2 text-xs text-[#8faab0] hover:text-white"
          >
            <span>سجل التفريغ الصوتي المباشر ({toArabicIndic(transcripts.length)})</span>
            {showTranscript ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>

          {showTranscript && (
            <div className="glass-panel rounded-xl p-3 max-h-40 overflow-y-auto space-y-2 text-xs border border-[#1f3f47]">
              {transcripts.length === 0 ? (
                <p className="text-center text-[#57757c] py-2">لا يوجد كلام مسجل بعد</p>
              ) : (
                transcripts.map((t, idx) => (
                  <div
                    key={idx}
                    className={`p-2 rounded-lg ${
                      t.isUser ? 'bg-[#152d32]/80 text-[#e6f0f2]' : 'bg-[#d4a73b]/15 text-[#d4a73b] font-bold'
                    }`}
                  >
                    <span className="text-[10px] text-[#8faab0] block">{t.isUser ? 'أنت:' : 'المُصحِّح:'}</span>
                    <span>{t.text}</span>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </footer>
    </div>
  );
};
