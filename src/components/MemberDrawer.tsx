import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BookText,
  Briefcase,
  Calendar,
  Crosshair,
  Edit3,
  Focus,
  Heart,
  Home,
  Lock,
  MapPin,
  Plus,
  Trash2,
  User,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { FamilyMember, LineageType } from '../types/family';
import {
  computeMemberAgeLabel,
  getGenerationLabel,
  getNextLunarAnniversary,
} from '../utils/lunar';

export type DrawerFormAction =
  | { type: 'edit'; memberId: string }
  | { type: 'add-child'; parentId: string }
  | { type: 'add-spouse'; memberId: string }
  | { type: 'add-parent'; childId: string };

interface MemberDrawerProps {
  member: FamilyMember | null;
  allMembers: FamilyMember[];
  isAdmin: boolean;
  onRequestAdminLogin: () => void;
  onClose: () => void;
  onSelectMember: (memberId: string) => void;
  onFocusMemberOnTree: (memberId: string) => void;
  onOpenFocusPedigree: (memberId: string) => void;
  onTriggerAction: (action: DrawerFormAction) => void;
  onDeleteMember: (memberId: string) => void;
  onOpenRelationshipWith: (memberId: string) => void;
}

const LINEAGE_BADGE: Record<LineageType, { label: string; cls: string }> = {
  tien_to: {
    label: 'Tiền Tổ',
    cls: 'bg-[#FEF3C7] text-[#92400E] border-[#F59E0B]/40',
  },
  dinh_nam: {
    label: 'Đinh nam',
    cls: 'bg-[#E6EFF5] text-[#1E3A5F] border-[#2B4C65]/30',
  },
  nu_toc: {
    label: 'Nữ tộc',
    cls: 'bg-[#FCE7F3] text-[#9D174D] border-[#9B3D4C]/30',
  },
  dau: {
    label: 'Con dâu',
    cls: 'bg-[#F3E8FF] text-[#6B21A8] border-[#9333EA]/25',
  },
  re: {
    label: 'Con rể',
    cls: 'bg-[#E0E7FF] text-[#3730A3] border-[#4F46E5]/25',
  },
  ngoai_toc: {
    label: 'Ngoại tộc',
    cls: 'bg-[#F3F4F6] text-[#374151] border-[#9CA3AF]/40',
  },
};

export const MemberDrawer: React.FC<MemberDrawerProps> = ({
  member,
  allMembers,
  isAdmin,
  onRequestAdminLogin,
  onClose,
  onSelectMember,
  onFocusMemberOnTree,
  onOpenFocusPedigree,
  onTriggerAction,
  onDeleteMember,
  onOpenRelationshipWith,
}) => {
  const [activeTab, setActiveTab] = useState<'info' | 'actions' | 'relations'>('info');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const memberMap = useMemo(
    () => new Map(allMembers.map((m) => [m.id, m])),
    [allMembers]
  );

  const relations = useMemo(() => {
    if (!member) {
      return {
        father: null as FamilyMember | null,
        mother: null as FamilyMember | null,
        siblings: [] as FamilyMember[],
        children: [] as FamilyMember[],
      };
    }

    const father = member.fatherId ? memberMap.get(member.fatherId) || null : null;
    const mother = member.motherId ? memberMap.get(member.motherId) || null : null;
    const primaryParent = member.parentId ? memberMap.get(member.parentId) || null : null;

    const children = allMembers
      .filter(
        (m) =>
          m.parentId === member.id ||
          m.fatherId === member.id ||
          m.motherId === member.id
      )
      .sort((a, b) => a.childOrder - b.childOrder);

    const siblings = allMembers
      .filter((m) => {
        if (m.id === member.id) return false;
        if (member.parentId && m.parentId === member.parentId) return true;
        if (member.fatherId && m.fatherId === member.fatherId) return true;
        return false;
      })
      .sort((a, b) => a.childOrder - b.childOrder);

    return {
      father: father || (primaryParent?.gender === 'male' ? primaryParent : null),
      mother: mother || (primaryParent?.gender === 'female' ? primaryParent : null),
      siblings,
      children,
    };
  }, [member, allMembers, memberMap]);

  if (!member) return null;

  const ageLabel = computeMemberAgeLabel(member);
  const nextGio = !member.isAlive
    ? getNextLunarAnniversary(member.deathDateLunar)
    : null;
  const badge = member.lineageType ? LINEAGE_BADGE[member.lineageType] : null;

  const hasParent = Boolean(member.parentId || member.fatherId || member.motherId);

  return (
    <aside className="no-print w-full sm:w-[410px] shrink-0 bg-[#FFFDF8] border-l-2 border-[#C9932B] shadow-2xl flex flex-col h-full z-25 overflow-hidden">
      {/* Drawer Header */}
      <div className="bg-gradient-to-r from-[#681212] to-[#8B1E1E] text-[#FEF3C7] px-4 py-3.5 flex items-start justify-between gap-2 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-12 h-12 rounded-full border-2 border-[#FDE68A]/70 bg-[#4A0D0D] flex items-center justify-center overflow-hidden shrink-0">
            {member.avatar ? (
              <img
                src={member.avatar}
                alt={member.fullName}
                className="w-full h-full object-cover"
              />
            ) : (
              <User className="w-6 h-6 text-[#FDE68A]" />
            )}
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-bold text-[#FDE68A] leading-snug truncate">
              {member.fullName}
            </h2>
            <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[11px] text-[#FDE68A]/90">
              <span>{getGenerationLabel(member.generation)}</span>
              {member.branch && <span>• {member.branch}</span>}
              {badge && (
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[10px] font-semibold border ${badge.cls}`}
                >
                  {badge.label}
                </span>
              )}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setConfirmDelete(false);
            onClose();
          }}
          className="p-1 rounded-lg hover:bg-white/15 text-[#FDE68A] cursor-pointer"
          aria-label="Đóng"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* 3 Navigation Tabs */}
      <div className="grid grid-cols-3 bg-[#F6EDDA] border-b border-[#DFCFAF] text-xs font-semibold shrink-0">
        <button
          type="button"
          onClick={() => setActiveTab('info')}
          className={`py-2.5 px-2 text-center border-b-2 transition-colors cursor-pointer ${
            activeTab === 'info'
              ? 'border-[#8B1E1E] text-[#8B1E1E] bg-[#FFFDF8]'
              : 'border-transparent text-[#6B5B4D] hover:text-[#2C1E16]'
          }`}
        >
          Thông tin & Tiểu sử
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('actions')}
          className={`py-2.5 px-2 text-center border-b-2 transition-colors cursor-pointer ${
            activeTab === 'actions'
              ? 'border-[#8B1E1E] text-[#8B1E1E] bg-[#FFFDF8]'
              : 'border-transparent text-[#6B5B4D] hover:text-[#2C1E16]'
          }`}
        >
          Thao tác nhanh
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('relations')}
          className={`py-2.5 px-2 text-center border-b-2 transition-colors cursor-pointer ${
            activeTab === 'relations'
              ? 'border-[#8B1E1E] text-[#8B1E1E] bg-[#FFFDF8]'
              : 'border-transparent text-[#6B5B4D] hover:text-[#2C1E16]'
          }`}
        >
          Quan hệ ({relations.children.length + member.spouses.length})
        </button>
      </div>

      {/* Tab Content */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 text-sm">
        {activeTab === 'info' && (
          <>
            {/* Living / Memorial Banner */}
            <div
              className={`rounded-xl p-3 border flex items-center justify-between gap-2 ${
                member.isAlive
                  ? 'bg-[#F0F7F4] border-[#B7DBC8] text-[#1E563B]'
                  : 'bg-[#F3ECE0] border-[#D4C3A3] text-[#4A3328]'
              }`}
            >
              <div>
                <div className="text-xs font-bold uppercase tracking-wide">
                  {member.isAlive ? 'Còn sống' : 'Đã khuất (Tiên linh)'}
                </div>
                {ageLabel && (
                  <div className="text-sm font-semibold mt-0.5">{ageLabel}</div>
                )}
              </div>
              <button
                type="button"
                onClick={() => onFocusMemberOnTree(member.id)}
                className="px-2.5 py-1.5 rounded-lg bg-white/80 hover:bg-white border border-black/10 text-xs font-semibold text-[#8B1E1E] flex items-center gap-1 cursor-pointer"
                title="Đưa camera tới thẻ này trên cây"
              >
                <Crosshair className="w-3.5 h-3.5" />
                <span>Định vị</span>
              </button>
            </div>

            {nextGio && (
              <div className="rounded-xl p-3 bg-[#FFF8EB] border border-[#E6B84C]/50 text-xs space-y-1">
                <div className="font-bold text-[#8B1E1E]">
                  Ngày Giỗ sắp tới: {nextGio.lunarFormatted}
                </div>
                <div className="text-[#5C4938]">
                  Dương lịch năm nay: <strong>{nextGio.solarDateFormatted}</strong>{' '}
                  ({nextGio.isToday ? 'Chính ngày hôm nay' : `Còn ${nextGio.daysRemaining} ngày`})
                </div>
              </div>
            )}

            {/* Key Details */}
            <div className="space-y-2.5 text-[13px]">
              {member.otherName && (
                <div className="flex items-start gap-2.5">
                  <Award className="w-4 h-4 text-[#B8860B] shrink-0 mt-0.5" />
                  <div>
                    <span className="text-[#7A6855] text-xs block">
                      Tên tự / Tên hiệu / Tên khác
                    </span>
                    <span className="font-semibold text-[#2C1E16]">
                      {member.otherName}
                    </span>
                  </div>
                </div>
              )}

              <div className="flex items-start gap-2.5">
                <User className="w-4 h-4 text-[#8B1E1E] shrink-0 mt-0.5" />
                <div>
                  <span className="text-[#7A6855] text-xs block">
                    Giới tính & Thứ tự con
                  </span>
                  <span className="font-medium">
                    {member.gender === 'male' ? 'Nam' : 'Nữ'} • Con thứ{' '}
                    {member.childOrder}
                  </span>
                </div>
              </div>

              {(member.birthDateSolar || member.birthDateLunar) && (
                <div className="flex items-start gap-2.5">
                  <Calendar className="w-4 h-4 text-[#2B4C65] shrink-0 mt-0.5" />
                  <div>
                    <span className="text-[#7A6855] text-xs block">Ngày sinh</span>
                    {member.birthDateSolar && (
                      <div>Dương lịch: {member.birthDateSolar}</div>
                    )}
                    {member.birthDateLunar && (
                      <div className="text-[#6B5B4D] text-xs">
                        Âm lịch: {member.birthDateLunar}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {(!member.isAlive || member.deathDateSolar || member.deathDateLunar) && (
                <div className="flex items-start gap-2.5">
                  <Calendar className="w-4 h-4 text-[#5C5346] shrink-0 mt-0.5" />
                  <div>
                    <span className="text-[#7A6855] text-xs block">
                      Ngày mất (Giỗ)
                    </span>
                    {member.deathDateLunar && (
                      <div className="font-semibold text-[#8B1E1E]">
                        Âm lịch: {member.deathDateLunar}
                      </div>
                    )}
                    {member.deathDateSolar && (
                      <div className="text-xs text-[#6B5B4D]">
                        Dương lịch: {member.deathDateSolar}
                      </div>
                    )}
                    {!member.deathDateLunar && !member.deathDateSolar && (
                      <div className="text-xs italic text-[#7A6855]">
                        Chưa rõ ngày cụ thể
                      </div>
                    )}
                  </div>
                </div>
              )}

              {member.birthPlace && (
                <div className="flex items-start gap-2.5">
                  <Home className="w-4 h-4 text-[#8B1E1E] shrink-0 mt-0.5" />
                  <div>
                    <span className="text-[#7A6855] text-xs block">Quê quán</span>
                    <span>{member.birthPlace}</span>
                  </div>
                </div>
              )}

              {member.burialPlace && (
                <div className="flex items-start gap-2.5">
                  <MapPin className="w-4 h-4 text-[#5C5346] shrink-0 mt-0.5" />
                  <div>
                    <span className="text-[#7A6855] text-xs block">Nơi an nghỉ</span>
                    <span>{member.burialPlace}</span>
                  </div>
                </div>
              )}

              {member.occupation && (
                <div className="flex items-start gap-2.5">
                  <Briefcase className="w-4 h-4 text-[#B8860B] shrink-0 mt-0.5" />
                  <div>
                    <span className="text-[#7A6855] text-xs block">
                      Chức vụ / Vai trò / Nghề nghiệp
                    </span>
                    <span className="font-medium">{member.occupation}</span>
                  </div>
                </div>
              )}

              {member.hoSo && member.hoSo.length > 0 && (
                <div className="text-xs text-[#6B5B4D] bg-[#F7EFE0] px-3 py-2 rounded-lg border border-[#E5D7BC]">
                  Sổ Gia Phả 2020 — <strong>Hộ số: {member.hoSo.join(', ')}</strong>
                </div>
              )}

              {member.biography && (
                <div className="pt-2 border-t border-[#EAE0CC]">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[#8B1E1E] mb-1">
                    <BookText className="w-3.5 h-3.5" />
                    <span>Tiểu sử, công đức & ghi chú</span>
                  </div>
                  <p className="text-[13px] leading-relaxed text-[#3E2723] whitespace-pre-line bg-[#FAF5E8] p-3 rounded-xl border border-[#E7DAC0]">
                    {member.biography}
                  </p>
                </div>
              )}

              {member.sourceImages && member.sourceImages.length > 0 && (
                <div className="text-xs text-[#7A6855] pt-1">
                  <span className="font-semibold">Tư liệu gốc:</span>{' '}
                  {member.sourceImages.join(', ')}
                </div>
              )}
            </div>
          </>
        )}

        {activeTab === 'actions' && (
          <div className="space-y-3">
            {/* Read-only exploration tools available to all visitors & members */}
            <div className="space-y-2">
              <p className="text-xs font-semibold text-[#6B5B4D]">
                Điều hướng & Tra cứu nhanh:
              </p>

              <button
                type="button"
                onClick={() => onFocusMemberOnTree(member.id)}
                className="w-full py-2.5 px-3.5 rounded-xl bg-white hover:bg-[#FAF0DC] border border-[#CBBBA0] text-[#2C1E16] font-semibold text-xs flex items-center gap-2 transition-colors cursor-pointer"
              >
                <Crosshair className="w-4 h-4 text-[#2B4C65]" />
                <span>Định vị trên Sơ đồ cây</span>
              </button>

              <button
                type="button"
                onClick={() => onOpenFocusPedigree(member.id)}
                className="w-full py-2.5 px-3.5 rounded-xl bg-white hover:bg-[#FAF0DC] border border-[#CBBBA0] text-[#2C1E16] font-semibold text-xs flex items-center gap-2 transition-colors cursor-pointer"
              >
                <Focus className="w-4 h-4 text-[#8B1E1E]" />
                <span>Xem Phả hệ tập trung quanh người này</span>
              </button>

              <button
                type="button"
                onClick={() => onOpenRelationshipWith(member.id)}
                className="w-full py-2.5 px-3.5 rounded-xl bg-white hover:bg-[#FAF0DC] border border-[#CBBBA0] text-[#2C1E16] font-semibold text-xs flex items-center gap-2 transition-colors cursor-pointer"
              >
                <Users className="w-4 h-4 text-[#B8860B]" />
                <span>Tra cứu vai vế với thành viên khác</span>
              </button>
            </div>

            {!isAdmin && (
              <div className="pt-3 border-t border-[#EAE0CC]">
                <div className="p-3 rounded-xl bg-[#FAF5E8] border border-[#E2D4BA] text-xs text-[#6B5B4D] space-y-2">
                  <div className="flex items-center gap-1.5 font-semibold text-[#8B1E1E]">
                    <Lock className="w-3.5 h-3.5 shrink-0" />
                    <span>Quyền chỉnh sửa dành riêng cho Admin</span>
                  </div>
                  <p className="text-[11.5px] leading-relaxed">
                    Khách và Thành viên có thể xem toàn bộ thông tin, nhưng chỉ
                    tài khoản <strong>Admin</strong> mới được thêm, sửa hoặc xóa.
                  </p>
                  <button
                    type="button"
                    onClick={onRequestAdminLogin}
                    className="px-3 py-1.5 rounded-lg bg-[#8B1E1E] hover:bg-[#681212] text-[#FEF3C7] text-[11.5px] font-semibold cursor-pointer"
                  >
                    Đăng nhập Admin để chỉnh sửa
                  </button>
                </div>
              </div>
            )}

            {isAdmin && (
              <div className="pt-3 border-t border-[#EAE0CC] space-y-2.5">
                <p className="text-xs font-semibold text-[#6B5B4D]">
                  Cập nhật gia phả từ <strong>{member.fullName}</strong>:
                </p>

                <button
                  type="button"
                  onClick={() =>
                    onTriggerAction({ type: 'add-child', parentId: member.id })
                  }
                  className="w-full py-2.5 px-3.5 rounded-xl bg-[#8B1E1E] hover:bg-[#681212] text-[#FEF3C7] font-semibold text-xs flex items-center gap-2 shadow-xs transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>+ Thêm Con cho {member.fullName}</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    onTriggerAction({ type: 'add-spouse', memberId: member.id })
                  }
                  className="w-full py-2.5 px-3.5 rounded-xl bg-[#FFF8EB] hover:bg-[#F7E9CA] border border-[#D99B26] text-[#7C4A03] font-semibold text-xs flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <Heart className="w-4 h-4 text-[#9B3D4C]" />
                  <span>
                    + Thêm {member.gender === 'male' ? 'Vợ' : 'Chồng'}
                  </span>
                </button>

                {!hasParent && (
                  <button
                    type="button"
                    onClick={() =>
                      onTriggerAction({ type: 'add-parent', childId: member.id })
                    }
                    className="w-full py-2.5 px-3.5 rounded-xl bg-white hover:bg-[#FAF0DC] border border-[#CBBBA0] text-[#4A3328] font-semibold text-xs flex items-center gap-2 transition-colors cursor-pointer"
                  >
                    <UserPlus className="w-4 h-4 text-[#2B4C65]" />
                    <span>+ Thêm Cha / Mẹ (mở rộng đời trên)</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() =>
                    onTriggerAction({ type: 'edit', memberId: member.id })
                  }
                  className="w-full py-2.5 px-3.5 rounded-xl bg-white hover:bg-[#FAF0DC] border border-[#CBBBA0] text-[#2C1E16] font-semibold text-xs flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <Edit3 className="w-4 h-4 text-[#8B1E1E]" />
                  <span>Chỉnh sửa hồ sơ & ảnh đại diện</span>
                </button>
              </div>
            )}

            {isAdmin && (
              <div className="pt-4 border-t border-[#EAE0CC]">
                {!confirmDelete ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="w-full py-2 px-3 rounded-xl border border-red-300 text-red-700 hover:bg-red-50 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Xóa thành viên này</span>
                  </button>
                ) : (
                  <div className="p-3 rounded-xl bg-red-50 border border-red-300 space-y-2">
                    <div className="flex items-start gap-2 text-xs text-red-800">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <div>
                        <strong>Cảnh báo:</strong>{' '}
                        {relations.children.length > 0
                          ? `Thành viên này đang có ${relations.children.length} người con. Nếu xóa, các con sẽ mất liên kết cha/mẹ trực tiếp.`
                          : 'Xác nhận xóa vĩnh viễn thành viên này khỏi cây gia phả?'}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDelete(false);
                          onDeleteMember(member.id);
                        }}
                        className="flex-1 py-1.5 rounded-lg bg-red-700 hover:bg-red-800 text-white text-xs font-bold cursor-pointer"
                      >
                        Xác nhận xóa
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(false)}
                        className="flex-1 py-1.5 rounded-lg bg-white border border-gray-300 text-xs font-semibold cursor-pointer"
                      >
                        Hủy
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {activeTab === 'relations' && (
          <div className="space-y-4">
            {/* Parents */}
            <div className="bg-[#FAF5E8] rounded-xl p-3 border border-[#E5D7BC]">
              <h4 className="text-xs font-bold text-[#8B1E1E] uppercase tracking-wider mb-2">
                Song thân (Cha / Mẹ)
              </h4>
              {relations.father || relations.mother ? (
                <div className="flex flex-wrap gap-1.5">
                  {relations.father && (
                    <button
                      type="button"
                      onClick={() => onSelectMember(relations.father!.id)}
                      className="px-2.5 py-1.5 rounded-lg bg-white border border-[#D4C3A3] hover:border-[#8B1E1E] text-xs font-semibold text-[#2B4C65] cursor-pointer"
                    >
                      Cha: {relations.father.fullName}
                    </button>
                  )}
                  {relations.mother && (
                    <button
                      type="button"
                      onClick={() => onSelectMember(relations.mother!.id)}
                      className="px-2.5 py-1.5 rounded-lg bg-white border border-[#D4C3A3] hover:border-[#8B1E1E] text-xs font-semibold text-[#9B3D4C] cursor-pointer"
                    >
                      Mẹ: {relations.mother.fullName}
                    </button>
                  )}
                </div>
              ) : (
                <p className="text-xs text-[#7A6855] italic">
                  Chưa liên kết thông tin Cha / Mẹ.
                </p>
              )}
            </div>

            {/* Spouses */}
            <div className="bg-[#FAF5E8] rounded-xl p-3 border border-[#E5D7BC]">
              <h4 className="text-xs font-bold text-[#8B1E1E] uppercase tracking-wider mb-2">
                Hôn phối ({member.spouses.length})
              </h4>
              {member.spouses.length > 0 ? (
                <div className="space-y-1.5">
                  {member.spouses.map((sp) => (
                    <div
                      key={sp.id}
                      onClick={() => sp.personId && onSelectMember(sp.personId)}
                      className={`p-2 rounded-lg bg-white border border-[#E2D4BA] flex items-center justify-between gap-2 ${
                        sp.personId
                          ? 'hover:border-[#8B1E1E] cursor-pointer'
                          : ''
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#2C1E16] truncate">
                          {member.spouses.length > 1
                            ? `(${sp.marriageOrder}) `
                            : ''}
                          {sp.fullName}
                        </div>
                        {(sp.birthYear || sp.deathDateLunar || sp.note) && (
                          <div className="text-[11px] text-[#7A6855] truncate">
                            {[
                              sp.birthYear ? `Sinh ${sp.birthYear}` : '',
                              sp.deathDateLunar
                                ? `Giỗ ${sp.deathDateLunar}`
                                : '',
                              sp.note || '',
                            ]
                              .filter(Boolean)
                              .join(' • ')}
                          </div>
                        )}
                      </div>
                      {sp.personId && (
                        <span className="text-[11px] font-semibold text-[#8B1E1E] shrink-0">
                          Xem
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#7A6855] italic">Chưa ghi nhận hôn phối.</p>
              )}
            </div>

            {/* Siblings */}
            {relations.siblings.length > 0 && (
              <div className="bg-[#FAF5E8] rounded-xl p-3 border border-[#E5D7BC]">
                <h4 className="text-xs font-bold text-[#8B1E1E] uppercase tracking-wider mb-2">
                  Anh chị em ruột ({relations.siblings.length})
                </h4>
                <div className="flex flex-wrap gap-1.5">
                  {relations.siblings.map((sib) => (
                    <button
                      key={sib.id}
                      type="button"
                      onClick={() => onSelectMember(sib.id)}
                      className="px-2.5 py-1 rounded-lg bg-white border border-[#D4C3A3] hover:border-[#8B1E1E] text-xs font-medium text-[#2C1E16] cursor-pointer"
                    >
                      {sib.gender === 'male' ? '♂' : '♀'} {sib.fullName}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Children */}
            <div className="bg-[#FAF5E8] rounded-xl p-3 border border-[#E5D7BC]">
              <h4 className="text-xs font-bold text-[#8B1E1E] uppercase tracking-wider mb-2">
                Con cái ({relations.children.length})
              </h4>
              {relations.children.length > 0 ? (
                <div className="space-y-1.5">
                  {relations.children.map((ch) => (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => onSelectMember(ch.id)}
                      className="w-full p-2 rounded-lg bg-white border border-[#E2D4BA] hover:border-[#8B1E1E] flex items-center justify-between text-left cursor-pointer"
                    >
                      <span className="text-xs font-semibold text-[#2C1E16]">
                        {ch.childOrder}. {ch.gender === 'male' ? '♂' : '♀'}{' '}
                        {ch.fullName}
                      </span>
                      <span className="text-[11px] text-[#7A6855]">
                        {ch.birthDateSolar || ''}
                      </span>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#7A6855] italic">Chưa có thông tin con cái.</p>
              )}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
