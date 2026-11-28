import React, { useEffect, useState } from 'react';
import { Shield, ShieldCheck, Trash2, UserPlus, Users, X } from 'lucide-react';
import type { AuthSession, UserAccount, UserRole } from '../types/auth';
import {
  adminCreateUser,
  adminDeleteUser,
  adminUpdateUserRole,
  ensureSeedUsers,
} from '../utils/auth';

interface UserManagementModalProps {
  isOpen: boolean;
  currentSession: AuthSession | null;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

export const UserManagementModal: React.FC<UserManagementModalProps> = ({
  isOpen,
  currentSession,
  onClose,
  onNotify,
}) => {
  const [users, setUsers] = useState<UserAccount[]>([]);
  const [error, setError] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newFullName, setNewFullName] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('member');

  useEffect(() => {
    if (isOpen) {
      setError('');
      ensureSeedUsers().then(setUsers);
    }
  }, [isOpen]);

  if (!isOpen || currentSession?.role !== 'admin') return null;

  const handleRoleToggle = async (u: UserAccount) => {
    const nextRole: UserRole = u.role === 'admin' ? 'member' : 'admin';
    setError('');
    try {
      const updated = await adminUpdateUserRole(currentSession, u.id, nextRole);
      setUsers(updated);
      onNotify(
        `Đã đổi quyền "${u.username}" thành ${
          nextRole === 'admin' ? 'Admin (Toàn quyền)' : 'Thành viên (Chỉ xem)'
        }.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi cập nhật phân quyền.');
    }
  };

  const handleDelete = async (u: UserAccount) => {
    if (!window.confirm(`Xác nhận xóa tài khoản "${u.username}"?`)) return;
    setError('');
    try {
      const updated = await adminDeleteUser(currentSession, u.id);
      setUsers(updated);
      onNotify(`Đã xóa tài khoản "${u.username}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xóa tài khoản.');
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const updated = await adminCreateUser(currentSession, {
        username: newUsername,
        fullName: newFullName,
        password: newPassword,
        role: newRole,
      });
      setUsers(updated);
      setNewUsername('');
      setNewFullName('');
      setNewPassword('');
      setNewRole('member');
      onNotify('Đã tạo tài khoản mới thành công.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tạo tài khoản.');
    }
  };

  return (
    <div className="no-print fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
      <div className="bg-[#FFFDF8] border-2 border-[#C9932B] rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="bg-gradient-to-r from-[#5B0F0F] to-[#8B1E1E] text-[#FDE68A] px-5 py-3.5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5" />
            <h3 className="font-bold text-base">
              Quản Lý Tài Khoản & Phân Quyền (Admin)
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

        <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
          {error && (
            <div className="p-2.5 rounded-lg bg-red-50 border border-red-300 text-red-700 font-semibold">
              {error}
            </div>
          )}

          {/* Create User Form */}
          <form
            onSubmit={handleCreate}
            className="p-3.5 rounded-xl bg-[#FAF5E8] border border-[#E2D4BA] space-y-2.5"
          >
            <div className="font-bold text-[#8B1E1E] flex items-center gap-1.5">
              <UserPlus className="w-4 h-4" />
              <span>Cấp tài khoản mới</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                required
                value={newUsername}
                onChange={(e) => setNewUsername(e.target.value)}
                placeholder="Tên đăng nhập *"
                className="px-2.5 py-1.5 bg-white border border-[#D4C3A3] rounded-lg"
              />
              <input
                type="text"
                required
                value={newFullName}
                onChange={(e) => setNewFullName(e.target.value)}
                placeholder="Họ và tên *"
                className="px-2.5 py-1.5 bg-white border border-[#D4C3A3] rounded-lg"
              />
              <input
                type="password"
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Mật khẩu (>= 6 ký tự) *"
                className="px-2.5 py-1.5 bg-white border border-[#D4C3A3] rounded-lg"
              />
              <select
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as UserRole)}
                className="px-2.5 py-1.5 bg-white border border-[#D4C3A3] rounded-lg"
              >
                <option value="member">Thành viên (Chỉ xem)</option>
                <option value="admin">Admin (Toàn quyền chỉnh sửa)</option>
              </select>
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                className="px-3.5 py-1.5 rounded-lg bg-[#8B1E1E] hover:bg-[#681212] text-[#FEF3C7] font-semibold cursor-pointer"
              >
                + Tạo tài khoản
              </button>
            </div>
          </form>

          {/* Users Table */}
          <div className="space-y-2">
            <h4 className="font-bold text-[#8B1E1E] uppercase tracking-wider text-[11px]">
              Danh sách tài khoản ({users.length})
            </h4>
            <div className="border border-[#E2D4BA] rounded-xl overflow-hidden divide-y divide-[#EFE5D0] bg-white">
              {users.map((u) => {
                const isSelf = u.id === currentSession?.userId;
                return (
                  <div
                    key={u.id}
                    className="p-3 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-sm text-[#2C1E16]">
                          {u.fullName}
                        </span>
                        <span className="text-[11px] text-[#7A6855]">
                          @{u.username}
                        </span>
                        {isSelf && (
                          <span className="px-1.5 py-0.2 rounded bg-[#EFE6D5] text-[#5C4938] text-[10px] font-semibold">
                            Đang đăng nhập
                          </span>
                        )}
                      </div>
                      <div className="mt-1">
                        {u.role === 'admin' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FEF3C7] text-[#8B1E1E] border border-[#C9932B]/50 text-[10.5px] font-bold">
                            <ShieldCheck className="w-3 h-3" />
                            Admin (Toàn quyền chỉnh sửa)
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#F3F4F6] text-[#374151] border border-gray-300 text-[10.5px] font-semibold">
                            <Shield className="w-3 h-3" />
                            Thành viên (Chỉ xem)
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleRoleToggle(u)}
                        className="px-2.5 py-1.5 rounded-lg border border-[#D4C3A3] bg-[#FAF5E8] hover:bg-[#F3E6CC] text-[#4A3328] font-semibold cursor-pointer"
                      >
                        {u.role === 'admin' ? 'Hạ xuống Chỉ xem' : 'Cấp quyền Admin'}
                      </button>
                      {!isSelf && (
                        <button
                          type="button"
                          onClick={() => handleDelete(u)}
                          className="p-1.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 cursor-pointer"
                          title="Xóa tài khoản"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
