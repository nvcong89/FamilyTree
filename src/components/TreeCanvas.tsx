import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ChevronDown,
  ChevronRight,
  Compass,
  Expand,
  Heart,
  Maximize2,
  Minus,
  Plus,
  Shrink,
  User,
} from 'lucide-react';
import { toPng } from 'html-to-image';
import type {
  FamilyMember,
  SpouseInfo,
  TreeFilterOptions,
  ViewMode,
} from '../types/family';
import { computeMemberAgeLabel, extractYear, getGenerationLabel } from '../utils/lunar';
import {
  computeTreeLayout,
  type PositionedUnit,
} from '../utils/treeLayout';

export interface TreeCanvasHandle {
  fitView: () => void;
  focusOnMember: (memberId: string) => void;
  exportPng: (fileName?: string) => Promise<void>;
}

interface TreeCanvasProps {
  members: FamilyMember[];
  orientation: Extract<ViewMode, 'top-down' | 'left-right'>;
  filters: TreeFilterOptions;
  selectedMemberId: string | null;
  searchHighlightIds: Set<string>;
  relationshipPathIds: string[];
  collapsedIds: Set<string>;
  onToggleCollapse: (memberId: string) => void;
  onExpandAll: () => void;
  onCollapseDeep: () => void;
  onSelectMember: (memberId: string) => void;
}

interface ViewportTransform {
  x: number;
  y: number;
  scale: number;
}

const MIN_SCALE = 0.14;
const MAX_SCALE = 2.0;

export const TreeCanvas = forwardRef<TreeCanvasHandle, TreeCanvasProps>(
  (
    {
      members,
      orientation,
      filters,
      selectedMemberId,
      searchHighlightIds,
      relationshipPathIds,
      collapsedIds,
      onToggleCollapse,
      onExpandAll,
      onCollapseDeep,
      onSelectMember,
    },
    ref
  ) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const exportSurfaceRef = useRef<HTMLDivElement>(null);
    const [viewport, setViewport] = useState<ViewportTransform>({
      x: 40,
      y: 24,
      scale: 0.6,
    });
    const [isPanning, setIsPanning] = useState(false);
    const panOriginRef = useRef<{ mx: number; my: number; vx: number; vy: number } | null>(
      null
    );
    const hasAutoFittedRef = useRef(false);

    const pathSet = useMemo(
      () => new Set(relationshipPathIds),
      [relationshipPathIds]
    );

    const layout = useMemo(
      () =>
        computeTreeLayout(
          members,
          orientation,
          filters,
          collapsedIds,
          pathSet
        ),
      [members, orientation, filters, collapsedIds, pathSet]
    );

    const fitView = useCallback(() => {
      const el = containerRef.current;
      if (!el || layout.units.length === 0) return;
      const cw = el.clientWidth || 1000;
      const ch = el.clientHeight || 640;
      const scaleX = cw / layout.width;
      const scaleY = ch / layout.height;
      const nextScale = Math.max(0.18, Math.min(0.95, Math.min(scaleX, scaleY) * 0.92));
      const tx = (cw - layout.width * nextScale) / 2;
      const ty = orientation === 'top-down' ? 20 : (ch - layout.height * nextScale) / 2;
      setViewport({
        x: Math.max(-layout.width * nextScale + 120, tx),
        y: Math.max(-layout.height * nextScale + 120, ty),
        scale: nextScale,
      });
    }, [layout.width, layout.height, layout.units.length, orientation]);

    // Auto-fit once on initial mount or orientation switch
    useEffect(() => {
      fitView();
      hasAutoFittedRef.current = true;
    }, [orientation, filters.branchFilter]); // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
      if (!hasAutoFittedRef.current) {
        fitView();
        hasAutoFittedRef.current = true;
      }
    }, [fitView]);

    const focusOnMember = useCallback(
      (memberId: string) => {
        const el = containerRef.current;
        if (!el) return;
        let targetX: number | null = null;
        let targetY: number | null = null;

        for (const u of layout.units) {
          if (u.primary.id === memberId) {
            targetX = u.primaryX + layout.cardWidth / 2;
            targetY = u.primaryY + layout.cardHeight / 2;
            break;
          }
          const sp = u.spouses.find((s) => s.info.personId === memberId);
          if (sp) {
            targetX = sp.x + layout.cardWidth / 2;
            targetY = sp.y + layout.cardHeight / 2;
            break;
          }
        }

        if (targetX === null || targetY === null) return;
        const cw = el.clientWidth || 1000;
        const ch = el.clientHeight || 640;
        const targetScale = Math.max(viewport.scale, 0.85);
        setViewport({
          x: cw / 2 - targetX * targetScale,
          y: ch / 2 - targetY * targetScale,
          scale: targetScale,
        });
      },
      [layout, viewport.scale]
    );

    const exportPng = useCallback(
      async (fileName = 'gia-pha-nguyen-dinh.png') => {
        const node = exportSurfaceRef.current;
        if (!node) return;
        const maxDim = Math.max(layout.width, layout.height);
        const safePixelRatio = maxDim > 7000 ? Math.max(0.5, 14000 / maxDim) : 2;
        const dataUrl = await toPng(node, {
          backgroundColor: '#faf5e9',
          pixelRatio: safePixelRatio,
          width: layout.width,
          height: layout.height,
          style: {
            transform: 'none',
            transformOrigin: 'top left',
            width: `${layout.width}px`,
            height: `${layout.height}px`,
          },
        });
        const a = document.createElement('a');
        a.href = dataUrl;
        a.download = fileName;
        a.click();
      },
      [layout.width, layout.height]
    );

    useImperativeHandle(
      ref,
      () => ({
        fitView,
        focusOnMember,
        exportPng,
      }),
      [fitView, focusOnMember, exportPng]
    );

    const zoomAtPoint = useCallback(
      (factor: number, clientX?: number, clientY?: number) => {
        const el = containerRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const px = clientX !== undefined ? clientX - rect.left : rect.width / 2;
        const py = clientY !== undefined ? clientY - rect.top : rect.height / 2;

        setViewport((prev) => {
          const nextScale = Math.max(
            MIN_SCALE,
            Math.min(MAX_SCALE, prev.scale * factor)
          );
          const ratio = nextScale / prev.scale;
          return {
            scale: nextScale,
            x: px - (px - prev.x) * ratio,
            y: py - (py - prev.y) * ratio,
          };
        });
      },
      []
    );

    const handleWheel = (e: React.WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : 0.89;
      zoomAtPoint(factor, e.clientX, e.clientY);
    };

    const handleMouseDown = (e: React.MouseEvent) => {
      if ((e.target as HTMLElement).closest('[data-card-interactive="true"]')) {
        return;
      }
      setIsPanning(true);
      panOriginRef.current = {
        mx: e.clientX,
        my: e.clientY,
        vx: viewport.x,
        vy: viewport.y,
      };
    };

    useEffect(() => {
      const handleMove = (e: MouseEvent) => {
        if (!panOriginRef.current) return;
        const dx = e.clientX - panOriginRef.current.mx;
        const dy = e.clientY - panOriginRef.current.my;
        setViewport((prev) => ({
          ...prev,
          x: panOriginRef.current!.vx + dx,
          y: panOriginRef.current!.vy + dy,
        }));
      };
      const handleUp = () => {
        setIsPanning(false);
        panOriginRef.current = null;
      };
      window.addEventListener('mousemove', handleMove);
      window.addEventListener('mouseup', handleUp);
      return () => {
        window.removeEventListener('mousemove', handleMove);
        window.removeEventListener('mouseup', handleUp);
      };
    }, []);

    // Mini-map calculation
    const miniW = 190;
    const miniH = 124;
    const miniScale = Math.min(miniW / layout.width, miniH / layout.height);
    const vpWidth = containerRef.current?.clientWidth || 1000;
    const vpHeight = containerRef.current?.clientHeight || 640;
    const viewBoxRect = {
      x: (-viewport.x / viewport.scale) * miniScale,
      y: (-viewport.y / viewport.scale) * miniScale,
      w: (vpWidth / viewport.scale) * miniScale,
      h: (vpHeight / viewport.scale) * miniScale,
    };

    const handleMinimapClick = (e: React.MouseEvent<SVGSVGElement>) => {
      const svgRect = e.currentTarget.getBoundingClientRect();
      const mx = e.clientX - svgRect.left;
      const my = e.clientY - svgRect.top;
      const worldX = mx / miniScale;
      const worldY = my / miniScale;
      const el = containerRef.current;
      if (!el) return;
      setViewport((prev) => ({
        ...prev,
        x: el.clientWidth / 2 - worldX * prev.scale,
        y: el.clientHeight / 2 - worldY * prev.scale,
      }));
    };

    const renderPersonCard = (
      unit: PositionedUnit,
      cardX: number,
      cardY: number,
      person: FamilyMember | undefined,
      spouseFallback?: SpouseInfo,
      isPrimary = true
    ) => {
      const id = person?.id || spouseFallback?.personId || spouseFallback?.id || unit.id;
      const fullName = person?.fullName || spouseFallback?.fullName || '';
      const gender = person?.gender || (unit.primary.gender === 'male' ? 'female' : 'male');
      const isAlive = person ? person.isAlive : spouseFallback?.isAlive ?? true;
      const avatar = person?.avatar;
      const isSelected = selectedMemberId === id;
      const isSearchHit = searchHighlightIds.has(id);
      const isOnPath = pathSet.has(id);

      const birthYr = person
        ? extractYear(person.birthDateSolar) ?? extractYear(person.birthDateLunar)
        : extractYear(spouseFallback?.birthYear);
      const deathYr = person
        ? extractYear(person.deathDateSolar) ?? extractYear(person.deathDateLunar)
        : extractYear(spouseFallback?.deathYear);
      const ageLabel = person ? computeMemberAgeLabel(person) : null;
      const gioLunar = person?.deathDateLunar || spouseFallback?.deathDateLunar;

      const hasSearchActive = searchHighlightIds.size > 0;
      const dimmed = hasSearchActive && !isSearchHit && !isSelected && !isOnPath;

      // Distinct Vietnamese palette per gender and living/deceased status
      const borderColor = isOnPath
        ? 'border-[#D97706] ring-3 ring-[#F59E0B]/50'
        : isSelected
          ? 'border-[#8B1E1E] ring-3 ring-[#8B1E1E]/35'
          : isSearchHit
            ? 'border-[#B8860B] ring-3 ring-[#FDE047]/70'
            : !isAlive
              ? gender === 'male'
                ? 'border-[#4A5568]'
                : 'border-[#7C5348]'
              : gender === 'male'
                ? 'border-[#2B4C65]'
                : 'border-[#9B3D4C]';

      const bgClass = !isAlive
        ? 'bg-[#F4EFE4]'
        : gender === 'male'
          ? 'bg-[#FFFDF9]'
          : 'bg-[#FFF9F6]';

      const accentBar = !isAlive
        ? 'bg-[#5C5346]'
        : gender === 'male'
          ? 'bg-[#2B4C65]'
          : 'bg-[#9B3D4C]';

      const clickableId = person?.id || spouseFallback?.personId;

      return (
        <div
          key={`${unit.id}-${id}-${isPrimary ? 'p' : 's'}`}
          data-card-interactive="true"
          onClick={() => clickableId && onSelectMember(clickableId)}
          style={{
            left: cardX,
            top: cardY,
            width: layout.cardWidth,
            height: layout.cardHeight,
          }}
          className={`absolute rounded-xl border-2 ${borderColor} ${bgClass} shadow-sm hover:shadow-md transition-all cursor-pointer select-none overflow-hidden flex flex-col ${
            dimmed ? 'opacity-25' : 'opacity-100'
          }`}
        >
          {/* Top gender/memorial accent stripe */}
          <div className={`h-1.5 w-full ${accentBar} shrink-0`} />

          {/* Deceased subtle memorial ribbon */}
          {!isAlive && (
            <div
              title="Đã mất"
              className="absolute top-1.5 right-0 bg-[#3E352B] text-[#FDE68A] text-[9px] font-semibold px-1.5 py-0.5 rounded-bl-md shadow-xs"
            >
              Cố
            </div>
          )}

          <div className="flex-1 px-2.5 py-1.5 flex items-center gap-2 min-w-0">
            {!filters.compactCards && (
              <div
                className={`w-9 h-9 rounded-full shrink-0 flex items-center justify-center overflow-hidden border ${
                  gender === 'male'
                    ? 'border-[#2B4C65]/30 bg-[#EBF1F5] text-[#2B4C65]'
                    : 'border-[#9B3D4C]/30 bg-[#FAECEF] text-[#9B3D4C]'
                }`}
              >
                {avatar ? (
                  <img
                    src={avatar}
                    alt={fullName}
                    className={`w-full h-full object-cover ${!isAlive ? 'grayscale-[30%]' : ''}`}
                  />
                ) : (
                  <User className="w-4 h-4" />
                )}
              </div>
            )}

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1">
                {!isPrimary && spouseFallback && unit.spouses.length > 1 && (
                  <span className="text-[9px] font-bold px-1 py-0.2 rounded bg-[#F3E6CC] text-[#7C4A03] shrink-0">
                    {spouseFallback.marriageOrder === 1 ? 'Cả' : `V${spouseFallback.marriageOrder}`}
                  </span>
                )}
                <p
                  className={`font-bold leading-tight text-[#2C1E16] line-clamp-2 ${
                    filters.compactCards ? 'text-[12px] text-center w-full' : 'text-[12.5px]'
                  }`}
                >
                  {fullName}
                </p>
              </div>

              {!filters.compactCards && (
                <div className="mt-1 space-y-0.5 text-[10.5px] text-[#6B5B4D] leading-tight">
                  <div className="flex items-center gap-1 flex-wrap">
                    <span className="font-medium text-[#8B1E1E]">
                      {getGenerationLabel(unit.generation).replace(' (Thủy Tổ)', '')}
                    </span>
                    {person?.hoSo && person.hoSo.length > 0 && (
                      <span className="text-[9.5px] bg-[#EFE6D5] px-1 rounded text-[#5C4938]">
                        Hộ {person.hoSo[person.hoSo.length - 1]}
                      </span>
                    )}
                  </div>

                  {(birthYr || deathYr || gioLunar) && (
                    <div className="truncate">
                      {birthYr ? `${birthYr}` : '?'} –{' '}
                      {isAlive ? 'nay' : deathYr ? `${deathYr}` : gioLunar ? `Giỗ ${gioLunar}` : 'Đã mất'}
                    </div>
                  )}

                  {!isAlive && (ageLabel || gioLunar) && (
                    <div className="text-[9.5px] font-medium text-[#5C5346] truncate">
                      {ageLabel || `ÂL: ${gioLunar}`}
                    </div>
                  )}
                  {isAlive && ageLabel && (
                    <div className="text-[9.5px] text-[#3B6E52] font-medium">
                      {ageLabel}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      );
    };

    return (
      <div
        ref={containerRef}
        onWheel={handleWheel}
        onMouseDown={handleMouseDown}
        className={`relative flex-1 w-full h-full overflow-hidden parchment-grid select-none ${
          isPanning ? 'cursor-grabbing' : 'cursor-grab'
        }`}
      >
        {/* Interactive Pan/Zoom Transform Container */}
        <div
          style={{
            transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.scale})`,
            transformOrigin: '0 0',
            width: layout.width,
            height: layout.height,
          }}
          className="absolute top-0 left-0 will-change-transform"
        >
          {/* Exportable Full Tree Surface */}
          <div
            ref={exportSurfaceRef}
            style={{ width: layout.width, height: layout.height }}
            className="relative"
          >
            {/* Alternating Generation Bands & Labels */}
            {layout.bands.map((band, idx) => {
              const isOdd = idx % 2 === 1;
              if (orientation === 'top-down') {
                return (
                  <div
                    key={band.generation}
                    style={{
                      top: band.pos,
                      left: 12,
                      width: layout.width - 24,
                      height: band.size,
                    }}
                    className={`absolute rounded-xl pointer-events-none border-b border-[#E7DAC0]/60 ${
                      isOdd ? 'bg-[#F2E9D4]/45' : 'bg-transparent'
                    }`}
                  >
                    <div className="sticky left-3 inline-flex items-center gap-1.5 mt-4 ml-3 px-2.5 py-1 rounded-full bg-[#8B1E1E]/90 text-[#FDE68A] text-[11px] font-bold shadow-xs">
                      {getGenerationLabel(band.generation)}
                    </div>
                  </div>
                );
              }
              return (
                <div
                  key={band.generation}
                  style={{
                    left: band.pos,
                    top: 12,
                    width: band.size,
                    height: layout.height - 24,
                  }}
                  className={`absolute rounded-xl pointer-events-none border-r border-[#E7DAC0]/60 ${
                    isOdd ? 'bg-[#F2E9D4]/45' : 'bg-transparent'
                  }`}
                >
                  <div className="inline-flex items-center gap-1.5 mt-3 ml-3 px-2.5 py-1 rounded-full bg-[#8B1E1E]/90 text-[#FDE68A] text-[11px] font-bold shadow-xs">
                    {getGenerationLabel(band.generation)}
                  </div>
                </div>
              );
            })}

            {/* Orthogonal Lineage & Dashed Spouse Connectors SVG */}
            <svg
              width={layout.width}
              height={layout.height}
              className="absolute inset-0 pointer-events-none"
            >
              {/* Parent-to-child orthogonal connectors */}
              {layout.edges.map((edge) => {
                const d =
                  orientation === 'top-down'
                    ? `M ${edge.fromX} ${edge.fromY} L ${edge.fromX} ${edge.midCoord} L ${edge.toX} ${edge.midCoord} L ${edge.toX} ${edge.toY}`
                    : `M ${edge.fromX} ${edge.fromY} L ${edge.midCoord} ${edge.fromY} L ${edge.midCoord} ${edge.toY} L ${edge.toX} ${edge.toY}`;
                return (
                  <path
                    key={edge.id}
                    d={d}
                    fill="none"
                    stroke={edge.isHighlighted ? '#D97706' : '#8B4513'}
                    strokeOpacity={edge.isHighlighted ? 1 : 0.45}
                    strokeWidth={edge.isHighlighted ? 3.5 : 1.75}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                );
              })}

              {/* Dashed marriage connectors between Couple Cards */}
              {layout.units.map((u) =>
                u.spouses.map((sp, idx) => {
                  const prevX = idx === 0 ? u.primaryX : u.spouses[idx - 1].x;
                  const prevY = idx === 0 ? u.primaryY : u.spouses[idx - 1].y;
                  if (orientation === 'top-down') {
                    const x1 = prevX + layout.cardWidth;
                    const x2 = sp.x;
                    const cy = u.primaryY + layout.cardHeight / 2;
                    return (
                      <line
                        key={`sp-${u.id}-${idx}`}
                        x1={x1}
                        y1={cy}
                        x2={x2}
                        y2={cy}
                        stroke="#9B3D4C"
                        strokeWidth={2}
                        strokeDasharray="4 3"
                      />
                    );
                  } else {
                    const cx = u.primaryX + layout.cardWidth / 2;
                    const y1 = prevY + layout.cardHeight;
                    const y2 = sp.y;
                    return (
                      <line
                        key={`sp-${u.id}-${idx}`}
                        x1={cx}
                        y1={y1}
                        x2={cx}
                        y2={y2}
                        stroke="#9B3D4C"
                        strokeWidth={2}
                        strokeDasharray="4 3"
                      />
                    );
                  }
                })
              )}
            </svg>

            {/* Couple Node Cards + Marriage Heart Badges + Collapse Toggles */}
            {layout.units.map((unit) => (
              <React.Fragment key={unit.id}>
                {renderPersonCard(
                  unit,
                  unit.primaryX,
                  unit.primaryY,
                  unit.primary,
                  undefined,
                  true
                )}

                {unit.spouses.map((sp, idx) => {
                  const prevX = idx === 0 ? unit.primaryX : unit.spouses[idx - 1].x;
                  const prevY = idx === 0 ? unit.primaryY : unit.spouses[idx - 1].y;
                  const badgeX =
                    orientation === 'top-down'
                      ? (prevX + layout.cardWidth + sp.x) / 2 - 9
                      : unit.primaryX + layout.cardWidth / 2 - 9;
                  const badgeY =
                    orientation === 'top-down'
                      ? unit.primaryY + layout.cardHeight / 2 - 9
                      : (prevY + layout.cardHeight + sp.y) / 2 - 9;

                  return (
                    <React.Fragment key={`sp-wrap-${unit.id}-${sp.info.id}`}>
                      {renderPersonCard(
                        unit,
                        sp.x,
                        sp.y,
                        sp.member,
                        sp.info,
                        false
                      )}
                      <div
                        style={{ left: badgeX, top: badgeY }}
                        className="absolute w-[18px] h-[18px] rounded-full bg-[#FFFDF8] border border-[#9B3D4C]/60 flex items-center justify-center shadow-xs pointer-events-none"
                      >
                        <Heart className="w-2.5 h-2.5 text-[#9B3D4C] fill-[#9B3D4C]/25" />
                      </div>
                    </React.Fragment>
                  );
                })}

                {/* Collapse / Expand Descendants Toggle */}
                {unit.hasChildren && (
                  <button
                    type="button"
                    data-card-interactive="true"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleCollapse(unit.id);
                    }}
                    title={
                      unit.isCollapsed
                        ? `Mở rộng (${unit.totalDescendantsCount} con cháu)`
                        : 'Thu gọn nhánh con cháu'
                    }
                    style={{
                      left:
                        orientation === 'top-down'
                          ? unit.primaryX + layout.cardWidth / 2 - 14
                          : unit.x + unit.width - 10,
                      top:
                        orientation === 'top-down'
                          ? unit.y + unit.height - 10
                          : unit.primaryY + layout.cardHeight / 2 - 11,
                    }}
                    className={`absolute z-10 h-[22px] px-1.5 rounded-full border text-[10px] font-bold flex items-center gap-0.5 shadow-sm transition-colors cursor-pointer ${
                      unit.isCollapsed
                        ? 'bg-[#8B1E1E] text-[#FDE68A] border-[#681212] hover:bg-[#681212]'
                        : 'bg-[#FFFDF8] text-[#5C4938] border-[#CBBBA0] hover:bg-[#F3E6CC]'
                    }`}
                  >
                    {unit.isCollapsed ? (
                      <>
                        {orientation === 'top-down' ? (
                          <Plus className="w-2.5 h-2.5" />
                        ) : (
                          <ChevronRight className="w-3 h-3" />
                        )}
                        <span>{unit.totalDescendantsCount}</span>
                      </>
                    ) : orientation === 'top-down' ? (
                      <Minus className="w-2.5 h-2.5" />
                    ) : (
                      <ChevronDown className="w-3 h-3" />
                    )}
                  </button>
                )}
              </React.Fragment>
            ))}
          </div>
        </div>

        {/* Bottom-Left Zoom, Fit View & Tree Density Controls */}
        <div className="no-print absolute bottom-4 left-4 z-20 flex flex-wrap items-center gap-1.5 bg-[#FFFDF8]/95 backdrop-blur-sm border border-[#D9C7A7] rounded-xl p-1.5 shadow-lg">
          <button
            type="button"
            onClick={() => zoomAtPoint(1.2)}
            className="p-2 rounded-lg hover:bg-[#F3E6CC] text-[#4A3328] transition-colors cursor-pointer"
            title="Phóng to"
          >
            <Plus className="w-4 h-4" />
          </button>
          <span className="text-xs font-semibold text-[#5C4938] min-w-[44px] text-center">
            {Math.round(viewport.scale * 100)}%
          </span>
          <button
            type="button"
            onClick={() => zoomAtPoint(0.83)}
            className="p-2 rounded-lg hover:bg-[#F3E6CC] text-[#4A3328] transition-colors cursor-pointer"
            title="Thu nhỏ"
          >
            <Minus className="w-4 h-4" />
          </button>
          <div className="w-px h-5 bg-[#E2D4BA] mx-0.5" />
          <button
            type="button"
            onClick={fitView}
            className="px-2.5 py-1.5 rounded-lg hover:bg-[#F3E6CC] text-[#8B1E1E] text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
            title="Căn giữa toàn bộ cây (Fit View)"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>Căn giữa</span>
          </button>
          <button
            type="button"
            onClick={onExpandAll}
            className="px-2 py-1.5 rounded-lg hover:bg-[#F3E6CC] text-[#4A3328] text-xs font-medium flex items-center gap-1 transition-colors cursor-pointer"
            title="Mở rộng toàn bộ các nhánh"
          >
            <Expand className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Mở hết</span>
          </button>
          <button
            type="button"
            onClick={onCollapseDeep}
            className="px-2 py-1.5 rounded-lg hover:bg-[#F3E6CC] text-[#4A3328] text-xs font-medium flex items-center gap-1 transition-colors cursor-pointer"
            title="Thu gọn từ Đời 5 trở xuống"
          >
            <Shrink className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Gọn Đời 5+</span>
          </button>
        </div>

        {/* Bottom-Right Interactive Mini-Map */}
        <div className="no-print hidden md:block absolute bottom-4 right-4 z-20 bg-[#FFFDF8]/95 backdrop-blur-sm border border-[#D9C7A7] rounded-xl p-2 shadow-lg">
          <div className="flex items-center justify-between text-[10px] font-semibold text-[#6B5B4D] mb-1 px-0.5">
            <span className="flex items-center gap-1">
              <Compass className="w-3 h-3 text-[#8B1E1E]" />
              Bản đồ thu nhỏ
            </span>
            <span>{layout.units.length} cụm</span>
          </div>
          <svg
            width={miniW}
            height={miniH}
            onClick={handleMinimapClick}
            className="bg-[#F9F4E8] border border-[#E5D7BC] rounded-lg cursor-crosshair block"
          >
            {layout.units.map((u) => (
              <rect
                key={`m-${u.id}`}
                x={u.x * miniScale}
                y={u.y * miniScale}
                width={Math.max(2, u.width * miniScale)}
                height={Math.max(2, u.height * miniScale)}
                rx={1}
                fill={
                  selectedMemberId === u.id
                    ? '#8B1E1E'
                    : pathSet.has(u.id)
                      ? '#D97706'
                      : '#9B7E5C'
                }
                opacity={0.75}
              />
            ))}
            <rect
              x={Math.max(0, viewBoxRect.x)}
              y={Math.max(0, viewBoxRect.y)}
              width={Math.min(miniW, Math.max(10, viewBoxRect.w))}
              height={Math.min(miniH, Math.max(10, viewBoxRect.h))}
              fill="#8B1E1E"
              fillOpacity={0.12}
              stroke="#8B1E1E"
              strokeWidth={1.5}
              rx={2}
            />
          </svg>
        </div>
      </div>
    );
  }
);

TreeCanvas.displayName = 'TreeCanvas';
