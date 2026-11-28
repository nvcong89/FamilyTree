import React, { useMemo, useState } from 'react';
import { BarChart3, Search, Users } from 'lucide-react';
import type { FamilyMember, LineageType } from '../types/family';
import { getGenerationLabel } from '../utils/lunar';
import { stripVietnameseAccents } from '../utils/treeLayout';

interface DirectoryStatsViewProps {
  members: FamilyMember[];
  onSelectMember: (memberId: string) => void;
}

const ROLE_TEXT: Record<LineageType, string> = {
  tien_to: 'Tiền Tổ',
  dinh_nam: 'Đinh nam',
  nu_toc: 'Nữ tộc',
  dau: 'Con dâu',
  re: 'Con rể',
  ngoai_toc: 'Ngoại tộc',
};

const PAGE_SIZE = 60;

export const DirectoryStatsView: React.FC<DirectoryStatsViewProps> = ({
  members,
  onSelectMember,
}) => {
  const [query, setQuery] = useState('');
  const [genFilter, setGenFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [page, setPage] = useState(1);

  const memberMap = useMemo(
    () => new Map(members.map((m) => [m.id, m])),
    [members]
  );

  const stats = useMemo(() => {
    let dinh = 0;
    let nu = 0;
    let dauRe = 0;
    let ngoai = 0;
    let alive = 0;
    const byGen = new Map<number, number>();

    for (const m of members) {
      if (m.isAlive) alive += 1;
      if (m.lineageType === 'tien_to' || m.lineageType === 'dinh_nam') dinh += 1;
      else if (m.lineageType === 'nu_toc') nu += 1;
      else if (m.lineageType === 'dau' || m.lineageType === 're') dauRe += 1;
      else ngoai += 1;

      byGen.set(m.generation, (byGen.get(m.generation) || 0) + 1);
    }

    const genBars = Array.from(byGen.entries()).sort(([a], [b]) => a - b);
    const maxGenCount = Math.max(1, ...genBars.map(([, c]) => c));

    return { dinh, nu, dauRe, ngoai, alive, genBars, maxGenCount };
  }, [members]);

  const filtered = useMemo(() => {
    const q = stripVietnameseAccents(query.trim());
    return members.filter((m) => {
      if (genFilter !== 'all' && String(m.generation) !== genFilter) return false;
      if (typeFilter !== 'all' && m.lineageType !== typeFilter) return false;
      if (q) {
        const hay = stripVietnameseAccents(
          `${m.fullName} ${m.otherName || ''} ${m.branch || ''} ${(m.hoSo || []).join(' ')} ${
            m.burialPlace || ''
          } ${m.biography || ''}`
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [members, query, genFilter, typeFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  );

  return (
    <div className="flex-1 overflow-y-auto bg-[#F9F4E8] p-4 sm:p-6">
      <div className="max-w-6xl mx-auto space-y-5">
        {/* Top Summary Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            { label: 'Tổng thành viên', val: members.length, cls: 'text-[#8B1E1E]' },
            { label: 'Tiền Tổ & Đinh nam', val: stats.dinh, cls: 'text-[#2B4C65]' },
            { label: 'Nữ tộc', val: stats.nu, cls: 'text-[#9B3D4C]' },
            { label: 'Con dâu / Con rể', val: stats.dauRe, cls: 'text-[#6B21A8]' },
            { label: 'Ngoại tộc', val: stats.ngoai, cls: 'text-[#4B5563]' },
            { label: 'Đang còn sống', val: stats.alive, cls: 'text-[#1E563B]' },
          ].map((card) => (
            <div
              key={card.label}
              className="bg-[#FFFDF8] border border-[#E2D4BA] rounded-xl p-3 shadow-xs"
            >
              <div className={`text-2xl font-bold font-serif-vn ${card.cls}`}>
                {card.val}
              </div>
              <div className="text-[11px] font-medium text-[#6B5B4D] mt-0.5">
                {card.label}
              </div>
            </div>
          ))}
        </div>

        {/* Generation Distribution Bar Chart */}
        <div className="bg-[#FFFDF8] border border-[#E2D4BA] rounded-2xl p-4 shadow-xs">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#8B1E1E] uppercase tracking-wider mb-3">
            <BarChart3 className="w-4 h-4" />
            <span>Phân bổ nhân khẩu theo từng Đời</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 lg:grid-cols-10 gap-2.5">
            {stats.genBars.map(([gen, count]) => {
              const pct = Math.max(8, Math.round((count / stats.maxGenCount) * 100));
              return (
                <button
                  key={gen}
                  type="button"
                  onClick={() => {
                    setGenFilter(genFilter === String(gen) ? 'all' : String(gen));
                    setPage(1);
                  }}
                  className={`p-2 rounded-xl border text-left transition-colors cursor-pointer ${
                    genFilter === String(gen)
                      ? 'border-[#8B1E1E] bg-[#FFF8EB]'
                      : 'border-[#EDE2CC] bg-[#FAF5E8]/60 hover:bg-[#FAF0DC]'
                  }`}
                >
                  <div className="text-[10.5px] font-bold text-[#8B1E1E] truncate">
                    {gen <= 0 ? `T.Tổ (${gen})` : `Đời ${gen}`}
                  </div>
                  <div className="h-14 flex items-end my-1.5">
                    <div
                      style={{ height: `${pct}%` }}
                      className="w-full rounded-t-md bg-gradient-to-t from-[#8B1E1E] to-[#C9932B]"
                    />
                  </div>
                  <div className="text-xs font-bold text-[#2C1E16]">
                    {count} vị
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Searchable Directory Table */}
        <div className="bg-[#FFFDF8] border border-[#E2D4BA] rounded-2xl shadow-xs overflow-hidden">
          <div className="p-3.5 border-b border-[#E5D7BC] bg-[#FAF5E8] flex flex-wrap items-center justify-between gap-2.5 text-xs">
            <div className="flex items-center gap-2 font-bold text-[#8B1E1E]">
              <Users className="w-4 h-4" />
              <span>Danh bạ thành viên ({filtered.length})</span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-56">
                <Search className="w-3.5 h-3.5 text-[#8B6F4E] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Tìm tên, hộ số, phần mộ..."
                  className="w-full pl-8 pr-2.5 py-1.5 bg-white border border-[#D4C3A3] rounded-lg"
                />
              </div>

              <select
                value={genFilter}
                onChange={(e) => {
                  setGenFilter(e.target.value);
                  setPage(1);
                }}
                className="px-2.5 py-1.5 bg-white border border-[#D4C3A3] rounded-lg"
              >
                <option value="all">Tất cả các đời</option>
                {stats.genBars.map(([g]) => (
                  <option key={g} value={String(g)}>
                    {getGenerationLabel(g)}
                  </option>
                ))}
              </select>

              <select
                value={typeFilter}
                onChange={(e) => {
                  setTypeFilter(e.target.value);
                  setPage(1);
                }}
                className="px-2.5 py-1.5 bg-white border border-[#D4C3A3] rounded-lg"
              >
                <option value="all">Tất cả vai trò</option>
                {Object.entries(ROLE_TEXT).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#8B1E1E] text-[#FEF3C7]">
                  <th className="px-3 py-2.5">#</th>
                  <th className="px-3 py-2.5">Họ và tên</th>
                  <th className="px-3 py-2.5">Đời</th>
                  <th className="px-3 py-2.5">Chi / Nhánh</th>
                  <th className="px-3 py-2.5">Vai trò</th>
                  <th className="px-3 py-2.5">Sinh / Mất</th>
                  <th className="px-3 py-2.5">Song thân</th>
                  <th className="px-3 py-2.5">Hộ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE5D0]">
                {pageItems.map((m, i) => {
                  const fa = m.fatherId ? memberMap.get(m.fatherId) : undefined;
                  const mo = m.motherId ? memberMap.get(m.motherId) : undefined;
                  return (
                    <tr
                      key={m.id}
                      onClick={() => onSelectMember(m.id)}
                      className="hover:bg-[#FFF8EB] cursor-pointer"
                    >
                      <td className="px-3 py-2 text-[#7A6855]">
                        {(safePage - 1) * PAGE_SIZE + i + 1}
                      </td>
                      <td className="px-3 py-2 font-bold text-[#8B1E1E]">
                        {m.fullName}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        {getGenerationLabel(m.generation)}
                      </td>
                      <td className="px-3 py-2">{m.branch || '—'}</td>
                      <td className="px-3 py-2">
                        {m.lineageType ? ROLE_TEXT[m.lineageType] : '—'}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        {m.birthDateSolar || '—'} /{' '}
                        {m.deathDateLunar
                          ? `${m.deathDateLunar} ÂL`
                          : m.isAlive
                            ? 'Còn sống'
                            : 'Đã mất'}
                      </td>
                      <td className="px-3 py-2 text-[#5C4938]">
                        {[fa?.fullName, mo?.fullName].filter(Boolean).join(' • ') ||
                          '—'}
                      </td>
                      <td className="px-3 py-2">
                        {m.hoSo?.join(', ') || '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="p-3 border-t border-[#E5D7BC] bg-[#FAF5E8] flex items-center justify-between text-xs">
              <span>
                Trang {safePage} / {totalPages}
              </span>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-2.5 py-1 rounded-lg bg-white border border-[#D4C3A3] disabled:opacity-40 cursor-pointer"
                >
                  Trước
                </button>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="px-2.5 py-1 rounded-lg bg-white border border-[#D4C3A3] disabled:opacity-40 cursor-pointer"
                >
                  Sau
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
