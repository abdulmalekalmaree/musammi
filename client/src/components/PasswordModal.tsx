import React, { useState } from 'react';
import { Lock, KeyRound } from 'lucide-react';

interface Props {
  isOpen: boolean;
  onSuccess: (password: string) => void;
}

export const PasswordModal: React.FC<Props> = ({ isOpen, onSuccess }) => {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password.trim()) return;

    setLoading(true);
    setError('');

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: password.trim() }),
      });

      const data = await res.json();
      if (res.ok && data.ok) {
        localStorage.setItem('hifz_warsh_auth_token', data.token);
        onSuccess(password.trim());
      } else {
        setError(data.error || 'كلمة المرور غير صحيحة');
      }
    } catch {
      setError('تعذر الاتصال بالخادم للتحقق من كلمة المرور');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
      <div className="glass-panel w-full max-w-sm rounded-2xl p-6 shadow-2xl border border-[#1f3f47] text-[#e6f0f2]">
        <div className="flex flex-col items-center text-center mb-6">
          <div className="w-14 h-14 rounded-2xl bg-[#152d32] border border-[#d4a73b]/40 flex items-center justify-center text-[#d4a73b] mb-3">
            <Lock className="w-7 h-7" />
          </div>
          <h3 className="text-xl font-bold">تطبيق حِفْظُ وَرْش</h3>
          <p className="text-xs text-[#8faab0] mt-1">
            أدخل كلمة مرور التطبيق لبدء جلسة الاستماع المباشر
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <div className="relative">
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="كلمة المرور..."
                autoFocus
                className="w-full bg-[#152d32] border border-[#1f3f47] rounded-xl px-4 py-3 text-center text-lg text-white outline-none focus:border-[#d4a73b] placeholder-[#57757c]"
              />
              <KeyRound className="w-5 h-5 text-[#8faab0] absolute top-3.5 right-3.5 pointer-events-none" />
            </div>
            {error && <p className="text-xs text-[#e05252] mt-2 text-center">{error}</p>}
          </div>

          <button
            type="submit"
            disabled={loading}
            className="btn-primary w-full text-base font-bold"
          >
            {loading ? 'جارٍ التحقق...' : 'دخول'}
          </button>
        </form>
      </div>
    </div>
  );
};
