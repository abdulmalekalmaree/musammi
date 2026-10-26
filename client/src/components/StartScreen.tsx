import React, { useState } from 'react';
import {
  BookOpen,
  Award,
  Sliders,
  History,
  Play,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
} from 'lucide-react';
import { SURAHS, SurahMeta } from '../services/quranData';
import { QuestionType } from '../services/testGenerator';
import { toArabicIndic } from '../utils/arabic';

interface Props {
  onStartRecitation: (surahNo: number, startAyah: number, rangeCount: number) => void;
  onStartTest: (options: {
    questionCount: number;
    scopeType: 'all' | 'juz' | 'surahs';
    selectedJuz?: number[];
    selectedSurahs?: number[];
    allowedTypes: QuestionType[];
  }) => void;
  onOpenSettings: () => void;
  onOpenHistory: () => void;
}

export const StartScreen: React.FC<Props> = ({
  onStartRecitation,
  onStartTest,
  onOpenSettings,
  onOpenHistory,
}) => {
  const [activeTab, setActiveTab] = useState<'recite' | 'test'>('recite');

  // Recitation mode state
  const [selectedSurahNo, setSelectedSurahNo] = useState<number>(1);
  const [startAyah, setStartAyah] = useState<number>(1);
  const [rangeOption, setRangeOption] = useState<'10' | '20' | 'full'>('20');

  // Test mode state
  const [testQuestionCount, setTestQuestionCount] = useState<number>(10);
  const [testScope, setTestScope] = useState<'all' | 'juz' | 'surahs'>('all');
  const [selectedJuz, setSelectedJuz] = useState<number>(1);
  const [selectedTestSurah, setSelectedTestSurah] = useState<number>(1);
  const [selectedTypes, setSelectedTypes] = useState<QuestionType[]>([
    'continue_ayah',
    'before_ayah',
    'juz_start',
    'mutashabihat',
    'where_is_this',
  ]);

  const currentSurah = SURAHS.find((s) => s.no === selectedSurahNo) || SURAHS[0];

  const handleSurahChange = (no: number) => {
    setSelectedSurahNo(no);
    setStartAyah(1);
  };

  const toggleType = (t: QuestionType) => {
    if (selectedTypes.includes(t)) {
      if (selectedTypes.length > 1) {
        setSelectedTypes(selectedTypes.filter((item) => item !== t));
      }
    } else {
      setSelectedTypes([...selectedTypes, t]);
    }
  };

  const handleRecitationStart = () => {
    const rangeCount =
      rangeOption === 'full'
        ? currentSurah.ayah_count - startAyah + 1
        : parseInt(rangeOption, 10);
    onStartRecitation(selectedSurahNo, startAyah, rangeCount);
  };

  const handleTestStart = () => {
    onStartTest({
      questionCount: testQuestionCount,
      scopeType: testScope,
      selectedJuz: testScope === 'juz' ? [selectedJuz] : undefined,
      selectedSurahs: testScope === 'surahs' ? [selectedTestSurah] : undefined,
      allowedTypes: selectedTypes,
    });
  };

  return (
    <div className="flex-1 flex flex-col max-w-2xl w-full mx-auto p-4 sm:p-6">
      {/* Header bar */}
      <header className="flex items-center justify-between py-4 border-b border-[#1f3f47]">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-[#152d32] border border-[#d4a73b]/40 flex items-center justify-center text-[#d4a73b]">
            <BookOpen className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-white tracking-wide">
              حِفْظُ وَرْش
            </h1>
            <p className="text-xs text-[#8faab0]">
              رواية ورش عن نافع من طريق الأزرق (المشهور بالمغرب)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={onOpenHistory}
            title="سجل الجلسات السابقة"
            className="p-2.5 rounded-xl bg-[#152d32] text-[#8faab0] hover:text-white hover:bg-[#1b383f] transition-colors"
          >
            <History className="w-5 h-5" />
          </button>
          <button
            onClick={onOpenSettings}
            title="الإعدادات الصوتية"
            className="p-2.5 rounded-xl bg-[#152d32] text-[#8faab0] hover:text-white hover:bg-[#1b383f] transition-colors"
          >
            <Sliders className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Mode switcher tabs */}
      <div className="flex p-1.5 mt-6 bg-[#0f2327] rounded-2xl border border-[#1f3f47]">
        <button
          onClick={() => setActiveTab('recite')}
          className={`flex-1 flex items-center justify-center gap-2 py-3 rounded-xl font-bold text-base transition-all ${
            activeTab === 'recite'
              ? 'bg-[#152d32] text-[#d4a73b] shadow-md border border-[#d4a73b]/30'
              : 'text-[#8faab0] hover:text-white'
          }`}
        >
          <BookOpen className="w-5 h-5" />
          تَسْمِيع
        </button>
        <button
          onClick={() => setActiveTab('test')}
          className={`flex-1 flex items-center justify-center gap-2 py-3 rounded-xl font-bold text-base transition-all ${
            activeTab === 'test'
              ? 'bg-[#152d32] text-[#d4a73b] shadow-md border border-[#d4a73b]/30'
              : 'text-[#8faab0] hover:text-white'
          }`}
        >
          <Award className="w-5 h-5" />
          اخْتِبَار كِبَارِ الحُفَّاظ
        </button>
      </div>

      {/* Recitation Tab Content */}
      {activeTab === 'recite' && (
        <div className="mt-6 flex-1 flex flex-col justify-between space-y-6">
          <div className="glass-panel rounded-2xl p-5 space-y-5">
            {/* Surah Picker */}
            <div>
              <label className="block text-sm font-semibold text-[#8faab0] mb-2">
                اختر السورة:
              </label>
              <select
                value={selectedSurahNo}
                onChange={(e) => handleSurahChange(parseInt(e.target.value, 10))}
                className="w-full bg-[#152d32] border border-[#1f3f47] rounded-xl px-4 py-3.5 text-base text-white outline-none focus:border-[#d4a73b]"
              >
                {SURAHS.map((s) => (
                  <option key={s.no} value={s.no}>
                    {toArabicIndic(s.no)}. سورة {s.name_ar} ({toArabicIndic(s.ayah_count)} آية — عدّ مدني)
                  </option>
                ))}
              </select>
            </div>

            {/* Starting Ayah Picker */}
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-semibold text-[#8faab0] mb-2">
                  ابدأ من الآية:
                </label>
                <select
                  value={startAyah}
                  onChange={(e) => setStartAyah(parseInt(e.target.value, 10))}
                  className="w-full bg-[#152d32] border border-[#1f3f47] rounded-xl px-4 py-3 text-base text-white outline-none focus:border-[#d4a73b]"
                >
                  {Array.from({ length: currentSurah.ayah_count }, (_, i) => i + 1).map((a) => (
                    <option key={a} value={a}>
                      الآية {toArabicIndic(a)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-semibold text-[#8faab0] mb-2">
                  المدى المستهدف:
                </label>
                <select
                  value={rangeOption}
                  onChange={(e) => setRangeOption(e.target.value as '10' | '20' | 'full')}
                  className="w-full bg-[#152d32] border border-[#1f3f47] rounded-xl px-4 py-3 text-base text-white outline-none focus:border-[#d4a73b]"
                >
                  <option value="10">١٠ آيات</option>
                  <option value="20">٢٠ آية</option>
                  <option value="full">إلى نهاية السورة</option>
                </select>
              </div>
            </div>

            {/* Note on divisions */}
            <div className="p-3.5 rounded-xl bg-[#0b1315]/70 border border-[#1f3f47] flex items-start gap-3 text-xs text-[#8faab0]">
              <AlertCircle className="w-4 h-4 text-[#d4a73b] shrink-0 mt-0.5" />
              <div>
                <span>
                  <strong>تقسيم ورش المعتمد:</strong> تتبع الآيات ترقيم المصحف المدني الخاص برواية ورش بمجمع الملك فهد. سيُنصت المستمع ويصحح بـ «أعد» عند أي خطأ في فرش الحروف أو الألفاظ.
                </span>
              </div>
            </div>
          </div>

          {/* Big Start Button */}
          <div className="pt-4">
            <button
              onClick={handleRecitationStart}
              className="btn-primary w-full text-lg font-bold py-4 rounded-2xl flex items-center justify-center gap-3 shadow-lg glow-gold"
            >
              <Play className="w-6 h-6 fill-current" />
              ابْدَأ التَّسْمِيع المباشر
            </button>
          </div>
        </div>
      )}

      {/* Test Tab Content */}
      {activeTab === 'test' && (
        <div className="mt-6 flex-1 flex flex-col justify-between space-y-6">
          <div className="glass-panel rounded-2xl p-5 space-y-5">
            {/* Scope */}
            <div>
              <label className="block text-sm font-semibold text-[#8faab0] mb-2">
                نطاق الاختبار:
              </label>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: 'all', label: 'المصحف كاملاً' },
                  { id: 'juz', label: 'جزء محدد' },
                  { id: 'surahs', label: 'سورة محددة' },
                ].map((s) => (
                  <button
                    key={s.id}
                    onClick={() => setTestScope(s.id as 'all' | 'juz' | 'surahs')}
                    className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold border transition-colors ${
                      testScope === s.id
                        ? 'bg-[#d4a73b] text-[#071518] border-[#d4a73b]'
                        : 'bg-[#152d32] text-[#8faab0] border-[#1f3f47] hover:text-white'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            {testScope === 'juz' && (
              <div>
                <label className="block text-sm font-semibold text-[#8faab0] mb-2">
                  اختر الجزء:
                </label>
                <select
                  value={selectedJuz}
                  onChange={(e) => setSelectedJuz(parseInt(e.target.value, 10))}
                  className="w-full bg-[#152d32] border border-[#1f3f47] rounded-xl px-4 py-3 text-white outline-none"
                >
                  {Array.from({ length: 30 }, (_, i) => i + 1).map((j) => (
                    <option key={j} value={j}>
                      الجزء {toArabicIndic(j)}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {testScope === 'surahs' && (
              <div>
                <label className="block text-sm font-semibold text-[#8faab0] mb-2">
                  اختر السورة:
                </label>
                <select
                  value={selectedTestSurah}
                  onChange={(e) => setSelectedTestSurah(parseInt(e.target.value, 10))}
                  className="w-full bg-[#152d32] border border-[#1f3f47] rounded-xl px-4 py-3 text-white outline-none"
                >
                  {SURAHS.map((s) => (
                    <option key={s.no} value={s.no}>
                      {toArabicIndic(s.no)}. سورة {s.name_ar}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Question count */}
            <div>
              <label className="block text-sm font-semibold text-[#8faab0] mb-2">
                عدد الأسئلة:
              </label>
              <div className="grid grid-cols-3 gap-2">
                {[5, 10, 15].map((cnt) => (
                  <button
                    key={cnt}
                    onClick={() => setTestQuestionCount(cnt)}
                    className={`py-2 rounded-xl text-sm font-bold border transition-colors ${
                      testQuestionCount === cnt
                        ? 'bg-[#152d32] text-[#d4a73b] border-[#d4a73b]'
                        : 'bg-[#0f2327] text-[#8faab0] border-[#1f3f47] hover:text-white'
                    }`}
                  >
                    {toArabicIndic(cnt)} أسئلة
                  </button>
                ))}
              </div>
            </div>

            {/* Question types selection */}
            <div>
              <label className="block text-sm font-semibold text-[#8faab0] mb-2">
                أنواع الأسئلة المختارة (عشوائية ومتباعدة):
              </label>
              <div className="space-y-2">
                {[
                  { id: 'continue_ayah', label: 'أكمل من بداية الآية (٣ آيات)' },
                  { id: 'before_ayah', label: 'اقرأ الآية السابقة لآية معروضة' },
                  { id: 'juz_start', label: 'اقرأ من بداية الجزء' },
                  { id: 'mutashabihat', label: 'المتشابهات (واصِل الآية دون خلط)' },
                  { id: 'where_is_this', label: 'أين هذا الموضع؟ (اذكر اسم السورة)' },
                ].map((t) => {
                  const isChecked = selectedTypes.includes(t.id as QuestionType);
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => toggleType(t.id as QuestionType)}
                      className={`w-full flex items-center justify-between p-3 rounded-xl border text-xs sm:text-sm text-right transition-colors ${
                        isChecked
                          ? 'bg-[#152d32] text-white border-[#d4a73b]/40'
                          : 'bg-[#0f2327] text-[#8faab0] border-[#1f3f47]'
                      }`}
                    >
                      <span>{t.label}</span>
                      <CheckCircle2
                        className={`w-4 h-4 ${
                          isChecked ? 'text-[#d4a73b]' : 'text-[#57757c]'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="pt-4">
            <button
              onClick={handleTestStart}
              className="btn-primary w-full text-lg font-bold py-4 rounded-2xl flex items-center justify-center gap-3 shadow-lg glow-gold"
            >
              <Award className="w-6 h-6" />
              تَوْلِيد وبَدْء الاخْتِبَار
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
