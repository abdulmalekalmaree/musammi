import React, { useState } from 'react';
import {
  Award,
  CheckCircle2,
  AlertTriangle,
  Copy,
  Check,
  RotateCcw,
  Download,
  Calendar,
} from 'lucide-react';
import { TestQuestion } from '../services/testGenerator';
import { toArabicIndic } from '../utils/arabic';

interface SessionMistake {
  surah: string;
  ayah: number;
  description: string;
}

interface Props {
  mode: 'recite' | 'test';
  scoredQuestions?: TestQuestion[];
  modelMistakesText?: string;
  transcripts?: { text: string; isUser: boolean; time: string }[];
  onNewSession: () => void;
}

export const SummaryScreen: React.FC<Props> = ({
  mode,
  scoredQuestions,
  modelMistakesText,
  transcripts,
  onNewSession,
}) => {
  const [copied, setCopied] = useState(false);

  // Compute test score if test mode
  let totalScore = 0;
  let firstTimeCount = 0;
  let afterAidCount = 0;
  let afterFathCount = 0;

  if (mode === 'test' && scoredQuestions && scoredQuestions.length > 0) {
    scoredQuestions.forEach((q) => {
      if (q.userScoreStatus === 'first_time') {
        totalScore += 100;
        firstTimeCount++;
      } else if (q.userScoreStatus === 'after_aid') {
        totalScore += 75;
        afterAidCount++;
      } else if (q.userScoreStatus === 'after_fath') {
        totalScore += 35;
        afterFathCount++;
      }
    });
    totalScore = Math.round(totalScore / scoredQuestions.length);
  }

  // Generate plain text report
  const generateReportText = (): string => {
    const dateStr = new Date().toLocaleDateString('ar-MA', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });

    let report = `=== تقرير جلسة حفظ ورش (${dateStr}) ===\n`;
    report += `النمط: ${mode === 'test' ? 'اختبار كبار الحفاظ' : 'تسميع مباشر'}\n\n`;

    if (mode === 'test' && scoredQuestions) {
      report += `الدرجة النهائية: ${totalScore}%\n`;
      report += `- إجابات متقنة من أول مرة: ${firstTimeCount}\n`;
      report += `- إجابات بعد التنبيه بـ «أعد»: ${afterAidCount}\n`;
      report += `- مواضع استلزمت الفتح: ${afterFathCount}\n\n`;
      report += `تفاصيل الأسئلة والمواضع:\n`;
      scoredQuestions.forEach((q, idx) => {
        report += `${idx + 1}. [${q.typeName}] سورة ${q.surahNameAr} (الآية ${q.ayahNo}): ${
          q.userScoreStatus === 'first_time'
            ? 'متقن تماماً'
            : q.userScoreStatus === 'after_aid'
            ? `أعاد بنجاح (${q.mistakeCount} تنبيهات)`
            : 'احتاج فتحاً'
        }\n`;
      });
    }

    if (modelMistakesText) {
      report += `\nملاحظات المُصحِّح:\n${modelMistakesText}\n`;
    }

    return report;
  };

  const handleCopy = () => {
    const text = generateReportText();
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownload = () => {
    const text = generateReportText();
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `hifz-warsh-summary-${Date.now()}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex-1 flex flex-col justify-between max-w-xl w-full mx-auto p-4 sm:p-6 min-h-[90vh]">
      {/* Top Header */}
      <header className="flex items-center justify-between pb-4 border-b border-[#1f3f47]">
        <div>
          <span className="text-xs text-[#8faab0] block">خاتمة الجلسة</span>
          <h2 className="text-xl font-bold text-white">تقرير التسميع والأداء</h2>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleCopy}
            className="p-2 rounded-xl bg-[#152d32] text-[#8faab0] hover:text-white flex items-center gap-1 text-xs"
            title="نسخ التقرير"
          >
            {copied ? <Check className="w-4 h-4 text-[#2eb872]" /> : <Copy className="w-4 h-4" />}
            <span>{copied ? 'تم النسخ' : 'نسخ'}</span>
          </button>
          <button
            onClick={handleDownload}
            className="p-2 rounded-xl bg-[#152d32] text-[#8faab0] hover:text-white flex items-center gap-1 text-xs"
            title="تحميل كملف نصي"
          >
            <Download className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="my-6 space-y-6 overflow-y-auto">
        {/* If Test Mode: Show Score Card */}
        {mode === 'test' && scoredQuestions && (
          <div className="glass-panel rounded-2xl p-6 text-center border border-[#d4a73b]/40">
            <span className="text-xs text-[#8faab0] block mb-1">النتيجة الإجمالية للاختبار</span>
            <div className="text-5xl font-extrabold text-[#d4a73b] my-2">
              {toArabicIndic(totalScore)}٪
            </div>
            <p className="text-xs text-[#8faab0]">
              {totalScore >= 90
                ? 'ما شاء الله! حفظ متين وراسخ في رواية ورش.'
                : totalScore >= 75
                ? 'جيد جداً، مع بعض المواضع التي احتاجت إعادة تثبيت.'
                : 'يُنصح بمراجعة المتشابهات ومواضع الفتح.'}
            </p>

            <div className="grid grid-cols-3 gap-2 mt-5 pt-4 border-t border-[#1f3f47] text-xs">
              <div className="bg-[#152d32] p-2.5 rounded-xl">
                <span className="text-[#2eb872] font-bold text-lg block">
                  {toArabicIndic(firstTimeCount)}
                </span>
                <span className="text-[#8faab0]">من أول مرة</span>
              </div>
              <div className="bg-[#152d32] p-2.5 rounded-xl">
                <span className="text-[#d4a73b] font-bold text-lg block">
                  {toArabicIndic(afterAidCount)}
                </span>
                <span className="text-[#8faab0]">بعد «أعد»</span>
              </div>
              <div className="bg-[#152d32] p-2.5 rounded-xl">
                <span className="text-[#e05252] font-bold text-lg block">
                  {toArabicIndic(afterFathCount)}
                </span>
                <span className="text-[#8faab0]">احتاج فتحاً</span>
              </div>
            </div>
          </div>
        )}

        {/* Breakdown of Test Questions */}
        {mode === 'test' && scoredQuestions && (
          <div className="glass-panel rounded-2xl p-5 border border-[#1f3f47] space-y-3">
            <h3 className="text-sm font-bold text-white mb-2">تفصيل المواضع والأسئلة:</h3>
            <div className="space-y-2">
              {scoredQuestions.map((q, idx) => (
                <div
                  key={q.id}
                  className="p-3 rounded-xl bg-[#0b1315]/70 border border-[#1f3f47] flex items-center justify-between text-xs"
                >
                  <div>
                    <div className="flex items-center gap-1.5 font-bold text-white mb-1">
                      <span>{toArabicIndic(idx + 1)}.</span>
                      <span>سورة {q.surahNameAr}</span>
                      <span className="text-[#8faab0] font-normal">
                        (الآية {toArabicIndic(q.ayahNo)})
                      </span>
                    </div>
                    <span className="text-[11px] text-[#8faab0]">{q.typeName}</span>
                  </div>

                  <div>
                    {q.userScoreStatus === 'first_time' ? (
                      <span className="px-2.5 py-1 rounded-lg bg-[#2eb872]/20 text-[#2eb872] font-bold text-[11px]">
                        متقن
                      </span>
                    ) : q.userScoreStatus === 'after_aid' ? (
                      <span className="px-2.5 py-1 rounded-lg bg-[#d4a73b]/20 text-[#d4a73b] font-bold text-[11px]">
                        بعد تنبيه
                      </span>
                    ) : (
                      <span className="px-2.5 py-1 rounded-lg bg-[#e05252]/20 text-[#e05252] font-bold text-[11px]">
                        بالفتح
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Model's Final Feedback Box */}
        {modelMistakesText && (
          <div className="glass-panel rounded-2xl p-5 border border-[#1f3f47] space-y-2">
            <h3 className="text-sm font-bold text-[#d4a73b]">ملاحظات المصحِّح الصوتي:</h3>
            <div className="p-3 rounded-xl bg-[#0b1315]/80 text-xs text-[#e6f0f2] whitespace-pre-wrap leading-relaxed font-sans">
              {modelMistakesText}
            </div>
          </div>
        )}
      </main>

      {/* Footer Action */}
      <footer className="pt-4 border-t border-[#1f3f47]">
        <button
          onClick={onNewSession}
          className="btn-primary w-full py-4 text-base font-bold rounded-2xl flex items-center justify-center gap-2 glow-gold"
        >
          <RotateCcw className="w-5 h-5" />
          <span>بَدْءُ جَلْسَةٍ جَدِيدَة</span>
        </button>
      </footer>
    </div>
  );
};
