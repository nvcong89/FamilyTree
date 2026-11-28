import React, { useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  CalendarHeart,
  ChevronDown,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Filter,
  Focus,
  GitBranch,
  ImageDown,
  KeyRound,
  LogIn,
  LogOut,
  Network,
  Printer,
  RotateCcw,
  Search,
  Shield,
  ShieldCheck,
  Upload,
  UserCog,
  UserPlus,
  Users,
} from 'lucide-react';
import type { AuthSession } from '../types/auth';
import type {
  FamilyMember,
  FamilyMetadata,
  TreeFilterOptions,
  ViewMode,
} from '../types/family';
import { getGenerationLabel, getTodayLunarSummary } from '../utils/lunar';
import { stripVietnameseAccents } from '../utils/treeLayout';

interface HeaderToolbarProps {
  metadata: FamilyMetadata;
  members: FamilyMember[];
  session: AuthSession | null;
  isAdmin: boolean;
  hasLocalEdits: boolean;
  onOpenAuthModal: (tab: 'login' | 'password') => void;
  onOpenUserManagement: () => void;
  onLogout: () => void;
  viewMode: ViewMode;
  onChangeViewMode: (mode: ViewMode) => void;
  filters: TreeFilterOptions;
  onChangeFilters: (next: TreeFilterOptions) => void;
  upcomingAnniversaryCount: number;
  onOpenAnniversaryModal: () => void;
  onOpenRelationshipModal: () => void;
  onOpenAddNewMember: () => void;
  onSelectSearchMember: (memberId: string) => void;
  onSearchQueryChange: (query: string) => void;
  onExportJson: () => void;
  onImportJson: (file: File) => void;
  onExportPng: () => void;
  onResetDefault: () => void;
  isExportingPng: boolean;
}

export const HeaderToolbar: React.FC<HeaderToolbarProps> = ({
  metadata,
  members,
  session,
  isAdmin,
  hasLocalEdits,
  onOpenAuthModal,
  onOpenUserManagement,
  onLogout,
  viewMode,
  onChangeViewMode,
  filters,
  onChangeFilters,
  upcomingAnniversaryCount,
  onOpenAnniversaryModal,
  onOpenRelationshipModal,
  onOpenAddNewMember,
  onSelectSearchMember,
  onSearchQueryChange,
  onExportJson,
  onImportJson,
  onExportPng,
  onResetDefault,
  isExportingPng,
}) => {
  const [searchText, setSearchText] = useState('');
  const [showDropdown, setShowDropdown] = useState(false);
  const [showFileMenu, setShowFileMenu] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const todayLunar = useMemo(() => getTodayLunarSummary(), []);

  const generationNumbers = useMemo(() => {
    const set = new Set<number>();
    members.forEach((m) => set.add(m.generation));
    return Array.from(set).sort((a, b) => a - b);
  }, [members]);

  const searchResults = useMemo(() => {
    const q = stripVietnameseAccents(searchText.trim());
    if (!q) return [];
    return members
      .filter((m) => {
        const hay = stripVietnameseAccents(
          `${m.fullName} ${m.otherName || ''} doi ${m.generation} ${(m.hoSo || []).join(' ')} ${
            m.branch || ''
          }`
        );
        return hay.includes(q);
      })
      .slice(0, 12);
  }, [members, searchText]);

  const handleSearchInput = (val: string) => {
    setSearchText(val);
    onSearchQueryChange(val);
    setShowDropdown(Boolean(val.trim()));
  };

  const isTreeMode = viewMode === 'top-down' || viewMode === 'left-right';

  return (
    <header className="no-print shrink-0 shadow-sm z-30">
      {/* Compact Primary Header */}
      <div className="bg-gradient-to-r from-[#5B0F0F] via-[#7A1818] to-[#5B0F0F] text-[#FBF5E6] px-3 sm:px-4 py-2 border-b-2 border-[#C9932B] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#FDE68A]/15 border border-[#E6B84C]/50 flex items-center justify-center shrink-0">
            <Network className="w-4 h-4 text-[#FDE68A]" />
          </div>
          <div className="min-w-0">
            <h1 className="text-sm sm:text-base font-bold text-[#FDE68A] truncate tracking-wide leading-tight">
              {metadata.title}
            </h1>
            <p className="text-[11px] text-[#F5D78E]/85 truncate hidden sm:block">
              {members.length} thành viên • Hôm nay ÂL:{' '}
              <strong className="text-white">{todayLunar.lunarStr}</strong> (
              {todayLunar.canChiYear})
            </p>
          </div>
        </div>

        {/* View Mode Switcher + Cultural Actions + Auth */}
        <div className="flex flex-wrap items-center gap-1.5">
          {/* 6 Presentation Modes */}
          <div className="flex items-center bg-black/25 rounded-lg p-0.5 border border-[#E6B84C]/30">
            {(
              [
                ['top-down', 'Cây dọc', GitBranch, 'Sơ đồ cây dọc'],
                ['left-right', 'Cây ngang', Network, 'Sơ đồ cây ngang'],
                ['focus', 'Tập trung', Focus, 'Phả hệ tập trung quanh cá nhân'],
                ['directory', 'Danh bạ', FileSpreadsheet, 'Danh bạ & Thống kê dòng họ'],
                ['book', 'Sách', BookOpen, 'Sách Gia Phả theo đời'],
                ['print', 'In A4', Printer, 'In Sách Gia Phả khổ A4'],
              ] as const
            ).map(([mode, label, Icon, title]) => (
              <button
                key={mode}
                type="button"
                onClick={() => onChangeViewMode(mode)}
                title={title}
                className={`px-2 py-1 rounded-md text-[11.5px] font-semibold flex items-center gap-1 transition-colors cursor-pointer ${
                  viewMode === mode
                    ? 'bg-[#FDE68A] text-[#5B0F0F]'
                    : 'text-[#FDE68A] hover:bg-white/10'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span className="hidden lg:inline">{label}</span>
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onOpenAnniversaryModal}
            className="px-2 py-1.5 rounded-lg bg-[#9F2B2B] hover:bg-[#B33333] border border-[#E6B84C]/40 text-[11.5px] font-semibold text-[#FEF3C7] flex items-center gap-1 cursor-pointer"
            title="Lịch Nhắc Ngày Giỗ Âm Lịch"
          >
            <CalendarHeart className="w-3.5 h-3.5 text-[#FDE68A]" />
            <span className="hidden sm:inline">Giỗ</span>
            {upcomingAnniversaryCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-[#D97706] text-white text-[10px] font-bold">
                {upcomingAnniversaryCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onOpenRelationshipModal}
            className="px-2 py-1.5 rounded-lg bg-[#9F2B2B] hover:bg-[#B33333] border border-[#E6B84C]/40 text-[11.5px] font-semibold text-[#FEF3C7] flex items-center gap-1 cursor-pointer"
            title="Tra cứu Vai Vế & Cách Xưng Hô"
          >
            <Users className="w-3.5 h-3.5 text-[#FDE68A]" />
            <span className="hidden sm:inline">Vai vế</span>
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={onOpenAddNewMember}
              className="px-2.5 py-1.5 rounded-lg bg-[#D97706] hover:bg-[#B45309] text-[11.5px] font-semibold text-white flex items-center gap-1 cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Thêm</span>
            </button>
          )}

          {/* Auth Status Pill */}
          {session ? (
            <div className="flex items-center gap-1 bg-black/25 border border-[#E6B84C]/35 rounded-lg px-2 py-1 text-[11px]">
              <span
                className={`inline-flex items-center gap-1 font-bold ${
                  isAdmin ? 'text-[#FDE68A]' : 'text-[#E5E7EB]'
                }`}
                title={`@${session.username} (${session.fullName})`}
              >
                {isAdmin ? (
                  <ShieldCheck className="w-3.5 h-3.5 text-[#FBBF24]" />
                ) : (
                  <Shield className="w-3.5 h-3.5 text-[#9CA3AF]" />
                )}
                <span
                  className={`px-1.5 py-0.2 rounded text-[10px] ${
                    isAdmin
                      ? 'bg-[#D97706] text-white'
                      : 'bg-white/15 text-[#FDE68A]'
                  }`}
                >
                  {isAdmin ? 'Admin' : 'Chỉ xem'}
                </span>
              </span>

              {isAdmin && (
                <button
                  type="button"
                  onClick={onOpenUserManagement}
                  className="p-1 rounded hover:bg-white/15 text-[#FDE68A] cursor-pointer"
                  title="Quản lý tài khoản & Phân quyền"
                >
                  <UserCog className="w-3.5 h-3.5" />
                </button>
              )}

              <button
                type="button"
                onClick={() => onOpenAuthModal('password')}
                className="p-1 rounded hover:bg-white/15 text-[#FDE68A] cursor-pointer"
                title="Đổi mật khẩu"
              >
                <KeyRound className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={onLogout}
                className="p-1 rounded hover:bg-white/15 text-[#FCA5A5] cursor-pointer"
                title="Đăng xuất"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1.5">
              <span
                className="hidden md:inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-black/20 border border-[#E6B84C]/25 text-[#FDE68A]/90 text-[11px] font-medium"
                title="Đang xem gia phả ở chế độ Khách (không cần đăng nhập)"
              >
                <Eye className="w-3 h-3" />
                <span>Khách • Chỉ xem</span>
              </span>
              <button
                type="button"
                onClick={() => onOpenAuthModal('login')}
                className="px-2.5 py-1.5 rounded-lg bg-[#FFFDF8] hover:bg-[#FEF3C7] text-[#5B0F0F] text-[11.5px] font-bold flex items-center gap-1 cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Đăng nhập</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Sleek Secondary Filter & File Bar (shown in Tree / Focus modes) */}
      {(isTreeMode || viewMode === 'focus') && (
        <div className="bg-[#FFFDF7] border-b border-[#E2D4BA] px-3 sm:px-4 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5 flex-1 min-w-[240px]">
            {/* Smart Search */}
            <div className="relative w-full sm:w-60">
              <Search className="w-3.5 h-3.5 text-[#8B6F4E] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchText}
                onChange={(e) => handleSearchInput(e.target.value)}
                onFocus={() => searchText.trim() && setShowDropdown(true)}
                onBlur={() => setTimeout(() => setShowDropdown(false), 180)}
                placeholder="Tìm tên, tên tự, đời, hộ số..."
                className="w-full pl-8 pr-2.5 py-1 bg-white border border-[#D4C3A3] rounded-lg text-xs text-[#2C1E16] placeholder-[#9C8A75] focus:outline-none focus:border-[#8B1E1E]"
              />
              {showDropdown && searchResults.length > 0 && (
                <div className="absolute left-0 right-0 mt-1 bg-[#FFFDF9] border border-[#D4C3A3] rounded-xl shadow-xl max-h-72 overflow-y-auto z-50 divide-y divide-[#F0E6D2]">
                  {searchResults.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onMouseDown={() => {
                        onSelectSearchMember(m.id);
                        setShowDropdown(false);
                      }}
                      className="w-full px-3 py-2 text-left hover:bg-[#FAF0DC] flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-[#2C1E16] truncate">
                          {m.fullName}
                        </div>
                        <div className="text-[10.5px] text-[#7A6855] truncate">
                          {getGenerationLabel(m.generation)}
                          {m.branch ? ` • ${m.branch}` : ''}
                          {m.hoSo?.length ? ` • Hộ ${m.hoSo.join(', ')}` : ''}
                        </div>
                      </div>
                      <span className="text-[10px] font-semibold text-[#8B1E1E] shrink-0">
                        Xem
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {isTreeMode && (
              <>
                <div className="flex items-center gap-1">
                  <Filter className="w-3.5 h-3.5 text-[#8B1E1E]" />
                  <select
                    value={filters.branchFilter}
                    onChange={(e) =>
                      onChangeFilters({
                        ...filters,
                        branchFilter: e.target.value,
                      })
                    }
                    className="py-1 px-2 bg-white border border-[#D4C3A3] rounded-lg text-xs text-[#2C1E16]"
                  >
                    <option value="all">Toàn họ</option>
                    <option value="Gốc (Đời 1)">Từ Đời 1 (Cụ Dự)</option>
                    <option value="Chi I">Chi I (Cụ Cẩn)</option>
                    <option value="Chi II">Chi II (Cụ Thủ)</option>
                  </select>
                </div>

                <select
                  value={String(filters.generationFilter)}
                  onChange={(e) =>
                    onChangeFilters({
                      ...filters,
                      generationFilter:
                        e.target.value === 'all' ? 'all' : Number(e.target.value),
                    })
                  }
                  className="py-1 px-2 bg-white border border-[#D4C3A3] rounded-lg text-xs text-[#2C1E16]"
                >
                  <option value="all">Mọi đời</option>
                  {generationNumbers.map((g) => (
                    <option key={g} value={g}>
                      Đến {getGenerationLabel(g)}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() =>
                    onChangeFilters({
                      ...filters,
                      mainLineOnly: !filters.mainLineOnly,
                    })
                  }
                  className={`px-2 py-1 rounded-lg border font-medium cursor-pointer ${
                    filters.mainLineOnly
                      ? 'bg-[#8B1E1E] text-[#FEF3C7] border-[#8B1E1E]'
                      : 'bg-white text-[#4A3328] border-[#D4C3A3] hover:bg-[#FAF0DC]'
                  }`}
                >
                  Đinh nam
                </button>

                <button
                  type="button"
                  onClick={() =>
                    onChangeFilters({
                      ...filters,
                      compactCards: !filters.compactCards,
                    })
                  }
                  className={`px-2 py-1 rounded-lg border font-medium flex items-center gap-1 cursor-pointer ${
                    filters.compactCards
                      ? 'bg-[#B8860B] text-white border-[#B8860B]'
                      : 'bg-white text-[#4A3328] border-[#D4C3A3] hover:bg-[#FAF0DC]'
                  }`}
                  title="Chế độ rút gọn chỉ hiện tên trên thẻ"
                >
                  {filters.compactCards ? (
                    <EyeOff className="w-3.5 h-3.5" />
                  ) : (
                    <Eye className="w-3.5 h-3.5" />
                  )}
                  <span className="hidden sm:inline">Rút gọn</span>
                </button>
              </>
            )}
          </div>

          {/* Grouped File & Export Dropdown */}
          <div className="relative flex items-center gap-1.5">
            {isTreeMode && (
              <button
                type="button"
                onClick={onExportPng}
                disabled={isExportingPng}
                className="px-2.5 py-1 rounded-lg bg-[#EFE6D5] hover:bg-[#E4D5BA] text-[#5B0F0F] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-60"
              >
                <ImageDown className="w-3.5 h-3.5" />
                <span>{isExportingPng ? 'Đang xuất...' : 'Ảnh PNG'}</span>
              </button>
            )}

            <div className="relative">
              <button
                type="button"
                onClick={() => setShowFileMenu((v) => !v)}
                onBlur={() => setTimeout(() => setShowFileMenu(false), 180)}
                className="relative px-2.5 py-1 rounded-lg bg-white hover:bg-[#FAF0DC] border border-[#D4C3A3] text-[#4A3328] font-semibold flex items-center gap-1 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Dữ liệu</span>
                {isAdmin && hasLocalEdits && (
                  <span
                    className="w-2 h-2 rounded-full bg-[#D97706]"
                    title="Có thay đổi chưa xuất ra src/data/gia_pha.json"
                  />
                )}
                <ChevronDown className="w-3 h-3" />
              </button>

              {showFileMenu && (
                <div className="absolute right-0 mt-1 w-60 bg-[#FFFDF9] border border-[#D4C3A3] rounded-xl shadow-xl z-50 py-1 divide-y divide-[#F0E6D2]">
                  <button
                    type="button"
                    onMouseDown={onExportJson}
                    className="w-full px-3 py-2 text-left hover:bg-[#FAF0DC] flex items-center gap-2 text-[#2C1E16] font-medium cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-[#8B1E1E] shrink-0" />
                    <span>
                      {isAdmin
                        ? 'Xuất gia_pha.json (để push Git)'
                        : 'Xuất sao lưu (.json)'}
                    </span>
                  </button>
                  {isAdmin && (
                    <>
                      <button
                        type="button"
                        onMouseDown={() => fileInputRef.current?.click()}
                        className="w-full px-3 py-2 text-left hover:bg-[#FAF0DC] flex items-center gap-2 text-[#2C1E16] font-medium cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5 text-[#2B4C65]" />
                        <span>Nhập tệp (.json)</span>
                      </button>
                      <button
                        type="button"
                        onMouseDown={onResetDefault}
                        className="w-full px-3 py-2 text-left hover:bg-red-50 flex items-center gap-2 text-red-700 font-medium cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Khôi phục dữ liệu gốc</span>
                      </button>
                    </>
                  )}
                </div>
              )}
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) onImportJson(f);
                  e.target.value = '';
                }}
              />
            </div>
          </div>
        </div>
      )}
    </header>
  );
};
