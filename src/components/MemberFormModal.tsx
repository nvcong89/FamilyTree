import React, { useState } from 'react';
import { ImagePlus, Link2, Save, User, X } from 'lucide-react';
import type { FamilyMember, Gender, LineageType } from '../types/family';
import { compressImageToBase64 } from '../utils/image';
import { solarToLunarStr } from '../utils/lunar';

export type MemberModalMode =
  | { type: 'edit'; member: FamilyMember }
  | { type: 'add-child'; parent: FamilyMember }
  | { type: 'add-spouse'; target: FamilyMember }
  | { type: 'add-parent'; child: FamilyMember }
  | { type: 'add-new' };

export interface MemberFormPayload {
  fullName: string;
  otherName?: string;
  gender: Gender;
  generation: number;
  isAlive: boolean;
  birthDateSolar?: string;
  birthDateLunar?: string;
  deathDateSolar?: string;
  deathDateLunar?: string;
  birthPlace?: string;
  burialPlace?: string;
  avatar?: string;
  occupation?: string;
  biography?: string;
  parentId: string | null;
  fatherId?: string | null;
  motherId?: string | null;
  unionId?: string | null;
  childOrder: number;
  branch?: string;
  lineageType?: LineageType;
  hoSo?: string[];
  marriageOrder?: number;
}

interface MemberFormModalProps {
  isAdmin: boolean;
  mode: MemberModalMode | null;
  allMembers: FamilyMember[];
  onClose: () => void;
  onSubmit: (mode: MemberModalMode, payload: MemberFormPayload) => void;
}

export const MemberFormModal: React.FC<MemberFormModalProps> = ({
  isAdmin,
  mode,
  allMembers,
  onClose,
  onSubmit,
}) => {
  if (!isAdmin || !mode) return null;

  const initialState = (() => {
    if (mode.type === 'edit') {
      const m = mode.member;
      return {
        fullName: m.fullName,
        otherName: m.otherName || '',
        gender: m.gender,
        generation: m.generation,
        isAlive: m.isAlive,
        birthDateSolar: m.birthDateSolar || '',
        birthDateLunar: m.birthDateLunar || '',
        deathDateSolar: m.deathDateSolar || '',
        deathDateLunar: m.deathDateLunar || '',
        birthPlace: m.birthPlace || '',
        burialPlace: m.burialPlace || '',
        avatar: m.avatar || '',
        occupation: m.occupation || '',
        biography: m.biography || '',
        parentId: m.parentId || '',
        unionId: m.unionId || '',
        childOrder: m.childOrder || 1,
        branch: m.branch || 'Chi I',
        lineageType: m.lineageType || ('dinh_nam' as LineageType),
        hoSo: (m.hoSo || []).join(', '),
        marriageOrder: 1,
      };
    }

    if (mode.type === 'add-child') {
      const p = mode.parent;
      const existingKidsCount = allMembers.filter(
        (x) => x.parentId === p.id || x.fatherId === p.id || x.motherId === p.id
      ).length;
      const defaultLineage: LineageType =
        p.lineageType === 'nu_toc' || p.lineageType === 're' || p.lineageType === 'ngoai_toc'
          ? 'ngoai_toc'
          : 'dinh_nam';
      return {
        fullName: '',
        otherName: '',
        gender: 'male' as Gender,
        generation: p.generation + 1,
        isAlive: true,
        birthDateSolar: '',
        birthDateLunar: '',
        deathDateSolar: '',
        deathDateLunar: '',
        birthPlace: p.birthPlace || 'Thôn Lưu Thượng, Phú Túc, Phú Xuyên, Hà Nội',
        burialPlace: '',
        avatar: '',
        occupation: '',
        biography: '',
        parentId: p.id,
        unionId: p.spouses[0]?.id || '',
        childOrder: existingKidsCount + 1,
        branch: defaultLineage === 'ngoai_toc' ? 'Ngoại tộc' : p.branch || 'Chi I',
        lineageType: defaultLineage,
        hoSo: (p.hoSo || []).slice(-1).join(', '),
        marriageOrder: 1,
      };
    }

    if (mode.type === 'add-spouse') {
      const t = mode.target;
      const spGender: Gender = t.gender === 'male' ? 'female' : 'male';
      return {
        fullName: '',
        otherName: '',
        gender: spGender,
        generation: t.generation,
        isAlive: t.isAlive,
        birthDateSolar: '',
        birthDateLunar: '',
        deathDateSolar: '',
        deathDateLunar: '',
        birthPlace: '',
        burialPlace: '',
        avatar: '',
        occupation: '',
        biography: '',
        parentId: '',
        unionId: '',
        childOrder: 1,
        branch: t.branch || 'Chi I',
        lineageType: (spGender === 'female' ? 'dau' : 're') as LineageType,
        hoSo: (t.hoSo || []).join(', '),
        marriageOrder: t.spouses.length + 1,
      };
    }

    if (mode.type === 'add-parent') {
      const c = mode.child;
      return {
        fullName: '',
        otherName: '',
        gender: 'male' as Gender,
        generation: c.generation - 1,
        isAlive: false,
        birthDateSolar: '',
        birthDateLunar: '',
        deathDateSolar: '',
        deathDateLunar: '',
        birthPlace: c.birthPlace || 'Thôn Lưu Thượng, Phú Túc, Phú Xuyên, Hà Nội',
        burialPlace: '',
        avatar: '',
        occupation: '',
        biography: '',
        parentId: '',
        unionId: '',
        childOrder: 1,
        branch: c.branch || 'Tiền Tổ',
        lineageType: (c.generation - 1 <= 0 ? 'tien_to' : 'dinh_nam') as LineageType,
        hoSo: (c.hoSo || []).join(', '),
        marriageOrder: 1,
      };
    }

    // add-new
    return {
      fullName: '',
      otherName: '',
      gender: 'male' as Gender,
      generation: 8,
      isAlive: true,
      birthDateSolar: '',
      birthDateLunar: '',
      deathDateSolar: '',
      deathDateLunar: '',
      birthPlace: 'Thôn Lưu Thượng, Phú Túc, Phú Xuyên, Hà Nội',
      burialPlace: '',
      avatar: '',
      occupation: '',
      biography: '',
      parentId: '',
      unionId: '',
      childOrder: 1,
      branch: 'Chi I',
      lineageType: 'dinh_nam' as LineageType,
      hoSo: '',
      marriageOrder: 1,
    };
  })();

  return (
    <MemberFormInner
      key={`${mode.type}-${'member' in mode ? mode.member.id : 'parent' in mode ? mode.parent.id : 'target' in mode ? mode.target.id : 'child' in mode ? mode.child.id : 'new'}`}
      mode={mode}
      initialState={initialState}
      allMembers={allMembers}
      onClose={onClose}
      onSubmit={onSubmit}
    />
  );
};

interface InnerProps {
  mode: MemberModalMode;
  initialState: {
    fullName: string;
    otherName: string;
    gender: Gender;
    generation: number;
    isAlive: boolean;
    birthDateSolar: string;
    birthDateLunar: string;
    deathDateSolar: string;
    deathDateLunar: string;
    birthPlace: string;
    burialPlace: string;
    avatar: string;
    occupation: string;
    biography: string;
    parentId: string;
    unionId: string;
    childOrder: number;
    branch: string;
    lineageType: LineageType;
    hoSo: string;
    marriageOrder: number;
  };
  allMembers: FamilyMember[];
  onClose: () => void;
  onSubmit: (mode: MemberModalMode, payload: MemberFormPayload) => void;
}

const MemberFormInner: React.FC<InnerProps> = ({
  mode,
  initialState,
  allMembers,
  onClose,
  onSubmit,
}) => {
  const [form, setForm] = useState(initialState);
  const [avatarUrlInput, setAvatarUrlInput] = useState(
    initialState.avatar && !initialState.avatar.startsWith('data:')
      ? initialState.avatar
      : ''
  );
  const [uploadingImg, setUploadingImg] = useState(false);
  const [error, setError] = useState('');

  const modalTitle =
    mode.type === 'edit'
      ? `Chỉnh sửa: ${mode.member.fullName}`
      : mode.type === 'add-child'
        ? `Thêm con cho ${mode.parent.fullName}`
        : mode.type === 'add-spouse'
          ? `Thêm ${mode.target.gender === 'male' ? 'vợ' : 'chồng'} cho ${mode.target.fullName}`
          : mode.type === 'add-parent'
            ? `Thêm Cha/Mẹ cho ${mode.child.fullName}`
            : 'Thêm thành viên mới';

  const handleImageFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImg(true);
    setError('');
    try {
      const b64 = await compressImageToBase64(file, 220, 0.78);
      setForm((prev) => ({ ...prev, avatar: b64 }));
      setAvatarUrlInput('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi tải ảnh');
    } finally {
      setUploadingImg(false);
    }
  };

  const handleBirthSolarChange = (val: string) => {
    const autoLunar = /^\d{4}-\d{2}-\d{2}$/.test(val.trim())
      ? solarToLunarStr(val.trim())
      : form.birthDateLunar;
    setForm((prev) => ({
      ...prev,
      birthDateSolar: val,
      birthDateLunar: autoLunar,
    }));
  };

  const handleGenderChange = (g: Gender) => {
    setForm((prev) => {
      let nextLineage = prev.lineageType;
      if (mode.type === 'add-child' || mode.type === 'add-new') {
        if (prev.lineageType === 'dinh_nam' || prev.lineageType === 'nu_toc') {
          nextLineage = g === 'male' ? 'dinh_nam' : 'nu_toc';
        }
      }
      return { ...prev, gender: g, lineageType: nextLineage };
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.fullName.trim()) {
      setError('Vui lòng nhập Họ và tên thành viên.');
      return;
    }

    let fatherId: string | null = null;
    let motherId: string | null = null;
    if (form.parentId) {
      const p = allMembers.find((m) => m.id === form.parentId);
      if (p?.gender === 'male') fatherId = p.id;
      else if (p?.gender === 'female') motherId = p.id;
      if (form.unionId && p) {
        const sp = p.spouses.find((s) => s.id === form.unionId);
        if (sp?.personId) {
          if (p.gender === 'male') motherId = sp.personId;
          else fatherId = sp.personId;
        }
      }
    }

    onSubmit(mode, {
      fullName: form.fullName.trim(),
      otherName: form.otherName.trim() || undefined,
      gender: form.gender,
      generation: Number(form.generation),
      isAlive: form.isAlive,
      birthDateSolar: form.birthDateSolar.trim() || undefined,
      birthDateLunar: form.birthDateLunar.trim() || undefined,
      deathDateSolar: form.isAlive
        ? undefined
        : form.deathDateSolar.trim() || undefined,
      deathDateLunar: form.isAlive
        ? undefined
        : form.deathDateLunar.trim() || undefined,
      birthPlace: form.birthPlace.trim() || undefined,
      burialPlace: form.isAlive
        ? undefined
        : form.burialPlace.trim() || undefined,
      avatar: form.avatar || undefined,
      occupation: form.occupation.trim() || undefined,
      biography: form.biography.trim() || undefined,
      parentId: form.parentId || null,
      fatherId,
      motherId,
      unionId: form.unionId || null,
      childOrder: Math.max(1, Number(form.childOrder) || 1),
      branch: form.branch,
      lineageType: form.lineageType,
      hoSo: form.hoSo
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      marriageOrder: form.marriageOrder,
    });
  };

  const parentCandidates = allMembers
    .filter((m) => (mode.type === 'edit' ? m.id !== mode.member.id : true))
    .sort((a, b) => a.generation - b.generation || a.fullName.localeCompare(b.fullName, 'vi'));

  return (
    <div className="no-print fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
      <div className="bg-[#FFFDF8] border-2 border-[#C9932B] rounded-2xl shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="bg-gradient-to-r from-[#5B0F0F] to-[#8B1E1E] text-[#FDE68A] px-5 py-3.5 flex items-center justify-between">
          <h3 className="font-bold text-base">{modalTitle}</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-white/15 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto p-5 space-y-4 text-xs"
        >
          {error && (
            <div className="p-2.5 rounded-lg bg-red-50 border border-red-300 text-red-700 font-semibold">
              {error}
            </div>
          )}

          {/* Avatar Upload / URL Section */}
          <div className="flex flex-wrap items-center gap-4 p-3 rounded-xl bg-[#FAF5E8] border border-[#E5D7BC]">
            <div className="w-16 h-16 rounded-full border-2 border-[#C9932B] bg-white flex items-center justify-center overflow-hidden shrink-0">
              {form.avatar ? (
                <img
                  src={form.avatar}
                  alt="Avatar"
                  className="w-full h-full object-cover"
                />
              ) : (
                <User className="w-7 h-7 text-[#9C8A75]" />
              )}
            </div>
            <div className="flex-1 min-w-[200px] space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <label className="px-3 py-1.5 rounded-lg bg-[#8B1E1E] hover:bg-[#681212] text-[#FEF3C7] font-semibold flex items-center gap-1.5 cursor-pointer">
                  <ImagePlus className="w-3.5 h-3.5" />
                  <span>{uploadingImg ? 'Đang nén...' : 'Tải ảnh đại diện'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleImageFile}
                    className="hidden"
                  />
                </label>
                {form.avatar && (
                  <button
                    type="button"
                    onClick={() => {
                      setForm((prev) => ({ ...prev, avatar: '' }));
                      setAvatarUrlInput('');
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-red-300 text-red-700 hover:bg-red-50 font-medium cursor-pointer"
                  >
                    Xóa ảnh
                  </button>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <Link2 className="w-3.5 h-3.5 text-[#7A6855] shrink-0" />
                <input
                  type="url"
                  value={avatarUrlInput}
                  onChange={(e) => {
                    setAvatarUrlInput(e.target.value);
                    setForm((prev) => ({ ...prev, avatar: e.target.value.trim() }));
                  }}
                  placeholder="Hoặc dán URL ảnh trực tiếp..."
                  className="flex-1 px-2.5 py-1 bg-white border border-[#D4C3A3] rounded-lg text-xs"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-[#8B1E1E] mb-1">
                Họ và tên *
              </label>
              <input
                type="text"
                required
                value={form.fullName}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, fullName: e.target.value }))
                }
                placeholder="VD: Nguyễn Văn An"
                className="w-full px-3 py-2 bg-white border border-[#D4C3A3] rounded-lg focus:outline-none focus:border-[#8B1E1E]"
              />
            </div>

            <div>
              <label className="block font-bold text-[#8B1E1E] mb-1">
                Tên tự / Tên hiệu / Tên khác
              </label>
              <input
                type="text"
                value={form.otherName}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, otherName: e.target.value }))
                }
                placeholder="VD: Cụ Đạt, Tên thánh..."
                className="w-full px-3 py-2 bg-white border border-[#D4C3A3] rounded-lg focus:outline-none focus:border-[#8B1E1E]"
              />
            </div>

            <div>
              <label className="block font-bold text-[#8B1E1E] mb-1">
                Giới tính
              </label>
              <select
                value={form.gender}
                onChange={(e) => handleGenderChange(e.target.value as Gender)}
                className="w-full px-3 py-2 bg-white border border-[#D4C3A3] rounded-lg"
              >
                <option value="male">Nam</option>
                <option value="female">Nữ</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-bold text-[#8B1E1E] mb-1">
                  Thứ tự Đời
                </label>
                <input
                  type="number"
                  value={form.generation}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      generation: Number(e.target.value),
                    }))
                  }
                  className="w-full px-3 py-2 bg-white border border-[#D4C3A3] rounded-lg"
                />
              </div>
              <div>
                <label className="block font-bold text-[#8B1E1E] mb-1">
                  Con thứ
                </label>
                <input
                  type="number"
                  min={1}
                  value={form.childOrder}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      childOrder: Number(e.target.value),
                    }))
                  }
                  className="w-full px-3 py-2 bg-white border border-[#D4C3A3] rounded-lg"
                />
              </div>
            </div>

            {/* Parent union selector when adding child to multi-spouse parent */}
            {mode.type === 'add-child' && mode.parent.spouses.length > 0 && (
              <div className="sm:col-span-2">
                <label className="block font-bold text-[#8B1E1E] mb-1">
                  Thuộc hôn phối của {mode.parent.fullName}
                </label>
                <select
                  value={form.unionId}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, unionId: e.target.value }))
                  }
                  className="w-full px-3 py-2 bg-white border border-[#D4C3A3] rounded-lg"
                >
                  {mode.parent.spouses.map((sp) => (
                    <option key={sp.id} value={sp.id}>
                      Với {sp.fullName} (Lần {sp.marriageOrder})
                    </option>
                  ))}
                  <option value="">Khác / Chưa rõ mẹ/cha kia</option>
                </select>
              </div>
            )}

            {mode.type === 'add-spouse' && (
              <div>
                <label className="block font-bold text-[#8B1E1E] mb-1">
                  Thứ tự hôn phối (Vợ cả = 1, Bà hai = 2...)
                </label>
                <input
                  type="number"
                  min={1}
                  value={form.marriageOrder}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      marriageOrder: Number(e.target.value),
                    }))
                  }
                  className="w-full px-3 py-2 bg-white border border-[#D4C3A3] rounded-lg"
                />
              </div>
            )}

            {(mode.type === 'edit' || mode.type === 'add-new') && (
              <div>
                <label className="block font-bold text-[#8B1E1E] mb-1">
                  Cha / Mẹ ruột (liên kết huyết thống)
                </label>
                <select
                  value={form.parentId}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, parentId: e.target.value }))
                  }
                  className="w-full px-3 py-2 bg-white border border-[#D4C3A3] rounded-lg"
                >
                  <option value="">-- Không / Gốc --</option>
                  {parentCandidates.map((p) => (
                    <option key={p.id} value={p.id}>
                      Đời {p.generation} | {p.fullName}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block font-bold text-[#8B1E1E] mb-1">
                Phân loại dòng họ
              </label>
              <select
                value={form.lineageType}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    lineageType: e.target.value as LineageType,
                  }))
                }
                className="w-full px-3 py-2 bg-white border border-[#D4C3A3] rounded-lg"
              >
                <option value="tien_to">Tiền Tổ</option>
                <option value="dinh_nam">Đinh nam</option>
                <option value="nu_toc">Nữ tộc</option>
                <option value="dau">Con dâu</option>
                <option value="re">Con rể</option>
                <option value="ngoai_toc">Ngoại tộc</option>
              </select>
            </div>

            <div>
              <label className="block font-bold text-[#8B1E1E] mb-1">
                Nhánh / Chi
              </label>
              <input
                type="text"
                value={form.branch}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, branch: e.target.value }))
                }
                className="w-full px-3 py-2 bg-white border border-[#D4C3A3] rounded-lg"
              />
            </div>

            <div>
              <label className="block font-bold text-[#8B1E1E] mb-1">
                Ngày sinh Dương lịch (YYYY-MM-DD hoặc YYYY)
              </label>
              <input
                type="text"
                value={form.birthDateSolar}
                onChange={(e) => handleBirthSolarChange(e.target.value)}
                placeholder="VD: 1989-05-12 hoặc 1989"
                className="w-full px-3 py-2 bg-white border border-[#D4C3A3] rounded-lg"
              />
            </div>

            <div>
              <label className="block font-bold text-[#8B1E1E] mb-1">
                Ngày sinh Âm lịch (DD/MM/YYYY)
              </label>
              <input
                type="text"
                value={form.birthDateLunar}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    birthDateLunar: e.target.value,
                  }))
                }
                placeholder="Tự tính hoặc nhập tay DD/MM/YYYY"
                className="w-full px-3 py-2 bg-white border border-[#D4C3A3] rounded-lg"
              />
            </div>

            <div className="sm:col-span-2 flex items-center gap-4 py-1">
              <label className="font-bold text-[#8B1E1E]">Tình trạng:</label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  checked={form.isAlive}
                  onChange={() =>
                    setForm((prev) => ({ ...prev, isAlive: true }))
                  }
                />
                <span>Còn sống</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  checked={!form.isAlive}
                  onChange={() =>
                    setForm((prev) => ({ ...prev, isAlive: false }))
                  }
                />
                <span>Đã mất</span>
              </label>
            </div>

            {!form.isAlive && (
              <>
                <div>
                  <label className="block font-bold text-[#8B1E1E] mb-1">
                    Ngày mất Âm lịch (DD/MM hoặc DD/MM/YYYY — nhắc Giỗ)
                  </label>
                  <input
                    type="text"
                    value={form.deathDateLunar}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        deathDateLunar: e.target.value,
                      }))
                    }
                    placeholder="VD: 12/05 hoặc 16/02/1944"
                    className="w-full px-3 py-2 bg-white border border-[#D4C3A3] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#8B1E1E] mb-1">
                    Ngày mất Dương lịch (nếu có)
                  </label>
                  <input
                    type="text"
                    value={form.deathDateSolar}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        deathDateSolar: e.target.value,
                      }))
                    }
                    placeholder="YYYY-MM-DD hoặc YYYY"
                    className="w-full px-3 py-2 bg-white border border-[#D4C3A3] rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-bold text-[#8B1E1E] mb-1">
                    Nơi an nghỉ (Phần mộ)
                  </label>
                  <input
                    type="text"
                    value={form.burialPlace}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        burialPlace: e.target.value,
                      }))
                    }
                    placeholder="VD: Nghĩa trang Thôn Lưu Thượng..."
                    className="w-full px-3 py-2 bg-white border border-[#D4C3A3] rounded-lg"
                  />
                </div>
              </>
            )}

            <div>
              <label className="block font-bold text-[#8B1E1E] mb-1">
                Quê quán / Nơi sinh
              </label>
              <input
                type="text"
                value={form.birthPlace}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, birthPlace: e.target.value }))
                }
                className="w-full px-3 py-2 bg-white border border-[#D4C3A3] rounded-lg"
              />
            </div>

            <div>
              <label className="block font-bold text-[#8B1E1E] mb-1">
                Nghề nghiệp / Chức vụ
              </label>
              <input
                type="text"
                value={form.occupation}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, occupation: e.target.value }))
                }
                placeholder="VD: Trưởng Họ, Chủ hộ, Kỹ sư..."
                className="w-full px-3 py-2 bg-white border border-[#D4C3A3] rounded-lg"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block font-bold text-[#8B1E1E] mb-1">
                Hộ số trong Sổ Gia Phả (cách nhau dấu phẩy)
              </label>
              <input
                type="text"
                value={form.hoSo}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, hoSo: e.target.value }))
                }
                placeholder="VD: 04, 05"
                className="w-full px-3 py-2 bg-white border border-[#D4C3A3] rounded-lg"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block font-bold text-[#8B1E1E] mb-1">
                Tiểu sử, công đức & ghi chú
              </label>
              <textarea
                rows={3}
                value={form.biography}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, biography: e.target.value }))
                }
                className="w-full px-3 py-2 bg-white border border-[#D4C3A3] rounded-lg"
              />
            </div>
          </div>

          <div className="pt-3 border-t border-[#E5D7BC] flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-[#CBBBA0] bg-white hover:bg-[#FAF0DC] text-[#4A3328] font-semibold cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-[#8B1E1E] hover:bg-[#681212] text-[#FEF3C7] font-semibold flex items-center gap-1.5 shadow-sm cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>Lưu hồ sơ</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
