import React, { useState, useEffect } from 'react';
import {
  Award,
  ChevronLeft,
  KeyRound,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  Square,
  Sparkles,
} from 'lucide-react';
import { TestQuestion } from '../services/testGenerator';
import { LiveQuranSession } from '../services/liveSession';
import { soundAlerts } from '../services/soundAlerts';
import { toArabicIndic } from '../utils/arabic';

interface Props {
  session: LiveQuranSession;
  questions: TestQuestion[];
  transcripts: { text: string; isUser: boolean; time: string }[];
  onFinishTest: (scoredQuestions: TestQuestion[]) => void;
}

export const TestSessionScreen: React.FC<Props> = ({
  session,
  questions,
  transcripts,
  onFinishTest,
}) => {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [scoredQuestions, setScoredQuestions] = useState<TestQuestion[]>(questions);
  const [aidCount, setAidCount] = useState(0);
  const [usedFath, setUsedFath] = useState(false);
  const [revealedFathText, setRevealedFathText] = useState('');

  const currentQ = scoredQuestions[currentIndex];

  // Send test prompt to model on question change
  useEffect(() => {
    if (!currentQ) return;
    setAidCount(0);
    setUsedFath(false);
    setRevealedFathText('');

    // Send [TEST] message to Gemini Live
    session.sendTestQuestion(currentQ.type, currentQ.cueText, currentQ.expectedText);
  }, [currentIndex]);

  // Monitor transcripts for «أعد» and «التالي» from model
  useEffect(() => {
    if (transcripts.length === 0) return;
    const latest = transcripts[transcripts.length - 1];
    if (!latest.isUser) {
      const txt = latest.text.trim();
      if (txt.includes('أعد') || txt.includes('أَعِد')) {
        setAidCount((prev) => prev + 1);
      } else if (txt.includes('التالي') || txt.includes('التَّالِي')) {
        // Automatic advance when model confirms completion!
        handleNextQuestion();
      }
    }
  }, [transcripts]);

  const handleNextQuestion = () => {
    // Score current question
    let status: 'first_time' | 'after_aid' | 'after_fath' | 'failed' = 'first_time';
    if (usedFath) {
      status = 'after_fath';
    } else if (aidCount > 0) {
      status = 'after_aid';
    }

    const updated = [...scoredQuestions];
    updated[currentIndex] = {
      ...currentQ,
      userScoreStatus: status,
      mistakeCount: aidCount,
    };
    setScoredQuestions(updated);

    if (currentIndex + 1 < scoredQuestions.length) {
      setCurrentIndex((prev) => prev + 1);
    } else {
      // Completed all questions!
      onFinishTest(updated);
    }
  };

  const handleRequestFath = () => {
    setUsedFath(true);
    // Extract first two words of expected answer as Al-Fatḥ
    const words = currentQ.expectedText.split(/\s+/).filter(Boolean);
    const fathWords = words.slice(0, 2).join(' ');
    setRevealedFathText(fathWords);
    soundAlerts.playFathLocally(fathWords);
  };

  if (!currentQ) return null;

  return (
    <div className="flex-1 flex flex-col justify-between max-w-xl w-full mx-auto p-4 sm:p-6 min-h-[90vh]">
      {/* Top Header */}
      <header className="flex items-center justify-between pb-4 border-b border-[#1f3f47]">
        <div>
          <span className="text-xs text-[#d4a73b] font-bold block flex items-center gap-1">
            <Award className="w-3.5 h-3.5" />
            اختبار كبار الحفاظ (رواية ورش)
          </span>
          <h2 className="text-lg font-bold text-white">
            السؤال {toArabicIndic(currentIndex + 1)} من {toArabicIndic(questions.length)}
          </h2>
        </div>

        {/* Question Type Badge */}
        <div className="px-3 py-1.5 rounded-xl bg-[#152d32] border border-[#d4a73b]/30 text-[#d4a73b] text-xs font-bold">
          {currentQ.typeName}
        </div>
      </header>

      {/* Main Cue Display in Warsh Font */}
      <main className="my-auto flex flex-col items-center justify-center text-center space-y-6 py-6">
        <div className="w-full glass-panel rounded-2xl p-6 sm:p-8 border border-[#1f3f47] shadow-xl">
          <div className="text-xs text-[#8faab0] mb-4 flex items-center justify-center gap-2">
            <span>سورة {currentQ.surahNameAr}</span>
            <span>•</span>
            <span>الآية {toArabicIndic(currentQ.ayahNo)}</span>
            <span>•</span>
            <span>الصفحة {toArabicIndic(currentQ.pageNo)}</span>
          </div>

          <div className="py-4">
            <span className="text-xs text-[#57757c] block mb-2">استفتح التلاوة من هذا الموضع:</span>
            <p className="font-warsh text-2xl sm:text-3xl text-[#f4ebd0] leading-loose">
              « {currentQ.cueText} ... »
            </p>
          </div>

          {/* If Fath is used, display the revealed words */}
          {revealedFathText && (
            <div className="mt-4 p-3 rounded-xl bg-[#d4a73b]/15 border border-[#d4a73b]/40 text-xs text-[#d4a73b] font-bold">
              الفتح: «{revealedFathText}»
            </div>
          )}

          {/* Aid counter indicator */}
          {aidCount > 0 && (
            <div className="mt-3 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#e05252]/20 text-[#e05252] text-xs font-bold">
              <AlertCircle className="w-3.5 h-3.5" />
              <span>نبّهك النموذج {toArabicIndic(aidCount)} مرة بـ «أَعِدْ»</span>
            </div>
          )}
        </div>

        <p className="text-xs text-[#8faab0] max-w-sm">
          اقرأ بصوتك دون توقف؛ النموذج يُنصت للموضع المتوقع وسيقول لك «التالي» فور اكتمال الإجابة.
        </p>
      </main>

      {/* Action Footer */}
      <footer className="space-y-3 pt-4 border-t border-[#1f3f47]">
        <div className="grid grid-cols-2 gap-3">
          {/* Fath button */}
          <button
            onClick={handleRequestFath}
            disabled={usedFath}
            className="btn-secondary py-3 px-4 rounded-xl text-sm font-bold flex items-center justify-center gap-2"
          >
            <KeyRound className="w-4 h-4 text-[#d4a73b]" />
            <span>طلب الفَتْح (كلمة أو كلمتان)</span>
          </button>

          {/* Next Button */}
          <button
            onClick={handleNextQuestion}
            className="btn-primary py-3 px-4 rounded-xl text-sm font-bold flex items-center justify-center gap-2 glow-gold"
          >
            <span>السؤال التالي</span>
            <ChevronLeft className="w-4 h-4" />
          </button>
        </div>

        {/* Exit Button */}
        <button
          onClick={() => onFinishTest(scoredQuestions)}
          className="w-full py-2.5 rounded-xl text-xs text-[#8faab0] hover:text-[#e05252] flex items-center justify-center gap-1.5 transition-colors"
        >
          <Square className="w-3.5 h-3.5" />
          <span>إنهاء الاختبار الآن وعرض النتيجة</span>
        </button>
      </footer>
    </div>
  );
};
