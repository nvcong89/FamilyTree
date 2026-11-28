import React, { useMemo, useState } from 'react';
import { BookOpen, Edit3, Printer, Search, ArrowLeft, Check } from 'lucide-react';
import type { FamilyMember, FamilyMetadata } from '../types/family';
import { computeMemberAgeLabel, getGenerationLabel } from '../utils/lunar';
import { stripVietnameseAccents } from '../utils/treeLayout';

interface FamilyBookViewProps {
  metadata: FamilyMetadata;
  members: FamilyMember[];
  isPrintMode: boolean;
  isAdmin: boolean;
  onUpdatePreface: (preface: string) => void;
  onSelectMember: (memberId: string) => void;
  onBackToTree: () => void;
}

export const FamilyBookView: React.FC<FamilyBookViewProps> = ({
  metadata,
  members,
  isPrintMode,
  isAdmin,
  onUpdatePreface,
  onSelectMember,
  onBackToTree,
}) => {
  const [search, setSearch] = useState('');
  const [selectedChapterGen, setSelectedChapterGen] = useState<string>('1');
  const [editingPreface, setEditingPreface] = useState(false);
  const [prefaceDraft, setPrefaceDraft] = useState(metadata.preface);

  const memberMap = useMemo(
    () => new Map(members.map((m) => [m.id, m])),
    [members]
  );

  const childrenMap = useMemo(() => {
    const map = new Map<string, FamilyMember[]>();
    for (const m of members) {
      if (!m.parentId) continue;
      const list = map.get(m.parentId) || [];
      list.push(m);
      map.set(m.parentId, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.childOrder - b.childOrder);
    }
    return map;
  }, [members]);

  const chapters = useMemo(() => {
    const q = stripVietnameseAccents(search.trim());
    const byGen = new Map<number, FamilyMember[]>();

    for (const m of members) {
      if (q) {
        const hay = stripVietnameseAccents(
          `${m.fullName} ${m.otherName || ''} ${m.branch || ''} ${m.biography || ''} ${
            m.burialPlace || ''
          } ${(m.hoSo || []).join(' ')}`
        );
        if (!hay.includes(q)) continue;
      }
      const arr = byGen.get(m.generation) || [];
      arr.push(m);
      byGen.set(m.generation, arr);
    }

    return Array.from(byGen.entries())
      .sort(([ga], [gb]) => ga - gb)
      .map(([gen, list]) => ({
        generation: gen,
        label: getGenerationLabel(gen),
        members: list.sort((a, b) => {
          const orderA = a.lineageType === 'dau' || a.lineageType === 're' ? 1 : 0;
          const orderB = b.lineageType === 'dau' || b.lineageType === 're' ? 1 : 0;
          if (orderA !== orderB) return orderA - orderB;
          return a.childOrder - b.childOrder || a.fullName.localeCompare(b.fullName, 'vi');
        }),
      }));
  }, [members, search]);

  const generationStats = useMemo(() => {
    const gens = new Map<
      number,
      { total: number; dinh: number; nu: number; daure: number; ngoai: number }
    >();
    for (const m of members) {
      const s = gens.get(m.generation) || {
        total: 0,
        dinh: 0,
        nu: 0,
        daure: 0,
        ngoai: 0,
      };
      s.total += 1;
      if (m.lineageType === 'tien_to' || m.lineageType === 'dinh_nam') s.dinh += 1;
      else if (m.lineageType === 'nu_toc') s.nu += 1;
      else if (m.lineageType === 'dau' || m.lineageType === 're') s.daure += 1;
      else s.ngoai += 1;
      gens.set(m.generation, s);
    }
    return Array.from(gens.entries()).sort(([a], [b]) => a - b);
  }, [members]);

  return (
    <div
      className={`${
        isPrintMode ? 'print-only-container' : ''
      } flex-1 overflow-y-auto bg-[#EFE7D6]`}
    >
      {/* Top Action Bar (hidden when printing) */}
      <div className="no-print sticky top-0 z-20 bg-[#FFFDF8]/95 backdrop-blur-sm border-b border-[#D9C7A7] px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2.5 shadow-xs">
        <div className="flex items-center gap-2.5">
          {isPrintMode && (
            <button
              type="button"
              onClick={onBackToTree}
              className="px-3 py-1.5 rounded-lg border border-[#CBBBA0] bg-white hover:bg-[#FAF0DC] text-xs font-semibold text-[#4A3328] flex items-center gap-1 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Về Sơ đồ</span>
            </button>
          )}
          <div className="flex items-center gap-1.5 text-sm font-bold text-[#8B1E1E]">
            <BookOpen className="w-4 h-4" />
            <span>
              {isPrintMode
                ? 'Chế độ In Sách Gia Phả (Khổ A4)'
                : 'Sách Gia Phả — Phả Ký Theo Từng Đời'}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isPrintMode && (
            <div className="relative w-56">
              <Search className="w-3.5 h-3.5 text-[#8B6F4E] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Lọc trong Sách Gia Phả..."
                className="w-full pl-8 pr-2.5 py-1.5 bg-white border border-[#D4C3A3] rounded-lg text-xs"
              />
            </div>
          )}

          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                setPrefaceDraft(metadata.preface);
                setEditingPreface((v) => !v);
              }}
              className="px-3 py-1.5 rounded-lg border border-[#CBBBA0] bg-white hover:bg-[#FAF0DC] text-xs font-semibold text-[#4A3328] flex items-center gap-1 cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>Sửa Lời nói đầu</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => window.print()}
            className="px-3.5 py-1.5 rounded-lg bg-[#8B1E1E] hover:bg-[#681212] text-[#FEF3C7] text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>In Sách Gia Phả (Ctrl + P)</span>
          </button>
        </div>
      </div>

      {/* Inline Preface Editor */}
      {editingPreface && (
        <div className="no-print max-w-[210mm] mx-auto mt-4 bg-[#FFFDF8] border-2 border-[#C9932B] rounded-xl p-4 space-y-2 shadow-md">
          <label className="block text-xs font-bold text-[#8B1E1E]">
            Chỉnh sửa Lời nói đầu (sẽ hiển thị trên trang đầu cuốn Sách Gia Phả):
          </label>
          <textarea
            rows={4}
            value={prefaceDraft}
            onChange={(e) => setPrefaceDraft(e.target.value)}
            className="w-full p-3 border border-[#D4C3A3] rounded-lg text-sm bg-white"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditingPreface(false)}
              className="px-3 py-1.5 rounded-lg border border-[#CBBBA0] text-xs font-semibold cursor-pointer"
            >
              Đóng
            </button>
            <button
              type="button"
              onClick={() => {
                onUpdatePreface(prefaceDraft);
                setEditingPreface(false);
              }}
              className="px-3 py-1.5 rounded-lg bg-[#8B1E1E] text-[#FEF3C7] text-xs font-semibold flex items-center gap-1 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Lưu Lời nói đầu</span>
            </button>
          </div>
        </div>
      )}

      {/* A4 Document Pages */}
      <div className="max-w-[210mm] mx-auto my-6 space-y-6 print:my-0 print:space-y-0">
        {/* COVER PAGE */}
        <section className="bg-[#FFFDF9] print:bg-white shadow-lg print:shadow-none border border-[#D9C7A7] print:border-0 p-10 sm:p-14 min-h-[265mm] flex flex-col justify-between text-center">
          <div className="border-4 border-double border-[#8B1E1E] p-8 sm:p-12 flex-1 flex flex-col justify-between">
            <div className="space-y-2">
              <p className="text-xs uppercase tracking-[0.28em] text-[#8B1E1E] font-bold">
                Kính Cẩn Lưu Truyền Hậu Thế
              </p>
              <div className="w-24 h-0.5 bg-[#C9932B] mx-auto" />
            </div>

            <div className="space-y-5 my-12">
              <div className="text-sm font-semibold text-[#6B5B4D] tracking-widest uppercase">
                Gia Phả Truyền Thống Việt Nam
              </div>
              <h1 className="text-3xl sm:text-5xl font-extrabold text-[#8B1E1E] leading-tight">
                GIA PHẢ
                <br />
                {metadata.clanName.toUpperCase()}
              </h1>
              <div className="w-32 h-1 bg-gradient-to-r from-transparent via-[#C9932B] to-transparent mx-auto" />
              <p className="text-base sm:text-lg font-medium text-[#3E2723]">
                {metadata.location}
              </p>
              <p className="text-sm text-[#6B5B4D]">
                Từ đường dòng họ: {metadata.ancestralHall}
              </p>
            </div>

            <div className="space-y-2 text-xs text-[#5C4938]">
              <p className="font-semibold">
                Tổng hợp & Chỉnh lý từ Phả đồ 1818–2018 và Sổ Gia Phả 2020
              </p>
              <p>Tổng số thành viên ghi nhận: {members.length} vị</p>
            </div>
          </div>
        </section>

        {/* PREFACE & SUMMARY TABLE PAGE */}
        <section className="print-page-break bg-[#FFFDF9] print:bg-white shadow-lg print:shadow-none border border-[#D9C7A7] print:border-0 p-8 sm:p-12 space-y-8">
          <div>
            <h2 className="text-2xl font-bold text-[#8B1E1E] border-b-2 border-[#C9932B] pb-2 mb-4">
              I. LỜI NÓI ĐẦU
            </h2>
            <p className="text-sm leading-7 text-[#2C1E16] whitespace-pre-line text-justify">
              {metadata.preface}
            </p>
          </div>

          {metadata.council2018.length > 0 && (
            <div>
              <h3 className="text-base font-bold text-[#8B1E1E] mb-2">
                Hội đồng Gia tộc (nhiệm kỳ lập Phả đồ 2018)
              </h3>
              <ul className="list-disc pl-5 text-sm space-y-1 text-[#3E2723]">
                {metadata.council2018.map((c, idx) => (
                  <li key={idx}>
                    <strong>{c.role}:</strong> {c.name}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div>
            <h2 className="text-2xl font-bold text-[#8B1E1E] border-b-2 border-[#C9932B] pb-2 mb-4">
              II. PHẢ ĐỒ TÓM TẮT THEO TỪNG ĐỜI
            </h2>
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-[#8B1E1E] text-[#FEF3C7]">
                  <th className="border border-[#8B1E1E] px-3 py-2 text-left">
                    Thế hệ
                  </th>
                  <th className="border border-[#8B1E1E] px-3 py-2 text-center">
                    Tổng số
                  </th>
                  <th className="border border-[#8B1E1E] px-3 py-2 text-center">
                    Tiền Tổ / Đinh nam
                  </th>
                  <th className="border border-[#8B1E1E] px-3 py-2 text-center">
                    Nữ tộc
                  </th>
                  <th className="border border-[#8B1E1E] px-3 py-2 text-center">
                    Dâu / Rể
                  </th>
                  <th className="border border-[#8B1E1E] px-3 py-2 text-center">
                    Ngoại tộc
                  </th>
                </tr>
              </thead>
              <tbody>
                {generationStats.map(([g, st]) => (
                  <tr key={g} className="even:bg-[#FAF5E8]">
                    <td className="border border-[#D9C7A7] px-3 py-1.5 font-bold text-[#2C1E16]">
                      {getGenerationLabel(g)}
                    </td>
                    <td className="border border-[#D9C7A7] px-3 py-1.5 text-center font-semibold">
                      {st.total}
                    </td>
                    <td className="border border-[#D9C7A7] px-3 py-1.5 text-center">
                      {st.dinh}
                    </td>
                    <td className="border border-[#D9C7A7] px-3 py-1.5 text-center">
                      {st.nu}
                    </td>
                    <td className="border border-[#D9C7A7] px-3 py-1.5 text-center">
                      {st.daure}
                    </td>
                    <td className="border border-[#D9C7A7] px-3 py-1.5 text-center">
                      {st.ngoai}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* DETAILED CHAPTERS BY GENERATION */}
        {!isPrintMode && !search.trim() && (
          <div className="no-print bg-[#FFFDF9] border border-[#D9C7A7] rounded-xl p-3 flex flex-wrap items-center gap-1.5 text-xs">
            <span className="font-bold text-[#8B1E1E] mr-1">Chọn chương đọc nhanh:</span>
            <button
              type="button"
              onClick={() => setSelectedChapterGen('all')}
              className={`px-2.5 py-1 rounded-lg border font-semibold cursor-pointer ${
                selectedChapterGen === 'all'
                  ? 'bg-[#8B1E1E] text-[#FEF3C7] border-[#8B1E1E]'
                  : 'bg-white text-[#4A3328] border-[#D4C3A3] hover:bg-[#FAF0DC]'
              }`}
            >
              Tất cả ({chapters.length} chương)
            </button>
            {chapters.map((ch) => (
              <button
                key={`pill-${ch.generation}`}
                type="button"
                onClick={() => setSelectedChapterGen(String(ch.generation))}
                className={`px-2.5 py-1 rounded-lg border font-semibold cursor-pointer ${
                  selectedChapterGen === String(ch.generation)
                    ? 'bg-[#8B1E1E] text-[#FEF3C7] border-[#8B1E1E]'
                    : 'bg-white text-[#4A3328] border-[#D4C3A3] hover:bg-[#FAF0DC]'
                }`}
              >
                {ch.label} ({ch.members.length})
              </button>
            ))}
          </div>
        )}

        {chapters
          .filter(
            (ch) =>
              isPrintMode ||
              Boolean(search.trim()) ||
              selectedChapterGen === 'all' ||
              String(ch.generation) === selectedChapterGen
          )
          .map((chapter) => (
          <section
            key={chapter.generation}
            className="print-page-break bg-[#FFFDF9] print:bg-white shadow-lg print:shadow-none border border-[#D9C7A7] print:border-0 p-8 sm:p-12 space-y-4"
          >
            <div className="border-b-2 border-[#8B1E1E] pb-2 flex items-baseline justify-between">
              <h2 className="text-xl sm:text-2xl font-bold text-[#8B1E1E]">
                PHẢ KÝ: {chapter.label.toUpperCase()}
              </h2>
              <span className="text-xs font-semibold text-[#6B5B4D]">
                {chapter.members.length} vị
              </span>
            </div>

            <div className="divide-y divide-[#EAE0CC]">
              {chapter.members.map((m, idx) => {
                const father = m.fatherId ? memberMap.get(m.fatherId) : undefined;
                const mother = m.motherId ? memberMap.get(m.motherId) : undefined;
                const kids = childrenMap.get(m.id) || [];
                const age = computeMemberAgeLabel(m);

                return (
                  <article
                    key={m.id}
                    className="print-avoid-break py-3.5 text-xs sm:text-[13px] space-y-1"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onSelectMember(m.id)}
                        className="font-bold text-sm text-[#8B1E1E] hover:underline text-left cursor-pointer print:no-underline"
                      >
                        {idx + 1}. {m.fullName}
                        {m.otherName ? ` (Tự/Hiệu: ${m.otherName})` : ''}
                      </button>
                      <span className="text-[11px] text-[#6B5B4D] font-medium">
                        {[
                          m.branch,
                          m.hoSo?.length ? `Hộ ${m.hoSo.join(', ')}` : '',
                          m.isAlive ? 'Còn sống' : age || 'Đã mất',
                        ]
                          .filter(Boolean)
                          .join(' • ')}
                      </span>
                    </div>

                    <div className="text-[#3E2723] leading-relaxed pl-3 border-l-2 border-[#E2D4BA] space-y-0.5">
                      {(father || mother) && (
                        <div>
                          <span className="font-semibold">Song thân:</span>{' '}
                          {[
                            father ? `Cha ${father.fullName}` : '',
                            mother ? `Mẹ ${mother.fullName}` : '',
                          ]
                            .filter(Boolean)
                            .join(' — ')}
                        </div>
                      )}

                      {(m.birthDateSolar || m.deathDateLunar || m.deathDateSolar) && (
                        <div>
                          {m.birthDateSolar && (
                            <span className="mr-3">
                              <strong>Sinh:</strong> {m.birthDateSolar}
                              {m.birthDateLunar ? ` (ÂL ${m.birthDateLunar})` : ''}
                            </span>
                          )}
                          {(m.deathDateLunar || m.deathDateSolar) && (
                            <span>
                              <strong>Mất:</strong>{' '}
                              {m.deathDateLunar ? `${m.deathDateLunar} ÂL` : ''}{' '}
                              {m.deathDateSolar ? `(DL ${m.deathDateSolar})` : ''}
                            </span>
                          )}
                        </div>
                      )}

                      {m.spouses.length > 0 && (
                        <div>
                          <span className="font-semibold">
                            {m.gender === 'male' ? 'Phu nhân' : 'Phu quân'}:
                          </span>{' '}
                          {m.spouses
                            .map((sp) =>
                              m.spouses.length > 1
                                ? `(${sp.marriageOrder}) ${sp.fullName}`
                                : sp.fullName
                            )
                            .join('; ')}
                        </div>
                      )}

                      {kids.length > 0 && (
                        <div>
                          <span className="font-semibold">Hậu duệ ({kids.length}):</span>{' '}
                          {kids.map((k) => k.fullName).join(', ')}
                        </div>
                      )}

                      {m.burialPlace && (
                        <div>
                          <span className="font-semibold">Phần mộ:</span>{' '}
                          {m.burialPlace}
                        </div>
                      )}

                      {m.biography && (
                        <div className="italic text-[#5C4938]">{m.biography}</div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
};
