import React, { useState, useEffect } from 'react';
import { X, History, Trash2, Calendar, Award, BookOpen } from 'lucide-react';
import { toArabicIndic } from '../utils/arabic';

export interface SavedSession {
  id: string;
  date: string;
  mode: 'recite' | 'test';
  title: string;
  score?: number;
  mistakesCount: number;
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

export const HistoryModal: React.FC<Props> = ({ isOpen, onClose }) => {
  const [sessions, setSessions] = useState<SavedSession[]>([]);

  useEffect(() => {
    if (isOpen) {
      loadSessions();
    }
  }, [isOpen]);

  const loadSessions = () => {
    try {
      const raw = localStorage.getItem('hifz_warsh_sessions_history');
      if (raw) {
        setSessions(JSON.parse(raw));
      } else {
        setSessions([]);
      }
    } catch {
      setSessions([]);
    }
  };

  const handleClear = () => {
    if (window.confirm('هل تريد مسح سجل الجلسات السابقة كاملاً؟')) {
      localStorage.removeItem('hifz_warsh_sessions_history');
      setSessions([]);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
      <div className="glass-panel w-full max-w-md rounded-2xl p-6 shadow-2xl border border-[#1f3f47] text-[#e6f0f2] max-h-[85vh] flex flex-col">
        <div className="flex items-center justify-between pb-4 border-b border-[#1f3f47]">
          <div className="flex items-center gap-2">
            <History className="w-5 h-5 text-[#d4a73b]" />
            <h3 className="text-lg font-bold">سجل الجلسات السابقة</h3>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-[#8faab0] hover:text-white hover:bg-[#152d32]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto my-4 space-y-3">
          {sessions.length === 0 ? (
            <div className="text-center py-10 text-[#57757c] text-sm">
              <Calendar className="w-10 h-10 mx-auto mb-2 opacity-40" />
              <p>لا توجد جلسات محفوظة بعد</p>
            </div>
          ) : (
            sessions.map((s) => (
              <div
                key={s.id}
                className="p-3.5 rounded-xl bg-[#0b1315]/80 border border-[#1f3f47] flex items-center justify-between text-xs"
              >
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-[#152d32] text-[#d4a73b]">
                    {s.mode === 'test' ? <Award className="w-4 h-4" /> : <BookOpen className="w-4 h-4" />}
                  </div>
                  <div>
                    <span className="font-bold text-white block">{s.title}</span>
                    <span className="text-[11px] text-[#8faab0]">{s.date}</span>
                  </div>
                </div>

                {s.score !== undefined ? (
                  <div className="text-left font-bold text-sm text-[#d4a73b]">
                    {toArabicIndic(s.score)}٪
                  </div>
                ) : (
                  <div className="text-left text-[#8faab0]">
                    {toArabicIndic(s.mistakesCount)} أخطاء
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        {sessions.length > 0 && (
          <div className="pt-3 border-t border-[#1f3f47] flex justify-between items-center">
            <button
              onClick={handleClear}
              className="text-xs text-[#e05252] hover:underline flex items-center gap-1"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>مسح السجل</span>
            </button>
            <button onClick={onClose} className="btn-secondary py-2 px-4 text-xs font-bold">
              إغلاق
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
