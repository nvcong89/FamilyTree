import React, { useMemo } from 'react';
import { Crosshair, Heart, Network, User } from 'lucide-react';
import type { FamilyMember } from '../types/family';
import { computeMemberAgeLabel, extractYear, getGenerationLabel } from '../utils/lunar';

interface FocusPedigreeViewProps {
  members: FamilyMember[];
  centerMemberId: string | null;
  onCenterChange: (memberId: string) => void;
  onSelectMember: (memberId: string) => void;
  onSwitchToTreeAndFocus: (memberId: string) => void;
}

export const FocusPedigreeView: React.FC<FocusPedigreeViewProps> = ({
  members,
  centerMemberId,
  onCenterChange,
  onSelectMember,
  onSwitchToTreeAndFocus,
}) => {
  const memberMap = useMemo(
    () => new Map(members.map((m) => [m.id, m])),
    [members]
  );

  const centerMember = useMemo(() => {
    if (centerMemberId && memberMap.has(centerMemberId)) {
      return memberMap.get(centerMemberId)!;
    }
    return (
      members.find((m) => m.id === 'P_H06_C_034') ||
      members.find((m) => m.generation === 4) ||
      members[0]
    );
  }, [centerMemberId, memberMap, members]);

  const { ancestors, siblings, spouses, children, grandchildren } = useMemo(() => {
    if (!centerMember) {
      return {
        ancestors: [] as Array<{ level: number; label: string; person: FamilyMember }>,
        siblings: [] as FamilyMember[],
        spouses: [] as FamilyMember[],
        children: [] as FamilyMember[],
        grandchildren: [] as FamilyMember[],
      };
    }

    // Up to 4 ancestor generations above center
    const anc: Array<{ level: number; label: string; person: FamilyMember }> = [];
    const ancLabels = ['Cha / Mẹ', 'Ông / Bà', 'Cụ', 'Kỵ'];
    let curParentId = centerMember.parentId;
    const seen = new Set<string>([centerMember.id]);
    let lvl = 1;
    while (curParentId && lvl <= 4 && !seen.has(curParentId)) {
      seen.add(curParentId);
      const p = memberMap.get(curParentId);
      if (!p) break;
      anc.unshift({
        level: lvl,
        label: ancLabels[lvl - 1] || `Đời trên ${lvl}`,
        person: p,
      });
      curParentId = p.parentId;
      lvl += 1;
    }

    const sibs = centerMember.parentId
      ? members
          .filter(
            (m) => m.id !== centerMember.id && m.parentId === centerMember.parentId
          )
          .sort((a, b) => a.childOrder - b.childOrder)
      : [];

    const spList = centerMember.spouses
      .map((s) => (s.personId ? memberMap.get(s.personId) : undefined))
      .filter((x): x is FamilyMember => Boolean(x));

    const kids = members
      .filter(
        (m) =>
          m.parentId === centerMember.id ||
          m.fatherId === centerMember.id ||
          m.motherId === centerMember.id
      )
      .sort((a, b) => a.childOrder - b.childOrder);

    const kidIds = new Set(kids.map((k) => k.id));
    const gk = members
      .filter((m) => m.parentId && kidIds.has(m.parentId))
      .sort((a, b) => a.childOrder - b.childOrder);

    return {
      ancestors: anc,
      siblings: sibs,
      spouses: spList,
      children: kids,
      grandchildren: gk,
    };
  }, [centerMember, memberMap, members]);

  if (!centerMember) {
    return (
      <div className="flex-1 flex items-center justify-center text-sm text-[#6B5B4D]">
        Chưa có dữ liệu thành viên.
      </div>
    );
  }

  const renderNode = (
    p: FamilyMember,
    roleTag?: string,
    isCenter = false
  ) => {
    const birthYr = extractYear(p.birthDateSolar) ?? extractYear(p.birthDateLunar);
    const age = computeMemberAgeLabel(p);
    return (
      <div
        key={p.id}
        onClick={() => {
          onSelectMember(p.id);
          if (!isCenter) onCenterChange(p.id);
        }}
        className={`rounded-xl border-2 px-3.5 py-2.5 cursor-pointer transition-colors min-w-[175px] max-w-[220px] ${
          isCenter
            ? 'border-[#8B1E1E] bg-[#FFF8EB] ring-3 ring-[#C9932B]/40 shadow-md'
            : !p.isAlive
              ? 'border-[#5C5346] bg-[#F4EFE4] hover:border-[#8B1E1E]'
              : p.gender === 'male'
                ? 'border-[#2B4C65] bg-[#FFFDF9] hover:border-[#8B1E1E]'
                : 'border-[#9B3D4C] bg-[#FFF9F6] hover:border-[#8B1E1E]'
        }`}
      >
        <div className="flex items-center justify-between gap-1 mb-1">
          <span className="text-[10px] font-bold uppercase tracking-wide text-[#8B1E1E]">
            {roleTag || getGenerationLabel(p.generation)}
          </span>
          {!p.isAlive && (
            <span className="px-1.5 py-0.2 rounded bg-[#3E352B] text-[#FDE68A] text-[9px] font-semibold">
              Cố
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-full bg-[#EFE6D5] flex items-center justify-center shrink-0 overflow-hidden">
            {p.avatar ? (
              <img
                src={p.avatar}
                alt={p.fullName}
                className="w-full h-full object-cover"
              />
            ) : (
              <User className="w-4 h-4 text-[#6B5B4D]" />
            )}
          </div>
          <div className="min-w-0">
            <div className="font-bold text-xs text-[#2C1E16] truncate">
              {p.fullName}
            </div>
            <div className="text-[10.5px] text-[#6B5B4D] truncate">
              {birthYr ? `Sinh ${birthYr}` : ''}
              {age ? ` • ${age}` : ''}
              {!age && p.deathDateLunar ? `Giỗ ${p.deathDateLunar}` : ''}
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="flex-1 overflow-y-auto parchment-grid p-4 sm:p-6">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Focus Header */}
        <div className="bg-[#FFFDF8] border border-[#D9C7A7] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 shadow-xs">
          <div>
            <div className="text-xs font-bold text-[#8B1E1E] uppercase tracking-wider">
              Phả Hệ Tập Trung (3–5 đời quanh cá nhân)
            </div>
            <h2 className="text-lg font-bold text-[#2C1E16] mt-0.5">
              Trung tâm: {centerMember.fullName} ({getGenerationLabel(centerMember.generation)})
            </h2>
            <p className="text-xs text-[#6B5B4D]">
              Nhấp vào bất kỳ người thân nào để xoay trục phả hệ sang người đó.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onSwitchToTreeAndFocus(centerMember.id)}
            className="px-3 py-2 rounded-xl bg-[#8B1E1E] hover:bg-[#681212] text-[#FEF3C7] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Network className="w-3.5 h-3.5" />
            <span>Xem vị trí trên Toàn Cây</span>
          </button>
        </div>

        {/* Ancestors Chain */}
        {ancestors.length > 0 && (
          <div className="space-y-2">
            <div className="text-center text-xs font-bold text-[#7A6855] uppercase tracking-wider">
              Tổ Tiên Trực Hệ
            </div>
            <div className="flex flex-col items-center gap-2">
              {ancestors.map((anc, idx) => (
                <React.Fragment key={anc.person.id}>
                  {renderNode(anc.person, `${anc.label} • ${getGenerationLabel(anc.person.generation)}`)}
                  {idx < ancestors.length && (
                    <div className="w-0.5 h-4 bg-[#8B4513]/50" />
                  )}
                </React.Fragment>
              ))}
            </div>
          </div>
        )}

        {/* Center Person + Spouses */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-center gap-3">
            {renderNode(centerMember, 'Nhân vật trung tâm', true)}
            {spouses.map((sp, i) => (
              <React.Fragment key={sp.id}>
                <div className="flex items-center gap-1 text-[#9B3D4C]">
                  <span className="w-4 border-t-2 border-dashed border-[#9B3D4C]" />
                  <Heart className="w-4 h-4 fill-[#9B3D4C]/20" />
                  <span className="w-4 border-t-2 border-dashed border-[#9B3D4C]" />
                </div>
                {renderNode(
                  sp,
                  centerMember.gender === 'male'
                    ? spouses.length > 1
                      ? `Vợ #${i + 1}`
                      : 'Vợ'
                    : 'Chồng'
                )}
              </React.Fragment>
            ))}
          </div>
        </div>

        {/* Siblings */}
        {siblings.length > 0 && (
          <div className="bg-[#FFFDF8]/85 border border-[#E2D4BA] rounded-2xl p-4 space-y-2.5">
            <div className="text-xs font-bold text-[#8B1E1E] uppercase tracking-wider flex items-center gap-1.5">
              <Crosshair className="w-3.5 h-3.5" />
              <span>Anh chị em cùng huyết thống ({siblings.length})</span>
            </div>
            <div className="flex flex-wrap gap-2.5">
              {siblings.map((s) => renderNode(s, `Con thứ ${s.childOrder}`))}
            </div>
          </div>
        )}

        {/* Children */}
        <div className="bg-[#FFFDF8]/85 border border-[#E2D4BA] rounded-2xl p-4 space-y-2.5">
          <div className="text-xs font-bold text-[#8B1E1E] uppercase tracking-wider">
            Con cái ({children.length})
          </div>
          {children.length > 0 ? (
            <div className="flex flex-wrap gap-2.5">
              {children.map((c) => renderNode(c, `Con thứ ${c.childOrder}`))}
            </div>
          ) : (
            <p className="text-xs text-[#7A6855] italic">
              Chưa ghi nhận con cái trong phả đồ.
            </p>
          )}
        </div>

        {/* Grandchildren */}
        {grandchildren.length > 0 && (
          <div className="bg-[#FFFDF8]/85 border border-[#E2D4BA] rounded-2xl p-4 space-y-2.5">
            <div className="text-xs font-bold text-[#8B1E1E] uppercase tracking-wider">
              Thế hệ Cháu ({grandchildren.length})
            </div>
            <div className="flex flex-wrap gap-2.5">
              {grandchildren.map((g) => renderNode(g))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
