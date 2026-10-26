import React from 'react';
import { X, Sliders, Volume2, ShieldCheck, Camera, Mic } from 'lucide-react';
import { LiveSessionSettings } from '../services/liveSession';
import { toArabicIndic } from '../utils/arabic';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  settings: LiveSessionSettings;
  onUpdateSettings: (newSettings: LiveSessionSettings) => void;
}

export const SettingsModal: React.FC<Props> = ({
  isOpen,
  onClose,
  settings,
  onUpdateSettings,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
      <div className="glass-panel w-full max-w-md rounded-2xl p-6 shadow-2xl border border-[#1f3f47] text-[#e6f0f2] max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-4 border-b border-[#1f3f47]">
          <div className="flex items-center gap-2">
            <Sliders className="w-5 h-5 text-[#d4a73b]" />
            <h3 className="text-lg font-bold">إعدادات جلسة الاستماع المباشر</h3>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-[#8faab0] hover:text-white hover:bg-[#152d32]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-5 space-y-6 text-sm">
          {/* Window size */}
          <div>
            <div className="flex justify-between items-center mb-2">
              <label className="font-semibold flex items-center gap-2">
                <Mic className="w-4 h-4 text-[#d4a73b]" />
                نافذة تقييم التلاوة (المقاطعة المباشرة):
              </label>
              <span className="text-[#d4a73b] font-bold">
                {toArabicIndic(settings.windowSec)} ثوانٍ
              </span>
            </div>
            <input
              type="range"
              min="1"
              max="4"
              step="0.5"
              value={settings.windowSec}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  windowSec: parseFloat(e.target.value),
                })
              }
              className="w-full accent-[#d4a73b] cursor-pointer"
            />
            <p className="text-xs text-[#8faab0] mt-1">
              إرسال إشارة تقييم كل فترة قصيرة لكي يقول النموذج «أعد» فوراً أثناء مواصلة القراءة.
            </p>
          </div>

          {/* Barge-in */}
          <div className="flex items-start justify-between gap-3 pt-2 border-t border-[#1f3f47]">
            <div>
              <span className="font-semibold block">سماع تنبيه «أعد» فوق صوت القراءة</span>
              <p className="text-xs text-[#8faab0] mt-0.5">
                تعطيل قطع صوت النموذج بالصوت المستمر، بحيث يُسمع صوت «أعد» فوراً أثناء مواصلتك التلاوة.
              </p>
            </div>
            <input
              type="checkbox"
              checked={!settings.enableClientBargeIn}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  enableClientBargeIn: !e.target.checked,
                })
              }
              className="w-5 h-5 mt-1 accent-[#d4a73b] cursor-pointer"
            />
          </div>

          {/* Local fallback */}
          <div className="flex items-start justify-between gap-3 pt-2 border-t border-[#1f3f47]">
            <div>
              <span className="font-semibold block flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#2eb872]" />
                المُطابق المحلي الفوري (Zero Latency)
              </span>
              <p className="text-xs text-[#8faab0] mt-0.5">
                تطابق فوري لكلمات التفريغ النصي مع نص ورش المعتمد ونطق «أعد» محلياً بدون تأخير الشبكة.
              </p>
            </div>
            <input
              type="checkbox"
              checked={settings.enableLocalFallback}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  enableLocalFallback: e.target.checked,
                })
              }
              className="w-5 h-5 mt-1 accent-[#d4a73b] cursor-pointer"
            />
          </div>

          {/* Voice selection */}
          <div className="pt-2 border-t border-[#1f3f47]">
            <label className="font-semibold flex items-center gap-2 mb-2">
              <Volume2 className="w-4 h-4 text-[#d4a73b]" />
              صوت النموذج:
            </label>
            <select
              value={settings.voiceName}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  voiceName: e.target.value,
                })
              }
              className="w-full bg-[#152d32] border border-[#1f3f47] rounded-xl px-3 py-2 text-white outline-none focus:border-[#d4a73b]"
            >
              <option value="Puck">Puck (هادئ وواضح)</option>
              <option value="Fenrir">Fenrir (وقور ومنخفض)</option>
              <option value="Aoede">Aoede (نقي ومتزن)</option>
              <option value="Charon">Charon (عميق ورزين)</option>
            </select>
          </div>
        </div>

        <div className="mt-6 pt-4 border-t border-[#1f3f47] flex justify-end">
          <button onClick={onClose} className="btn-primary w-full py-2.5">
            حفظ الإعدادات
          </button>
        </div>
      </div>
    </div>
  );
};
