import React, { useState, useEffect, useRef } from 'react';
import { StartScreen } from './components/StartScreen';
import { SessionScreen } from './components/SessionScreen';
import { TestSessionScreen } from './components/TestSessionScreen';
import { SummaryScreen } from './components/SummaryScreen';
import { SettingsModal } from './components/SettingsModal';
import { PasswordModal } from './components/PasswordModal';
import { HistoryModal, SavedSession } from './components/HistoryModal';
import {
  LiveQuranSession,
  LiveSessionSettings,
} from './services/liveSession';
import {
  CompactAyah,
  getAyatRange,
  formatReferenceTextBlock,
  getSurahByNo,
} from './services/quranData';
import {
  TestQuestion,
  generateTestExam,
  QuestionType,
} from './services/testGenerator';
import { LocalQuranAligner } from './services/localAligner';
import { soundAlerts } from './services/soundAlerts';
import { toArabicIndic } from './utils/arabic';

export const App: React.FC = () => {
  const [screen, setScreen] = useState<'start' | 'session' | 'test' | 'summary'>('start');
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [showPasswordModal, setShowPasswordModal] = useState<boolean>(false);
  const [showSettingsModal, setShowSettingsModal] = useState<boolean>(false);
  const [showHistoryModal, setShowHistoryModal] = useState<boolean>(false);

  // Settings
  const [settings, setSettings] = useState<LiveSessionSettings>({
    windowSec: 2,
    enableManualTurns: true,
    enableClientBargeIn: false,
    enableLocalFallback: true,
    voiceName: 'Puck',
  });

  // Session & Quran Data state
  const [activeAyat, setActiveAyat] = useState<CompactAyah[]>([]);
  const [currentAyahIndex, setCurrentAyahIndex] = useState<number>(0);
  const [testQuestions, setTestQuestions] = useState<TestQuestion[]>([]);
  const [transcripts, setTranscripts] = useState<
    { text: string; isUser: boolean; time: string }[]
  >([]);
  const [isModelSpeaking, setIsModelSpeaking] = useState<boolean>(false);
  const [modelMistakesText, setModelMistakesText] = useState<string>('');

  const liveSessionRef = useRef<LiveQuranSession | null>(null);
  const alignerRef = useRef<LocalQuranAligner | null>(null);

  // Check auth token on mount
  useEffect(() => {
    const token = localStorage.getItem('hifz_warsh_auth_token');
    if (token) {
      setIsAuthenticated(true);
    }
  }, []);

  // Initialize/Clean up session instance
  const cleanupSession = () => {
    if (liveSessionRef.current) {
      liveSessionRef.current.close();
      liveSessionRef.current = null;
    }
    alignerRef.current = null;
    setIsModelSpeaking(false);
  };

  useEffect(() => {
    return () => {
      cleanupSession();
    };
  }, []);

  // Request ephemeral token from backend
  const fetchEphemeralToken = async (): Promise<string> => {
    const authToken = localStorage.getItem('hifz_warsh_auth_token') || '';
    const res = await fetch('/api/live/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
    });

    if (res.status === 401) {
      setIsAuthenticated(false);
      setShowPasswordModal(true);
      throw new Error('يرجى إدخال كلمة المرور للمتابعة');
    }

    const data = await res.json();
    if (!res.ok || !data.token) {
      throw new Error(data.error || 'فشل الحصول على تصريح الاتصال المباشر');
    }

    return data.token;
  };

  // Start Recitation Mode
  const handleStartRecitation = async (
    surahNo: number,
    startAyah: number,
    rangeCount: number
  ) => {
    if (!isAuthenticated) {
      setShowPasswordModal(true);
      return;
    }

    try {
      const ayat = await getAyatRange(surahNo, startAyah, rangeCount);
      setActiveAyat(ayat);
      setCurrentAyahIndex(0);
      setTranscripts([]);
      setModelMistakesText('');

      const refBlock = formatReferenceTextBlock(ayat);
      const token = await fetchEphemeralToken();

      // Initialize local aligner for first ayah
      if (ayat.length > 0) {
        alignerRef.current = new LocalQuranAligner(ayat[0].t);
      }

      // Create Live Session
      const session = new LiveQuranSession(
        {
          onStatusChange: (status) => console.log('Session status:', status),
          onTranscript: (text, isUser) => {
            const time = new Date().toLocaleTimeString('ar-MA', {
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
            });
            setTranscripts((prev) => [...prev, { text, isUser, time }]);

            // Local fallback alignment check
            if (isUser && settings.enableLocalFallback && alignerRef.current) {
              const res = alignerRef.current.checkTranscript(text);
              if (res.isMistake) {
                console.log('Local aligner flagged mistake:', res);
                soundAlerts.playAidLocally();
              }
            }

            // Capture mistake summary if model provides it
            if (!isUser && (text.includes('خطأ') || text.includes('سورة') || text.includes('آية'))) {
              setModelMistakesText((prev) => (prev ? `${prev}\n${text}` : text));
            }
          },
          onModelSpeechStart: () => setIsModelSpeaking(true),
          onModelSpeechEnd: () => setIsModelSpeaking(false),
          onError: (err) => alert(err),
        },
        settings
      );

      liveSessionRef.current = session;
      await session.startSession({
        ephemeralToken: token,
        referenceTextBlock: refBlock,
      });

      setScreen('session');
    } catch (e: unknown) {
      console.error(e);
      alert(e instanceof Error ? e.message : 'فشل بدء الجلسة');
    }
  };

  // Start Test Mode
  const handleStartTest = async (options: {
    questionCount: number;
    scopeType: 'all' | 'juz' | 'surahs';
    selectedJuz?: number[];
    selectedSurahs?: number[];
    allowedTypes: QuestionType[];
  }) => {
    if (!isAuthenticated) {
      setShowPasswordModal(true);
      return;
    }

    try {
      const questions = await generateTestExam(options);
      if (questions.length === 0) {
        alert('تعذر توليد أسئلة ضمن هذا النطاق، يرجى توسيع النطاق');
        return;
      }

      setTestQuestions(questions);
      setTranscripts([]);
      setModelMistakesText('');

      const token = await fetchEphemeralToken();

      // For test mode, initial reference block is empty or contains the first question expected answer
      const refBlock = `REFERENCE TEXT (Warsh, KFGQPC):\nالسؤال الأول: ${questions[0].expectedText}`;

      const session = new LiveQuranSession(
        {
          onTranscript: (text, isUser) => {
            const time = new Date().toLocaleTimeString('ar-MA', {
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
            });
            setTranscripts((prev) => [...prev, { text, isUser, time }]);
          },
          onModelSpeechStart: () => setIsModelSpeaking(true),
          onModelSpeechEnd: () => setIsModelSpeaking(false),
          onError: (err) => alert(err),
        },
        settings
      );

      liveSessionRef.current = session;
      await session.startSession({
        ephemeralToken: token,
        referenceTextBlock: refBlock,
      });

      setScreen('test');
    } catch (e: unknown) {
      console.error(e);
      alert(e instanceof Error ? e.message : 'فشل بدء الاختبار');
    }
  };

  // Save session to history
  const saveSessionToHistory = (sessionData: {
    mode: 'recite' | 'test';
    title: string;
    score?: number;
    mistakesCount: number;
  }) => {
    try {
      const raw = localStorage.getItem('hifz_warsh_sessions_history');
      const list: SavedSession[] = raw ? JSON.parse(raw) : [];
      const newEntry: SavedSession = {
        id: `sess-${Date.now()}`,
        date: new Date().toLocaleDateString('ar-MA', {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        }),
        ...sessionData,
      };
      list.unshift(newEntry);
      localStorage.setItem('hifz_warsh_sessions_history', JSON.stringify(list.slice(0, 50)));
    } catch {
      // ignore
    }
  };

  const handleFinishRecitationSession = () => {
    cleanupSession();

    const surah = activeAyat.length > 0 ? getSurahByNo(activeAyat[0].s) : undefined;
    const title = surah
      ? `تسميع سورة ${surah.name_ar} (الآيات ${toArabicIndic(activeAyat[0].a)} إلى ${toArabicIndic(
          activeAyat[activeAyat.length - 1].a
        )})`
      : 'جلسة تسميع مباشر';

    saveSessionToHistory({
      mode: 'recite',
      title,
      mistakesCount: transcripts.filter((t) => !t.isUser && t.text.includes('أعد')).length,
    });

    setScreen('summary');
  };

  const handleFinishTestSession = (scoredQuestions: TestQuestion[]) => {
    cleanupSession();
    setTestQuestions(scoredQuestions);

    let total = 0;
    scoredQuestions.forEach((q) => {
      if (q.userScoreStatus === 'first_time') total += 100;
      else if (q.userScoreStatus === 'after_aid') total += 75;
      else if (q.userScoreStatus === 'after_fath') total += 35;
    });
    const avgScore = Math.round(total / scoredQuestions.length);

    saveSessionToHistory({
      mode: 'test',
      title: `اختبار كبار الحفاظ (${toArabicIndic(scoredQuestions.length)} أسئلة)`,
      score: avgScore,
      mistakesCount: scoredQuestions.filter((q) => q.userScoreStatus !== 'first_time').length,
    });

    setScreen('summary');
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#071518] text-[#e6f0f2]">
      {screen === 'start' && (
        <StartScreen
          onStartRecitation={handleStartRecitation}
          onStartTest={handleStartTest}
          onOpenSettings={() => setShowSettingsModal(true)}
          onOpenHistory={() => setShowHistoryModal(true)}
        />
      )}

      {screen === 'session' && liveSessionRef.current && (
        <SessionScreen
          session={liveSessionRef.current}
          activeAyat={activeAyat}
          currentAyahIndex={currentAyahIndex}
          transcripts={transcripts}
          isModelSpeaking={isModelSpeaking}
          onFinishSession={handleFinishRecitationSession}
        />
      )}

      {screen === 'test' && liveSessionRef.current && (
        <TestSessionScreen
          session={liveSessionRef.current}
          questions={testQuestions}
          transcripts={transcripts}
          onFinishTest={handleFinishTestSession}
        />
      )}

      {screen === 'summary' && (
        <SummaryScreen
          mode={testQuestions.length > 0 ? 'test' : 'recite'}
          scoredQuestions={testQuestions.length > 0 ? testQuestions : undefined}
          modelMistakesText={modelMistakesText}
          transcripts={transcripts}
          onNewSession={() => {
            setTestQuestions([]);
            setActiveAyat([]);
            setScreen('start');
          }}
        />
      )}

      {/* Modals */}
      <PasswordModal
        isOpen={showPasswordModal}
        onSuccess={() => {
          setIsAuthenticated(true);
          setShowPasswordModal(false);
        }}
      />

      <SettingsModal
        isOpen={showSettingsModal}
        onClose={() => setShowSettingsModal(false)}
        settings={settings}
        onUpdateSettings={setSettings}
      />

      <HistoryModal
        isOpen={showHistoryModal}
        onClose={() => setShowHistoryModal(false)}
      />
    </div>
  );
};
