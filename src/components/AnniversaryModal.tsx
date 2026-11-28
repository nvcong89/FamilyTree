import React, { useMemo, useState } from 'react';
import { CalendarHeart, Clock, Search, X } from 'lucide-react';
import type { FamilyMember } from '../types/family';
import {
  getGenerationLabel,
  getNextLunarAnniversary,
  getTodayLunarSummary,
  type NextAnniversaryInfo,
} from '../utils/lunar';
import { stripVietnameseAccents } from '../utils/treeLayout';

interface AnniversaryItem {
  member: FamilyMember;
  info: NextAnniversaryInfo;
}

interface AnniversaryModalProps {
  isOpen: boolean;
  members: FamilyMember[];
  onClose: () => void;
  onSelectMember: (memberId: string) => void;
}

export const AnniversaryModal: React.FC<AnniversaryModalProps> = ({
  isOpen,
  members,
  onClose,
  onSelectMember,
}) => {
  const [query, setQuery] = useState('');
  const [windowDays, setWindowDays] = useState<'all' | '30' | '90'>('all');

  const todayLunar = useMemo(() => getTodayLunarSummary(), []);

  const anniversaries = useMemo<AnniversaryItem[]>(() => {
    const items: AnniversaryItem[] = [];
    for (const m of members) {
      if (m.isAlive || !m.deathDateLunar) continue;
      const info = getNextLunarAnniversary(m.deathDateLunar);
      if (!info) continue;
      items.push({ member: m, info });
    }
    items.sort(
      (a, b) =>
        a.info.daysRemaining - b.info.daysRemaining ||
        a.member.generation - b.member.generation
    );
    return items;
  }, [members]);

  const filtered = useMemo(() => {
    const q = stripVietnameseAccents(query.trim());
    return anniversaries.filter(({ member, info }) => {
      if (windowDays === '30' && info.daysRemaining > 30) return false;
      if (windowDays === '90' && info.daysRemaining > 90) return false;
      if (q) {
        const hay = stripVietnameseAccents(
          `${member.fullName} ${info.lunarFormatted} ${info.solarDateFormatted} ${
            member.branch || ''
          } ${member.burialPlace || ''}`
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [anniversaries, query, windowDays]);

  if (!isOpen) return null;

  return (
    <div className="no-print fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
      <div className="bg-[#FFFDF8] border-2 border-[#C9932B] rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="bg-gradient-to-r from-[#5B0F0F] to-[#8B1E1E] text-[#FDE68A] px-5 py-3.5 flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2">
              <CalendarHeart className="w-5 h-5" />
              <h3 className="font-bold text-base">
                Lịch Nhắc Ngày Giỗ & Sự Kiện Dòng Họ (Âm Lịch)
              </h3>
            </div>
            <p className="text-[11.5px] text-[#FDE68A]/85 mt-0.5">
              Hôm nay: Dương lịch {todayLunar.solarStr} • Âm lịch{' '}
              <strong>{todayLunar.lunarStr}</strong> ({todayLunar.canChiYear})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-white/15 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 border-b border-[#E5D7BC] bg-[#FAF5E8] flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-[#8B6F4E] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm tên cụ, tháng âm lịch, phần mộ..."
              className="w-full pl-8 pr-3 py-1.5 bg-white border border-[#D4C3A3] rounded-lg"
            />
          </div>

          <div className="flex items-center gap-1.5">
            {(
              [
                ['all', `Tất cả (${anniversaries.length})`],
                ['30', '30 ngày tới'],
                ['90', '90 ngày tới'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setWindowDays(val)}
                className={`px-2.5 py-1.5 rounded-lg border font-semibold cursor-pointer ${
                  windowDays === val
                    ? 'bg-[#8B1E1E] text-[#FEF3C7] border-[#8B1E1E]'
                    : 'bg-white text-[#4A3328] border-[#D4C3A3] hover:bg-[#F3E6CC]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-[#EFE5D0]">
          {filtered.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#7A6855]">
              Không có ngày giỗ nào phù hợp bộ lọc hiện tại.
            </div>
          ) : (
            filtered.map(({ member, info }) => {
              const isSoon = info.daysRemaining <= 14;
              return (
                <div
                  key={member.id}
                  onClick={() => {
                    onSelectMember(member.id);
                    onClose();
                  }}
                  className="px-5 py-3 hover:bg-[#FAF3E3] flex flex-wrap items-center justify-between gap-3 cursor-pointer transition-colors"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold ${
                          info.isToday
                            ? 'bg-[#8B1E1E] text-[#FDE68A]'
                            : isSoon
                              ? 'bg-[#D97706] text-white'
                              : 'bg-[#EFE6D5] text-[#5C4938]'
                        }`}
                      >
                        <Clock className="w-3 h-3" />
                        {info.isToday
                          ? 'Hôm nay'
                          : `Còn ${info.daysRemaining} ngày`}
                      </span>
                      <span className="font-bold text-sm text-[#2C1E16]">
                        Giỗ cụ {member.fullName}
                      </span>
                      <span className="text-[11px] text-[#8B1E1E] font-medium">
                        ({getGenerationLabel(member.generation)}
                        {member.branch ? ` • ${member.branch}` : ''})
                      </span>
                    </div>

                    <div className="text-xs text-[#6B5B4D] mt-1 flex flex-wrap gap-x-4 gap-y-0.5">
                      <span>
                        Ngày giỗ:{' '}
                        <strong className="text-[#8B1E1E]">
                          {info.lunarFormatted}
                        </strong>
                      </span>
                      <span>
                        Quy đổi Dương lịch:{' '}
                        <strong>{info.solarDateFormatted}</strong>
                      </span>
                      {member.burialPlace && (
                        <span className="truncate">
                          Mộ phần: {member.burialPlace}
                        </span>
                      )}
                    </div>
                  </div>

                  <span className="text-xs font-semibold text-[#8B1E1E] shrink-0">
                    Xem hồ sơ →
                  </span>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
