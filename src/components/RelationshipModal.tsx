import React, { useMemo, useState } from 'react';
import { ArrowLeftRight, GitCommitHorizontal, Search, Users, X } from 'lucide-react';
import type { FamilyMember } from '../types/family';
import { getGenerationLabel } from '../utils/lunar';
import { calculateRelationship } from '../utils/relationship';
import { stripVietnameseAccents } from '../utils/treeLayout';

interface RelationshipModalProps {
  isOpen: boolean;
  members: FamilyMember[];
  initialMemberAId?: string | null;
  onClose: () => void;
  onHighlightPathOnTree: (pathIds: string[], focusMemberId?: string) => void;
}

export const RelationshipModal: React.FC<RelationshipModalProps> = ({
  isOpen,
  members,
  initialMemberAId,
  onClose,
  onHighlightPathOnTree,
}) => {
  const [idA, setIdA] = useState<string>(
    initialMemberAId || members[0]?.id || ''
  );
  const [idB, setIdB] = useState<string>(
    members.find((m) => m.generation === 6)?.id || members[1]?.id || ''
  );
  const [filterA, setFilterA] = useState('');
  const [filterB, setFilterB] = useState('');

  React.useEffect(() => {
    if (isOpen && initialMemberAId) {
      setIdA(initialMemberAId);
    }
  }, [isOpen, initialMemberAId]);

  const sortedMembers = useMemo(
    () =>
      [...members].sort(
        (a, b) =>
          a.generation - b.generation || a.fullName.localeCompare(b.fullName, 'vi')
      ),
    [members]
  );

  const listA = useMemo(() => {
    const q = stripVietnameseAccents(filterA.trim());
    if (!q) return sortedMembers;
    return sortedMembers.filter((m) =>
      stripVietnameseAccents(`${m.fullName} ${m.generation} ${m.hoSo?.join(' ') || ''}`).includes(q)
    );
  }, [sortedMembers, filterA]);

  const listB = useMemo(() => {
    const q = stripVietnameseAccents(filterB.trim());
    if (!q) return sortedMembers;
    return sortedMembers.filter((m) =>
      stripVietnameseAccents(`${m.fullName} ${m.generation} ${m.hoSo?.join(' ') || ''}`).includes(q)
    );
  }, [sortedMembers, filterB]);

  const result = useMemo(
    () => calculateRelationship(idA, idB, members),
    [idA, idB, members]
  );

  const memberMap = useMemo(
    () => new Map(members.map((m) => [m.id, m])),
    [members]
  );

  if (!isOpen) return null;

  const memberA = memberMap.get(idA);
  const memberB = memberMap.get(idB);

  return (
    <div className="no-print fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
      <div className="bg-[#FFFDF8] border-2 border-[#C9932B] rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="bg-gradient-to-r from-[#5B0F0F] to-[#8B1E1E] text-[#FDE68A] px-5 py-3.5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5" />
            <h3 className="font-bold text-base">
              Tra Cứu Vai Vế & Cách Xưng Hô (LCA)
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

        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] gap-3 items-end">
            {/* Person A Picker */}
            <div className="space-y-1.5">
              <label className="block font-bold text-[#8B1E1E]">
                Người thứ nhất (A)
              </label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#8B6F4E] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={filterA}
                  onChange={(e) => setFilterA(e.target.value)}
                  placeholder="Lọc tên người A..."
                  className="w-full pl-8 pr-2.5 py-1.5 bg-white border border-[#D4C3A3] rounded-lg mb-1"
                />
              </div>
              <select
                value={idA}
                onChange={(e) => setIdA(e.target.value)}
                className="w-full px-2.5 py-2 bg-white border border-[#D4C3A3] rounded-lg font-medium text-[#2C1E16]"
              >
                {listA.map((m) => (
                  <option key={m.id} value={m.id}>
                    {getGenerationLabel(m.generation)} — {m.fullName}
                  </option>
                ))}
              </select>
            </div>

            {/* Swap Button */}
            <button
              type="button"
              onClick={() => {
                setIdA(idB);
                setIdB(idA);
              }}
              className="mx-auto p-2 rounded-xl border border-[#D4C3A3] bg-[#FAF5E8] hover:bg-[#F3E6CC] text-[#8B1E1E] cursor-pointer"
              title="Đổi vị trí A ↔ B"
            >
              <ArrowLeftRight className="w-4 h-4" />
            </button>

            {/* Person B Picker */}
            <div className="space-y-1.5">
              <label className="block font-bold text-[#8B1E1E]">
                Người thứ hai (B)
              </label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#8B6F4E] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={filterB}
                  onChange={(e) => setFilterB(e.target.value)}
                  placeholder="Lọc tên người B..."
                  className="w-full pl-8 pr-2.5 py-1.5 bg-white border border-[#D4C3A3] rounded-lg mb-1"
                />
              </div>
              <select
                value={idB}
                onChange={(e) => setIdB(e.target.value)}
                className="w-full px-2.5 py-2 bg-white border border-[#D4C3A3] rounded-lg font-medium text-[#2C1E16]"
              >
                {listB.map((m) => (
                  <option key={m.id} value={m.id}>
                    {getGenerationLabel(m.generation)} — {m.fullName}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Result Card */}
          {memberA && memberB && (
            <div className="rounded-2xl p-4 bg-gradient-to-br from-[#FAF3E3] to-[#FFFDF8] border-2 border-[#C9932B]/70 space-y-3 shadow-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-center">
                <div className="p-3 rounded-xl bg-white border border-[#E5D7BC]">
                  <div className="text-[11px] text-[#7A6855] mb-1">
                    <strong>{memberA.fullName}</strong> gọi{' '}
                    <strong>{memberB.fullName}</strong> là:
                  </div>
                  <div className="text-lg font-bold text-[#8B1E1E] font-serif-vn">
                    {result.aCallsB}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-white border border-[#E5D7BC]">
                  <div className="text-[11px] text-[#7A6855] mb-1">
                    <strong>{memberB.fullName}</strong> gọi{' '}
                    <strong>{memberA.fullName}</strong> là:
                  </div>
                  <div className="text-lg font-bold text-[#2B4C65] font-serif-vn">
                    {result.bCallsA}
                  </div>
                </div>
              </div>

              <p className="text-[12.5px] text-[#4A3328] leading-relaxed text-center">
                {result.explanation}
              </p>

              {result.pathIds.length > 0 && (
                <div className="pt-2 border-t border-[#E5D7BC] space-y-2">
                  <div className="text-[11px] font-bold text-[#7A6855] uppercase tracking-wider">
                    Đường liên kết huyết thống ({result.pathIds.length} nút):
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {result.pathIds.map((pid, idx) => {
                      const pm = memberMap.get(pid);
                      const isLca = pid === result.lcaId;
                      return (
                        <React.Fragment key={`${pid}-${idx}`}>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                              isLca
                                ? 'bg-[#8B1E1E] text-[#FDE68A] border-[#681212]'
                                : 'bg-white text-[#2C1E16] border-[#D4C3A3]'
                            }`}
                          >
                            {isLca ? '★ Tổ chung: ' : ''}
                            {pm?.fullName || pid}
                          </span>
                          {idx < result.pathIds.length - 1 && (
                            <span className="text-[#B8860B] font-bold">→</span>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            {result.pathIds.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  onHighlightPathOnTree(result.pathIds, idA);
                  onClose();
                }}
                className="px-4 py-2 rounded-xl bg-[#8B1E1E] hover:bg-[#681212] text-[#FEF3C7] font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <GitCommitHorizontal className="w-4 h-4" />
                <span>Nối đường A → B trên Sơ đồ cây</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-[#CBBBA0] bg-white hover:bg-[#FAF0DC] text-[#4A3328] font-semibold cursor-pointer"
            >
              Đóng
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
