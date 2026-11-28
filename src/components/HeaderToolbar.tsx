import React, { useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  CalendarHeart,
  Download,
  Eye,
  EyeOff,
  Filter,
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
  onOpenAuthModal: (tab: 'login' | 'register' | 'password') => void;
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

  return (
    <header className="no-print shrink-0 shadow-md z-30">
      {/* Top Royal Crimson & Wood Bar */}
      <div className="bg-gradient-to-r from-[#5B0F0F] via-[#7A1818] to-[#5B0F0F] text-[#FBF5E6] px-4 py-2.5 border-b-2 border-[#C9932B] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#FDE68A]/15 border border-[#E6B84C]/50 flex items-center justify-center shrink-0">
            <Network className="w-5 h-5 text-[#FDE68A]" />
          </div>
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-bold text-[#FDE68A] truncate tracking-wide">
              {metadata.title}
            </h1>
            <p className="text-[11.5px] text-[#F5D78E]/90 truncate">
              {metadata.location} • {members.length} thành viên
            </p>
          </div>
        </div>

        {/* Right Cultural Utilities & Mode Switcher */}
        <div className="flex flex-wrap items-center gap-2">
          <div
            className="hidden xl:flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-black/25 border border-[#E6B84C]/30 text-[11.5px] text-[#FDE68A]"
            title={`Dương lịch: ${todayLunar.solarStr}`}
          >
            <span>Âm lịch hôm nay:</span>
            <strong className="text-white">{todayLunar.lunarStr}</strong>
            <span className="opacity-80">({todayLunar.canChiYear})</span>
          </div>

          <button
            type="button"
            onClick={onOpenAnniversaryModal}
            className="relative px-2.5 py-1.5 rounded-lg bg-[#9F2B2B] hover:bg-[#B33333] border border-[#E6B84C]/40 text-xs font-semibold text-[#FEF3C7] flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <CalendarHeart className="w-3.5 h-3.5 text-[#FDE68A]" />
            <span>Ngày Giỗ</span>
            {upcomingAnniversaryCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-[#D97706] text-white text-[10px] font-bold">
                {upcomingAnniversaryCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onOpenRelationshipModal}
            className="px-2.5 py-1.5 rounded-lg bg-[#9F2B2B] hover:bg-[#B33333] border border-[#E6B84C]/40 text-xs font-semibold text-[#FEF3C7] flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Users className="w-3.5 h-3.5 text-[#FDE68A]" />
            <span>Tra Vai Vế</span>
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={onOpenAddNewMember}
              className="px-2.5 py-1.5 rounded-lg bg-[#D97706] hover:bg-[#B45309] text-xs font-semibold text-white flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Thêm người</span>
            </button>
          )}

          {/* Auth & Role Status Controls */}
          {session ? (
            <div className="flex items-center gap-1.5 bg-black/25 border border-[#E6B84C]/35 rounded-lg px-2 py-1 text-[11.5px]">
              <span
                className={`inline-flex items-center gap-1 font-bold ${
                  isAdmin ? 'text-[#FDE68A]' : 'text-[#E5E7EB]'
                }`}
                title={`@${session.username}`}
              >
                {isAdmin ? (
                  <ShieldCheck className="w-3.5 h-3.5 text-[#FBBF24]" />
                ) : (
                  <Shield className="w-3.5 h-3.5 text-[#9CA3AF]" />
                )}
                <span className="hidden md:inline max-w-[120px] truncate">
                  {session.fullName}
                </span>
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
              <button
                type="button"
                onClick={() => onOpenAuthModal('login')}
                className="px-2.5 py-1.5 rounded-lg bg-[#FFFDF8] hover:bg-[#FEF3C7] text-[#5B0F0F] text-xs font-bold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Đăng nhập</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenAuthModal('register')}
                className="hidden sm:flex px-2.5 py-1.5 rounded-lg bg-black/25 hover:bg-black/40 border border-[#E6B84C]/40 text-[#FDE68A] text-xs font-semibold items-center gap-1 transition-colors cursor-pointer"
              >
                <span>Đăng ký</span>
              </button>
            </div>
          )}

          {/* View Mode Segmented Control */}
          <div className="flex items-center bg-black/25 rounded-lg p-0.5 border border-[#E6B84C]/30">
            <button
              type="button"
              onClick={() => onChangeViewMode('top-down')}
              className={`px-2.5 py-1 rounded-md text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer ${
                viewMode === 'top-down'
                  ? 'bg-[#FDE68A] text-[#5B0F0F]'
                  : 'text-[#FDE68A] hover:bg-white/10'
              }`}
              title="Sơ đồ cây dọc (Top-Down)"
            >
              <GitBranch className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Cây dọc</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeViewMode('left-right')}
              className={`px-2.5 py-1 rounded-md text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer ${
                viewMode === 'left-right'
                  ? 'bg-[#FDE68A] text-[#5B0F0F]'
                  : 'text-[#FDE68A] hover:bg-white/10'
              }`}
              title="Sơ đồ cây ngang (Left-Right)"
            >
              <Network className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Cây ngang</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeViewMode('book')}
              className={`px-2.5 py-1 rounded-md text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer ${
                viewMode === 'book'
                  ? 'bg-[#FDE68A] text-[#5B0F0F]'
                  : 'text-[#FDE68A] hover:bg-white/10'
              }`}
              title="Chế độ Sách Gia Phả theo Đời"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Sách Gia Phả</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeViewMode('print')}
              className={`px-2.5 py-1 rounded-md text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer ${
                viewMode === 'print'
                  ? 'bg-[#FDE68A] text-[#5B0F0F]'
                  : 'text-[#FDE68A] hover:bg-white/10'
              }`}
              title="Xem & In Sách Gia Phả khổ A4"
            >
              <Printer className="w-3.5 h-3.5" />
              <span className="hidden md:inline">In A4</span>
            </button>
          </div>
        </div>
      </div>

      {/* Second Toolbar: Search, Filters & File Operations */}
      <div className="bg-[#FFFDF7] border-b border-[#E2D4BA] px-4 py-2 flex flex-wrap items-center justify-between gap-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
          {/* Smart Search with Camera Jump Dropdown */}
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-[#8B6F4E] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => handleSearchInput(e.target.value)}
              onFocus={() => searchText.trim() && setShowDropdown(true)}
              onBlur={() => setTimeout(() => setShowDropdown(false), 180)}
              placeholder="Tìm tên, tên tự, đời, hộ số..."
              className="w-full pl-8 pr-3 py-1.5 bg-white border border-[#D4C3A3] rounded-lg text-xs text-[#2C1E16] placeholder-[#9C8A75] focus:outline-none focus:border-[#8B1E1E]"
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

          {/* Branch Filter */}
          <div className="flex items-center gap-1">
            <Filter className="w-3.5 h-3.5 text-[#8B1E1E]" />
            <select
              value={filters.branchFilter}
              onChange={(e) =>
                onChangeFilters({ ...filters, branchFilter: e.target.value })
              }
              className="py-1.5 px-2 bg-white border border-[#D4C3A3] rounded-lg text-xs text-[#2C1E16] focus:outline-none focus:border-[#8B1E1E]"
            >
              <option value="all">Toàn dòng họ (Tiền Tổ → Đời 8)</option>
              <option value="Gốc (Đời 1)">Từ Đời 1 (Cụ Tổ Nguyễn Đình Dự)</option>
              <option value="Chi I">Chi I (Cụ Nguyễn Đình Cẩn)</option>
              <option value="Chi II">Chi II (Cụ Nguyễn Văn Thủ)</option>
            </select>
          </div>

          {/* Generation Cap Filter */}
          <select
            value={String(filters.generationFilter)}
            onChange={(e) =>
              onChangeFilters({
                ...filters,
                generationFilter:
                  e.target.value === 'all' ? 'all' : Number(e.target.value),
              })
            }
            className="py-1.5 px-2 bg-white border border-[#D4C3A3] rounded-lg text-xs text-[#2C1E16] focus:outline-none focus:border-[#8B1E1E]"
          >
            <option value="all">Mọi thế hệ</option>
            {generationNumbers.map((g) => (
              <option key={g} value={g}>
                Đến {getGenerationLabel(g)}
              </option>
            ))}
          </select>

          {/* Main Bloodline Toggle */}
          <button
            type="button"
            onClick={() =>
              onChangeFilters({
                ...filters,
                mainLineOnly: !filters.mainLineOnly,
              })
            }
            className={`px-2.5 py-1.5 rounded-lg border font-medium transition-colors cursor-pointer ${
              filters.mainLineOnly
                ? 'bg-[#8B1E1E] text-[#FEF3C7] border-[#8B1E1E]'
                : 'bg-white text-[#4A3328] border-[#D4C3A3] hover:bg-[#FAF0DC]'
            }`}
          >
            Chỉ dòng chính (Đinh nam)
          </button>

          {/* Compact Cards Toggle */}
          <button
            type="button"
            onClick={() =>
              onChangeFilters({
                ...filters,
                compactCards: !filters.compactCards,
              })
            }
            className={`px-2.5 py-1.5 rounded-lg border font-medium flex items-center gap-1 transition-colors cursor-pointer ${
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
            <span>Thẻ rút gọn</span>
          </button>
        </div>

        {/* File & Export Controls */}
        <div className="flex flex-wrap items-center gap-1.5">
          {(viewMode === 'top-down' || viewMode === 'left-right') && (
            <button
              type="button"
              onClick={onExportPng}
              disabled={isExportingPng}
              className="px-2.5 py-1.5 rounded-lg bg-[#EFE6D5] hover:bg-[#E4D5BA] text-[#5B0F0F] font-semibold flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-60"
            >
              <ImageDown className="w-3.5 h-3.5" />
              <span>{isExportingPng ? 'Đang xuất...' : 'Tải ảnh PNG'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onExportJson}
            className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-[#FAF0DC] border border-[#D4C3A3] text-[#4A3328] font-medium flex items-center gap-1 transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Xuất JSON</span>
          </button>

          {isAdmin && (
            <>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-[#FAF0DC] border border-[#D4C3A3] text-[#4A3328] font-medium flex items-center gap-1 transition-colors cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Nhập JSON</span>
              </button>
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

              <button
                type="button"
                onClick={onResetDefault}
                title="Khôi phục dữ liệu gốc từ thư mục raw data"
                className="p-1.5 rounded-lg bg-white hover:bg-red-50 border border-[#D4C3A3] text-[#7A6855] hover:text-[#8B1E1E] transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>
      </div>
    </header>
  );
};
