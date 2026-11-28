import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { X, GitCommitHorizontal } from 'lucide-react';
import { AnniversaryModal } from './components/AnniversaryModal';
import { AuthModal, type AuthModalTab } from './components/AuthModal';
import { DirectoryStatsView } from './components/DirectoryStatsView';
import { FamilyBookView } from './components/FamilyBookView';
import { FocusPedigreeView } from './components/FocusPedigreeView';
import { HeaderToolbar } from './components/HeaderToolbar';
import { MemberDrawer, type DrawerFormAction } from './components/MemberDrawer';
import {
  MemberFormModal,
  type MemberFormPayload,
  type MemberModalMode,
} from './components/MemberFormModal';
import { RelationshipModal } from './components/RelationshipModal';
import { TreeCanvas, type TreeCanvasHandle } from './components/TreeCanvas';
import { UserManagementModal } from './components/UserManagementModal';
import type { AuthSession } from './types/auth';
import type {
  FamilyMember,
  FamilyTreeDataset,
  TreeFilterOptions,
  ViewMode,
} from './types/family';
import { ensureSeedUsers, loadSession, saveSession } from './utils/auth';
import { extractYear, getNextLunarAnniversary } from './utils/lunar';
import {
  clearStoredDataset,
  exportDatasetJson,
  getDefaultDataset,
  loadStoredDataset,
  parseImportedJsonText,
  saveDatasetToStorage,
} from './utils/storage';
import { stripVietnameseAccents } from './utils/treeLayout';

function generateId(prefix = 'P'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
}

export function App() {
  const initialLoad = useMemo(() => loadStoredDataset(), []);
  const [dataset, setDataset] = useState<FamilyTreeDataset>(initialLoad.dataset);
  const [hasLocalEdits, setHasLocalEdits] = useState<boolean>(initialLoad.isDirty);
  const [viewMode, setViewMode] = useState<ViewMode>('top-down');
  const [filters, setFilters] = useState<TreeFilterOptions>({
    generationFilter: 'all',
    mainLineOnly: false,
    compactCards: false,
    branchFilter: 'all',
  });

  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(() => {
    const initial = new Set<string>();
    for (const m of initialLoad.dataset.members) {
      if (m.generation >= 3) initial.add(m.id);
    }
    return initial;
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [relationshipPathIds, setRelationshipPathIds] = useState<string[]>([]);

  const [formMode, setFormMode] = useState<MemberModalMode | null>(null);
  const [showAnniversaryModal, setShowAnniversaryModal] = useState(false);
  const [showRelationshipModal, setShowRelationshipModal] = useState(false);
  const [relInitialA, setRelInitialA] = useState<string | null>(null);
  const [isExportingPng, setIsExportingPng] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [session, setSession] = useState<AuthSession | null>(() => loadSession());
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalTab, setAuthModalTab] = useState<AuthModalTab>('login');
  const [showUserManagement, setShowUserManagement] = useState(false);

  const isAdmin = session?.role === 'admin';

  const treeRef = useRef<TreeCanvasHandle>(null);

  useEffect(() => {
    ensureSeedUsers().then(() => {
      setSession((prev) => (prev ? loadSession() : prev));
    });
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  // Persist to localStorage ONLY when Admin has explicitly edited or imported data
  useEffect(() => {
    if (hasLocalEdits) {
      saveDatasetToStorage(dataset, true);
    }
  }, [dataset, hasLocalEdits]);

  const selectedMember = useMemo(
    () => dataset.members.find((m) => m.id === selectedMemberId) || null,
    [dataset.members, selectedMemberId]
  );

  const searchHighlightIds = useMemo(() => {
    const q = stripVietnameseAccents(searchQuery.trim());
    if (!q) return new Set<string>();
    const set = new Set<string>();
    for (const m of dataset.members) {
      const hay = stripVietnameseAccents(
        `${m.fullName} ${m.otherName || ''} doi ${m.generation} ${(m.hoSo || []).join(' ')} ${
          m.branch || ''
        }`
      );
      if (hay.includes(q)) set.add(m.id);
    }
    return set;
  }, [dataset.members, searchQuery]);

  const upcomingAnniversaryCount = useMemo(() => {
    let count = 0;
    for (const m of dataset.members) {
      if (m.isAlive || !m.deathDateLunar) continue;
      const info = getNextLunarAnniversary(m.deathDateLunar);
      if (info && info.daysRemaining <= 30) count += 1;
    }
    return count;
  }, [dataset.members]);

  const expandPathToMember = useCallback(
    (memberId: string) => {
      const map = new Map(dataset.members.map((m) => [m.id, m]));
      const toUncollapse = new Set<string>();
      let curr: string | null | undefined = memberId;
      const seen = new Set<string>();
      while (curr && !seen.has(curr)) {
        seen.add(curr);
        const m = map.get(curr);
        if (!m) break;
        if (m.parentId) toUncollapse.add(m.parentId);
        // Also check spouse anchor if person is dau/re
        if (!m.parentId && m.spouses.length > 0) {
          m.spouses.forEach((sp) => {
            if (sp.personId) {
              const spM = map.get(sp.personId);
              if (spM?.parentId) toUncollapse.add(spM.parentId);
            }
          });
        }
        curr = m.parentId;
      }
      if (toUncollapse.size > 0) {
        setCollapsedIds((prev) => {
          const next = new Set(prev);
          toUncollapse.forEach((id) => next.delete(id));
          return next;
        });
      }
    },
    [dataset.members]
  );

  const handleSelectAndFocusMember = useCallback(
    (memberId: string) => {
      expandPathToMember(memberId);
      setSelectedMemberId(memberId);
      if (viewMode === 'book' || viewMode === 'print') {
        return;
      }
      setTimeout(() => {
        treeRef.current?.focusOnMember(memberId);
      }, 40);
    },
    [expandPathToMember, viewMode]
  );

  const handleFocusMemberOnTree = useCallback(
    (memberId: string) => {
      expandPathToMember(memberId);
      if (viewMode !== 'top-down' && viewMode !== 'left-right') {
        setViewMode('top-down');
      }
      setTimeout(() => {
        treeRef.current?.focusOnMember(memberId);
      }, 60);
    },
    [expandPathToMember, viewMode]
  );

  const handleToggleCollapse = useCallback((memberId: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(memberId)) next.delete(memberId);
      else next.add(memberId);
      return next;
    });
  }, []);

  const handleExpandAll = useCallback(() => {
    setCollapsedIds(new Set());
  }, []);

  const handleCollapseDeep = useCallback(() => {
    const next = new Set<string>();
    for (const m of dataset.members) {
      if (m.generation >= 3) next.add(m.id);
    }
    setCollapsedIds(next);
  }, [dataset.members]);

  const requireAdmin = useCallback((): boolean => {
    if (isAdmin) return true;
    showToast('Chỉ tài khoản Admin mới được phép chỉnh sửa dữ liệu gia phả.');
    setAuthModalTab('login');
    setAuthModalOpen(true);
    return false;
  }, [isAdmin, showToast]);

  const handleTriggerDrawerAction = useCallback(
    (action: DrawerFormAction) => {
      if (!requireAdmin()) return;
      const map = new Map(dataset.members.map((m) => [m.id, m]));
      if (action.type === 'edit') {
        const m = map.get(action.memberId);
        if (m) setFormMode({ type: 'edit', member: m });
      } else if (action.type === 'add-child') {
        const p = map.get(action.parentId);
        if (p) setFormMode({ type: 'add-child', parent: p });
      } else if (action.type === 'add-spouse') {
        const t = map.get(action.memberId);
        if (t) setFormMode({ type: 'add-spouse', target: t });
      } else if (action.type === 'add-parent') {
        const c = map.get(action.childId);
        if (c) setFormMode({ type: 'add-parent', child: c });
      }
    },
    [dataset.members, requireAdmin]
  );

  const handleDeleteMember = useCallback(
    (memberId: string) => {
      if (!requireAdmin()) return;
      setDataset((prev) => ({
        ...prev,
        members: prev.members
          .filter((m) => m.id !== memberId)
          .map((m) => ({
            ...m,
            parentId: m.parentId === memberId ? null : m.parentId,
            fatherId: m.fatherId === memberId ? null : m.fatherId,
            motherId: m.motherId === memberId ? null : m.motherId,
            spouses: m.spouses.filter((sp) => sp.personId !== memberId),
          })),
      }));
      setHasLocalEdits(true);
      setSelectedMemberId(null);
      showToast('Đã xóa thành viên khỏi cây gia phả.');
    },
    [requireAdmin, showToast]
  );

  const handleFormSubmit = useCallback(
    (mode: MemberModalMode, payload: MemberFormPayload) => {
      if (!requireAdmin()) return;
      if (mode.type === 'edit') {
        const targetId = mode.member.id;
        const birthYr = extractYear(payload.birthDateSolar) ?? extractYear(payload.birthDateLunar);
        const deathYr = extractYear(payload.deathDateSolar) ?? extractYear(payload.deathDateLunar);

        setDataset((prev) => ({
          ...prev,
          members: prev.members.map((m) => {
            if (m.id === targetId) {
              return {
                ...m,
                fullName: payload.fullName,
                otherName: payload.otherName,
                gender: payload.gender,
                generation: payload.generation,
                isAlive: payload.isAlive,
                birthDateSolar: payload.birthDateSolar,
                birthDateLunar: payload.birthDateLunar,
                deathDateSolar: payload.deathDateSolar,
                deathDateLunar: payload.deathDateLunar,
                birthPlace: payload.birthPlace,
                burialPlace: payload.burialPlace,
                avatar: payload.avatar,
                occupation: payload.occupation,
                biography: payload.biography,
                parentId: payload.parentId,
                fatherId: payload.fatherId,
                motherId: payload.motherId,
                childOrder: payload.childOrder,
                branch: payload.branch,
                lineageType: payload.lineageType,
                hoSo: payload.hoSo,
              };
            }
            // Keep inline spouse summaries synchronized
            if (m.spouses.some((s) => s.personId === targetId)) {
              return {
                ...m,
                spouses: m.spouses.map((s) =>
                  s.personId === targetId
                    ? {
                        ...s,
                        fullName: payload.fullName,
                        birthYear: birthYr ? String(birthYr) : undefined,
                        deathYear: deathYr ? String(deathYr) : undefined,
                        deathDateLunar: payload.deathDateLunar,
                        isAlive: payload.isAlive,
                      }
                    : s
                ),
              };
            }
            return m;
          }),
        }));
        setFormMode(null);
        setHasLocalEdits(true);
        showToast(`Đã cập nhật hồ sơ "${payload.fullName}".`);
        return;
      }

      if (mode.type === 'add-child' || mode.type === 'add-new') {
        const newId = generateId('P');
        const newMember: FamilyMember = {
          id: newId,
          fullName: payload.fullName,
          otherName: payload.otherName,
          gender: payload.gender,
          generation: payload.generation,
          isAlive: payload.isAlive,
          birthDateSolar: payload.birthDateSolar,
          birthDateLunar: payload.birthDateLunar,
          deathDateSolar: payload.deathDateSolar,
          deathDateLunar: payload.deathDateLunar,
          birthPlace: payload.birthPlace,
          burialPlace: payload.burialPlace,
          avatar: payload.avatar,
          occupation: payload.occupation,
          biography: payload.biography,
          parentId: payload.parentId,
          fatherId: payload.fatherId,
          motherId: payload.motherId,
          unionId: payload.unionId,
          spouses: [],
          childOrder: payload.childOrder,
          branch: payload.branch,
          lineageType: payload.lineageType,
          hoSo: payload.hoSo,
        };
        setDataset((prev) => ({
          ...prev,
          members: [...prev.members, newMember],
        }));
        setFormMode(null);
        setHasLocalEdits(true);
        setSelectedMemberId(newId);
        if (payload.parentId) {
          setCollapsedIds((prev) => {
            const next = new Set(prev);
            next.delete(payload.parentId!);
            return next;
          });
        }
        showToast(`Đã thêm "${payload.fullName}" vào gia phả.`);
        setTimeout(() => treeRef.current?.focusOnMember(newId), 80);
        return;
      }

      if (mode.type === 'add-spouse') {
        const spouseId = generateId('SP');
        const unionId = generateId('U');
        const target = mode.target;
        const spBirthYr = extractYear(payload.birthDateSolar) ?? extractYear(payload.birthDateLunar);
        const spDeathYr = extractYear(payload.deathDateSolar) ?? extractYear(payload.deathDateLunar);
        const tBirthYr = extractYear(target.birthDateSolar) ?? extractYear(target.birthDateLunar);
        const tDeathYr = extractYear(target.deathDateSolar) ?? extractYear(target.deathDateLunar);

        const newSpouseMember: FamilyMember = {
          id: spouseId,
          fullName: payload.fullName,
          otherName: payload.otherName,
          gender: payload.gender,
          generation: payload.generation,
          isAlive: payload.isAlive,
          birthDateSolar: payload.birthDateSolar,
          birthDateLunar: payload.birthDateLunar,
          deathDateSolar: payload.deathDateSolar,
          deathDateLunar: payload.deathDateLunar,
          birthPlace: payload.birthPlace,
          burialPlace: payload.burialPlace,
          avatar: payload.avatar,
          occupation: payload.occupation,
          biography: payload.biography,
          parentId: null,
          fatherId: null,
          motherId: null,
          spouses: [
            {
              id: unionId,
              personId: target.id,
              fullName: target.fullName,
              birthYear: tBirthYr ? String(tBirthYr) : undefined,
              deathYear: tDeathYr ? String(tDeathYr) : undefined,
              deathDateLunar: target.deathDateLunar,
              isAlive: target.isAlive,
              marriageOrder: 1,
            },
          ],
          childOrder: 1,
          branch: payload.branch,
          lineageType: payload.lineageType,
          hoSo: payload.hoSo,
        };

        setDataset((prev) => ({
          ...prev,
          members: [
            ...prev.members.map((m) =>
              m.id === target.id
                ? {
                    ...m,
                    spouses: [
                      ...m.spouses,
                      {
                        id: unionId,
                        personId: spouseId,
                        fullName: payload.fullName,
                        birthYear: spBirthYr ? String(spBirthYr) : undefined,
                        deathYear: spDeathYr ? String(spDeathYr) : undefined,
                        deathDateLunar: payload.deathDateLunar,
                        isAlive: payload.isAlive,
                        marriageOrder: payload.marriageOrder || m.spouses.length + 1,
                        note: payload.biography,
                      },
                    ],
                  }
                : m
            ),
            newSpouseMember,
          ],
        }));
        setFormMode(null);
        setHasLocalEdits(true);
        setSelectedMemberId(target.id);
        showToast(`Đã thêm hôn phối "${payload.fullName}" cho ${target.fullName}.`);
        return;
      }

      if (mode.type === 'add-parent') {
        const parentId = generateId('P');
        const child = mode.child;
        const newParent: FamilyMember = {
          id: parentId,
          fullName: payload.fullName,
          otherName: payload.otherName,
          gender: payload.gender,
          generation: payload.generation,
          isAlive: payload.isAlive,
          birthDateSolar: payload.birthDateSolar,
          birthDateLunar: payload.birthDateLunar,
          deathDateSolar: payload.deathDateSolar,
          deathDateLunar: payload.deathDateLunar,
          birthPlace: payload.birthPlace,
          burialPlace: payload.burialPlace,
          avatar: payload.avatar,
          occupation: payload.occupation,
          biography: payload.biography,
          parentId: null,
          fatherId: null,
          motherId: null,
          spouses: [],
          childOrder: 1,
          branch: payload.branch,
          lineageType: payload.lineageType,
          hoSo: payload.hoSo,
        };

        setDataset((prev) => ({
          ...prev,
          members: [
            ...prev.members.map((m) =>
              m.id === child.id
                ? {
                    ...m,
                    parentId,
                    fatherId: payload.gender === 'male' ? parentId : m.fatherId,
                    motherId: payload.gender === 'female' ? parentId : m.motherId,
                  }
                : m
            ),
            newParent,
          ],
        }));
        setFormMode(null);
        setHasLocalEdits(true);
        setSelectedMemberId(parentId);
        showToast(`Đã thêm bậc trên "${payload.fullName}".`);
        setTimeout(() => treeRef.current?.fitView(), 80);
      }
    },
    [requireAdmin, showToast]
  );

  const handleImportJson = useCallback(
    async (file: File) => {
      if (!requireAdmin()) return;
      try {
        const text = await file.text();
        const imported = parseImportedJsonText(text);
        setDataset(imported);
        setHasLocalEdits(true);
        setSelectedMemberId(null);
        setRelationshipPathIds([]);
        setCollapsedIds(new Set());
        showToast(`Đã nhập thành công ${imported.members.length} thành viên từ ${file.name}.`);
        setTimeout(() => treeRef.current?.fitView(), 100);
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : 'Lỗi khi nhập tệp JSON gia phả.'
        );
      }
    },
    [requireAdmin, showToast]
  );

  const handleExportPng = useCallback(async () => {
    if (!treeRef.current) return;
    setIsExportingPng(true);
    try {
      await treeRef.current.exportPng('gia-pha-nguyen-dinh.png');
      showToast('Đã tải xuống ảnh cây gia phả độ phân giải cao (PNG).');
    } catch {
      showToast('Không thể xuất ảnh PNG. Vui lòng thử thu gọn bớt nhánh nếu cây quá lớn.');
    } finally {
      setIsExportingPng(false);
    }
  }, [showToast]);

  const handleResetDefault = useCallback(() => {
    if (!requireAdmin()) return;
    if (
      !window.confirm(
        'Khôi phục toàn bộ dữ liệu gốc từ thư mục raw data (mọi chỉnh sửa lưu tạm trên trình duyệt sẽ bị thay thế)?'
      )
    ) {
      return;
    }
    clearStoredDataset();
    setHasLocalEdits(false);
    const fresh = getDefaultDataset();
    setDataset(fresh);
    setSelectedMemberId(null);
    setRelationshipPathIds([]);
    setCollapsedIds(new Set());
    showToast('Đã khôi phục dữ liệu gốc Dòng Họ Nguyễn Đình.');
    setTimeout(() => treeRef.current?.fitView(), 80);
  }, [requireAdmin, showToast]);

  const handleHighlightRelationshipPath = useCallback(
    (pathIds: string[], focusMemberId?: string) => {
      setRelationshipPathIds(pathIds);
      pathIds.forEach((id) => expandPathToMember(id));
      if (viewMode !== 'top-down' && viewMode !== 'left-right') {
        setViewMode('top-down');
      }
      if (focusMemberId) {
        setSelectedMemberId(focusMemberId);
        setTimeout(() => treeRef.current?.focusOnMember(focusMemberId), 80);
      }
    },
    [expandPathToMember, viewMode]
  );

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-[#F9F4E8] text-[#2C1E16] print:h-auto print:overflow-visible">
      <HeaderToolbar
        metadata={dataset.metadata}
        members={dataset.members}
        session={session}
        isAdmin={isAdmin}
        hasLocalEdits={hasLocalEdits}
        onOpenAuthModal={(tab) => {
          setAuthModalTab(tab);
          setAuthModalOpen(true);
        }}
        onOpenUserManagement={() => setShowUserManagement(true)}
        onLogout={() => {
          saveSession(null);
          setSession(null);
          setFormMode(null);
          setShowUserManagement(false);
          showToast('Đã đăng xuất. Hiện đang ở chế độ chỉ xem.');
        }}
        viewMode={viewMode}
        onChangeViewMode={setViewMode}
        filters={filters}
        onChangeFilters={setFilters}
        upcomingAnniversaryCount={upcomingAnniversaryCount}
        onOpenAnniversaryModal={() => setShowAnniversaryModal(true)}
        onOpenRelationshipModal={() => {
          setRelInitialA(selectedMemberId);
          setShowRelationshipModal(true);
        }}
        onOpenAddNewMember={() => {
          if (requireAdmin()) setFormMode({ type: 'add-new' });
        }}
        onSelectSearchMember={handleSelectAndFocusMember}
        onSearchQueryChange={setSearchQuery}
        onExportJson={async () => {
          const res = await exportDatasetJson(dataset);
          if (res === 'saved') {
            showToast(
              isAdmin
                ? 'Đã xuất gia_pha.json! Lưu đè vào src/data/gia_pha.json và git push để đưa lên web.'
                : 'Đã xuất tệp sao lưu gia_pha.json.'
            );
          }
        }}
        onImportJson={handleImportJson}
        onExportPng={handleExportPng}
        onResetDefault={handleResetDefault}
        isExportingPng={isExportingPng}
      />

      {/* Active Relationship Path Banner */}
      {relationshipPathIds.length > 0 &&
        (viewMode === 'top-down' || viewMode === 'left-right') && (
          <div className="no-print bg-[#FFF8EB] border-b border-[#E6B84C] px-4 py-1.5 flex items-center justify-between text-xs text-[#7C4A03]">
            <div className="flex items-center gap-2 font-semibold">
              <GitCommitHorizontal className="w-4 h-4 text-[#D97706]" />
              <span>
                Đang hiển thị đường nối vai vế trên sơ đồ ({relationshipPathIds.length}{' '}
                thành viên)
              </span>
            </div>
            <button
              type="button"
              onClick={() => setRelationshipPathIds([])}
              className="px-2 py-0.5 rounded-md bg-white border border-[#D99B26] hover:bg-[#FAF0DC] text-[#8B1E1E] font-semibold flex items-center gap-1 cursor-pointer"
            >
              <X className="w-3 h-3" />
              <span>Xóa đường nối</span>
            </button>
          </div>
        )}

      {/* Main Content Area */}
      <main className="flex-1 flex overflow-hidden relative print:block print:overflow-visible">
        {(viewMode === 'top-down' || viewMode === 'left-right') && (
          <TreeCanvas
            ref={treeRef}
            members={dataset.members}
            orientation={viewMode}
            filters={filters}
            selectedMemberId={selectedMemberId}
            searchHighlightIds={searchHighlightIds}
            relationshipPathIds={relationshipPathIds}
            collapsedIds={collapsedIds}
            onToggleCollapse={handleToggleCollapse}
            onExpandAll={handleExpandAll}
            onCollapseDeep={handleCollapseDeep}
            onSelectMember={setSelectedMemberId}
          />
        )}

        {viewMode === 'focus' && (
          <FocusPedigreeView
            members={dataset.members}
            centerMemberId={selectedMemberId}
            onCenterChange={setSelectedMemberId}
            onSelectMember={setSelectedMemberId}
            onSwitchToTreeAndFocus={handleFocusMemberOnTree}
          />
        )}

        {viewMode === 'directory' && (
          <DirectoryStatsView
            members={dataset.members}
            onSelectMember={setSelectedMemberId}
          />
        )}

        {(viewMode === 'book' || viewMode === 'print') && (
          <FamilyBookView
            metadata={dataset.metadata}
            members={dataset.members}
            isPrintMode={viewMode === 'print'}
            isAdmin={isAdmin}
            onUpdatePreface={(preface) => {
              if (!requireAdmin()) return;
              setDataset((prev) => ({
                ...prev,
                metadata: { ...prev.metadata, preface },
              }));
              setHasLocalEdits(true);
              showToast('Đã cập nhật Lời nói đầu.');
            }}
            onSelectMember={setSelectedMemberId}
            onBackToTree={() => setViewMode('top-down')}
          />
        )}

        {/* Right Member Detail & Quick-Action Drawer */}
        <MemberDrawer
          member={selectedMember}
          allMembers={dataset.members}
          isAdmin={isAdmin}
          onRequestAdminLogin={() => {
            setAuthModalTab('login');
            setAuthModalOpen(true);
          }}
          onClose={() => setSelectedMemberId(null)}
          onSelectMember={handleSelectAndFocusMember}
          onFocusMemberOnTree={handleFocusMemberOnTree}
          onOpenFocusPedigree={(memberId) => {
            setSelectedMemberId(memberId);
            setViewMode('focus');
          }}
          onTriggerAction={handleTriggerDrawerAction}
          onDeleteMember={handleDeleteMember}
          onOpenRelationshipWith={(memberId) => {
            setRelInitialA(memberId);
            setShowRelationshipModal(true);
          }}
        />
      </main>

      {/* Modals */}
      <MemberFormModal
        isAdmin={isAdmin}
        mode={formMode}
        allMembers={dataset.members}
        onClose={() => setFormMode(null)}
        onSubmit={handleFormSubmit}
      />

      <RelationshipModal
        isOpen={showRelationshipModal}
        members={dataset.members}
        initialMemberAId={relInitialA}
        onClose={() => setShowRelationshipModal(false)}
        onHighlightPathOnTree={handleHighlightRelationshipPath}
      />

      <AnniversaryModal
        isOpen={showAnniversaryModal}
        members={dataset.members}
        onClose={() => setShowAnniversaryModal(false)}
        onSelectMember={handleSelectAndFocusMember}
      />

      <AuthModal
        isOpen={authModalOpen}
        initialTab={authModalTab}
        currentSession={session}
        onClose={() => setAuthModalOpen(false)}
        onSuccess={(nextSession, msg) => {
          setSession(nextSession);
          showToast(msg);
        }}
      />

      <UserManagementModal
        isOpen={showUserManagement}
        currentSession={session}
        onClose={() => setShowUserManagement(false)}
        onNotify={showToast}
      />

      {/* Toast Notification */}
      {toast && (
        <div className="no-print fixed bottom-5 left-1/2 -translate-x-1/2 z-50 bg-[#2C1E16] text-[#FDE68A] px-4 py-2.5 rounded-xl shadow-xl border border-[#C9932B]/50 text-xs font-semibold">
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;
