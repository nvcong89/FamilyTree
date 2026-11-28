import React, { useState } from 'react';
import { KeyRound, LogIn, ShieldCheck, X } from 'lucide-react';
import type { AuthSession } from '../types/auth';
import { changeOwnPassword, loginUser } from '../utils/auth';

export type AuthModalTab = 'login' | 'password';

interface AuthModalProps {
  isOpen: boolean;
  initialTab?: AuthModalTab;
  currentSession: AuthSession | null;
  onClose: () => void;
  onSuccess: (session: AuthSession | null, message: string) => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  initialTab = 'login',
  currentSession,
  onClose,
  onSuccess,
}) => {
  const [tab, setTab] = useState<AuthModalTab>(initialTab);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  React.useEffect(() => {
    if (isOpen) {
      setTab(initialTab);
      setError('');
      setPassword('');
      setConfirmPassword('');
      setCurrentPassword('');
    }
  }, [isOpen, initialTab]);

  if (!isOpen) return null;

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const session = await loginUser(username, password);
      onSuccess(
        session,
        `Đăng nhập thành công (${session.fullName} — ${
          session.role === 'admin' ? 'Admin' : 'Chỉ xem'
        }).`
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Đăng nhập thất bại.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (password !== confirmPassword) {
      setError('Mật khẩu mới xác nhận không khớp.');
      return;
    }
    setSubmitting(true);
    try {
      await changeOwnPassword(currentSession, currentPassword, password);
      onSuccess(currentSession, 'Đã đổi mật khẩu thành công.');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể đổi mật khẩu.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="no-print fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-[#FFFDF8] border-2 border-[#C9932B] rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
        {/* Header */}
        <div className="bg-gradient-to-r from-[#5B0F0F] to-[#8B1E1E] text-[#FDE68A] px-5 py-3.5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5" />
            <h3 className="font-bold text-base">
              {tab === 'login' ? 'Đăng nhập Quản trị (Admin)' : 'Đổi mật khẩu'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-white/15 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 text-xs space-y-4">
          {error && (
            <div className="p-2.5 rounded-lg bg-red-50 border border-red-300 text-red-700 font-semibold">
              {error}
            </div>
          )}

          {tab === 'login' && (
            <form onSubmit={handleLogin} className="space-y-3">
              <div>
                <label className="block font-bold text-[#8B1E1E] mb-1">
                  Tên đăng nhập
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Nhập tên đăng nhập Admin"
                  className="w-full px-3 py-2 bg-white border border-[#D4C3A3] rounded-lg focus:outline-none focus:border-[#8B1E1E]"
                />
              </div>
              <div>
                <label className="block font-bold text-[#8B1E1E] mb-1">
                  Mật khẩu
                </label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Nhập mật khẩu"
                  className="w-full px-3 py-2 bg-white border border-[#D4C3A3] rounded-lg focus:outline-none focus:border-[#8B1E1E]"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 rounded-xl bg-[#8B1E1E] hover:bg-[#681212] text-[#FEF3C7] font-bold flex items-center justify-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-60"
              >
                <LogIn className="w-4 h-4" />
                <span>{submitting ? 'Đang kiểm tra...' : 'Đăng nhập'}</span>
              </button>
            </form>
          )}

          {tab === 'password' && currentSession && (
            <form onSubmit={handleChangePassword} className="space-y-3">
              <div className="p-2.5 rounded-lg bg-[#FAF5E8] border border-[#E2D4BA]">
                Tài khoản: <strong>{currentSession.username}</strong> (
                {currentSession.fullName})
              </div>
              <div>
                <label className="block font-bold text-[#8B1E1E] mb-1">
                  Mật khẩu hiện tại *
                </label>
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-[#D4C3A3] rounded-lg"
                />
              </div>
              <div>
                <label className="block font-bold text-[#8B1E1E] mb-1">
                  Mật khẩu mới * (tối thiểu 6 ký tự)
                </label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-[#D4C3A3] rounded-lg"
                />
              </div>
              <div>
                <label className="block font-bold text-[#8B1E1E] mb-1">
                  Xác nhận mật khẩu mới *
                </label>
                <input
                  type="password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-[#D4C3A3] rounded-lg"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 rounded-xl bg-[#8B1E1E] hover:bg-[#681212] text-[#FEF3C7] font-bold flex items-center justify-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-60"
              >
                <KeyRound className="w-4 h-4" />
                <span>{submitting ? 'Đang lưu...' : 'Cập nhật mật khẩu'}</span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
