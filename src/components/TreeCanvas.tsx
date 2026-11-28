import React, {
  forwardRef,
  memo,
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
  type TreeLayoutResult,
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

interface WorldBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

const MIN_SCALE = 0.12;
const MAX_SCALE = 2.0;
const LOD_SIMPLE_THRESHOLD = 0.34;
const OVERSCAN_PX = 450;

/**
 * Memoized static mini-map background nodes so pan/zoom never re-renders 390+ SVG rects.
 */
const MinimapNodes = memo<{
  units: PositionedUnit[];
  miniScale: number;
  selectedMemberId: string | null;
  pathSet: Set<string>;
}>(({ units, miniScale, selectedMemberId, pathSet }) => (
  <>
    {units.map((u) => (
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
  </>
));
MinimapNodes.displayName = 'MinimapNodes';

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
    const transformLayerRef = useRef<HTMLDivElement>(null);
    const exportSurfaceRef = useRef<HTMLDivElement>(null);
    const minimapViewportRef = useRef<SVGRectElement>(null);
    const zoomLabelRef = useRef<HTMLSpanElement>(null);
    const rulerLayerRef = useRef<HTMLDivElement>(null);

    // Hot mutable viewport state for 60fps imperative GPU transforms (zero React re-renders during pan/zoom)
    const viewportRef = useRef<ViewportTransform>({
      x: 40,
      y: 24,
      scale: 0.6,
    });
    const rafIdRef = useRef<number | null>(null);
    const idleTimerRef = useRef<number | null>(null);
    const panOriginRef = useRef<{
      mx: number;
      my: number;
      vx: number;
      vy: number;
    } | null>(null);

    const [isPanning, setIsPanning] = useState(false);
    const [isExporting, setIsExporting] = useState(false);
    const [lodSimple, setLodSimple] = useState(false);
    const [cullBounds, setCullBounds] = useState<WorldBounds>({
      minX: -1000,
      minY: -1000,
      maxX: 6000,
      maxY: 4000,
    });

    const pathSet = useMemo(
      () => new Set(relationshipPathIds),
      [relationshipPathIds]
    );

    const layout: TreeLayoutResult = useMemo(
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

    const miniW = 190;
    const miniH = 124;
    const miniScale = useMemo(
      () => Math.min(miniW / layout.width, miniH / layout.height),
      [layout.width, layout.height]
    );

    const computeCurrentWorldBounds = useCallback(
      (vp: ViewportTransform): WorldBounds => {
        const el = containerRef.current;
        const cw = el?.clientWidth || 1200;
        const ch = el?.clientHeight || 720;
        const worldOverscan = OVERSCAN_PX / Math.max(0.15, vp.scale);
        return {
          minX: -vp.x / vp.scale - worldOverscan,
          minY: -vp.y / vp.scale - worldOverscan,
          maxX: (cw - vp.x) / vp.scale + worldOverscan,
          maxY: (ch - vp.y) / vp.scale + worldOverscan,
        };
      },
      []
    );

    const syncCullAndLod = useCallback(
      (force = false) => {
        const vp = viewportRef.current;
        const nextSimple = vp.scale < LOD_SIMPLE_THRESHOLD;
        setLodSimple((prev) => (prev !== nextSimple ? nextSimple : prev));

        const next = computeCurrentWorldBounds(vp);
        setCullBounds((prev) => {
          if (force) return next;
          // Only trigger React re-cull if viewport moved significantly or zoom changed bounds meaningfully
          const el = containerRef.current;
          const cw = el?.clientWidth || 1200;
          const ch = el?.clientHeight || 720;
          const viewMinX = -vp.x / vp.scale;
          const viewMinY = -vp.y / vp.scale;
          const viewMaxX = (cw - vp.x) / vp.scale;
          const viewMaxY = (ch - vp.y) / vp.scale;

          const stillInsideOverscan =
            viewMinX >= prev.minX &&
            viewMinY >= prev.minY &&
            viewMaxX <= prev.maxX &&
            viewMaxY <= prev.maxY;

          const prevW = prev.maxX - prev.minX;
          const nextW = next.maxX - next.minX;
          const scaleDrifted = Math.abs(prevW - nextW) / Math.max(1, prevW) > 0.25;

          if (stillInsideOverscan && !scaleDrifted) {
            return prev;
          }
          return next;
        });
      },
      [computeCurrentWorldBounds]
    );

    // Apply transform directly to DOM inside RAF without React reconciliation
    const applyDomTransform = useCallback(() => {
      const vp = viewportRef.current;
      if (transformLayerRef.current) {
        transformLayerRef.current.style.transform = `translate3d(${vp.x}px, ${vp.y}px, 0) scale(${vp.scale})`;
      }
      if (zoomLabelRef.current) {
        zoomLabelRef.current.textContent = `${Math.round(vp.scale * 100)}%`;
      }
      if (minimapViewportRef.current && containerRef.current) {
        const cw = containerRef.current.clientWidth || 1000;
        const ch = containerRef.current.clientHeight || 640;
        const rx = Math.max(0, (-vp.x / vp.scale) * miniScale);
        const ry = Math.max(0, (-vp.y / vp.scale) * miniScale);
        const rw = Math.min(miniW, Math.max(10, (cw / vp.scale) * miniScale));
        const rh = Math.min(miniH, Math.max(10, (ch / vp.scale) * miniScale));
        minimapViewportRef.current.setAttribute('x', String(rx));
        minimapViewportRef.current.setAttribute('y', String(ry));
        minimapViewportRef.current.setAttribute('width', String(rw));
        minimapViewportRef.current.setAttribute('height', String(rh));
      }
      if (rulerLayerRef.current) {
        const pills = rulerLayerRef.current.children;
        for (let i = 0; i < layout.bands.length && i < pills.length; i++) {
          const band = layout.bands[i];
          const pill = pills[i] as HTMLElement;
          if (orientation === 'top-down') {
            const screenY = (band.pos + 24) * vp.scale + vp.y;
            pill.style.transform = `translate3d(0, ${screenY}px, 0)`;
          } else {
            const screenX = (band.pos + 16) * vp.scale + vp.x;
            pill.style.transform = `translate3d(${screenX}px, 0, 0)`;
          }
        }
      }
    }, [layout.bands, miniScale, orientation]);

    const scheduleViewportUpdate = useCallback(
      (nextVp: ViewportTransform, immediateSync = false) => {
        viewportRef.current = nextVp;
        if (rafIdRef.current === null) {
          rafIdRef.current = requestAnimationFrame(() => {
            rafIdRef.current = null;
            applyDomTransform();
          });
        }

        if (immediateSync) {
          if (idleTimerRef.current !== null) {
            window.clearTimeout(idleTimerRef.current);
            idleTimerRef.current = null;
          }
          syncCullAndLod(true);
        } else {
          // Check LOD threshold or edge-of-overscan lazily after interaction settles
          const nextSimple = nextVp.scale < LOD_SIMPLE_THRESHOLD;
          setLodSimple((prev) => (prev !== nextSimple ? nextSimple : prev));

          if (idleTimerRef.current !== null) {
            window.clearTimeout(idleTimerRef.current);
          }
          idleTimerRef.current = window.setTimeout(() => {
            idleTimerRef.current = null;
            syncCullAndLod(false);
          }, 90);
        }
      },
      [applyDomTransform, syncCullAndLod]
    );

    useEffect(() => {
      return () => {
        if (rafIdRef.current !== null) cancelAnimationFrame(rafIdRef.current);
        if (idleTimerRef.current !== null) clearTimeout(idleTimerRef.current);
      };
    }, []);

    const fitView = useCallback(() => {
      const el = containerRef.current;
      if (!el || layout.units.length === 0) return;
      const cw = el.clientWidth || 1000;
      const ch = el.clientHeight || 640;
      const scaleX = cw / layout.width;
      const scaleY = ch / layout.height;
      const nextScale = Math.max(
        MIN_SCALE,
        Math.min(0.95, Math.min(scaleX, scaleY) * 0.92)
      );
      const tx = (cw - layout.width * nextScale) / 2;
      const ty =
        orientation === 'top-down' ? 20 : (ch - layout.height * nextScale) / 2;
      scheduleViewportUpdate(
        {
          x: Math.max(-layout.width * nextScale + 120, tx),
          y: Math.max(-layout.height * nextScale + 120, ty),
          scale: nextScale,
        },
        true
      );
    }, [layout.width, layout.height, layout.units.length, orientation, scheduleViewportUpdate]);

    // Fit view on initial mount, orientation switch, or branch switch
    useEffect(() => {
      fitView();
    }, [orientation, filters.branchFilter]); // eslint-disable-line react-hooks/exhaustive-deps

    // Re-sync minimap & culling whenever layout dimensions change
    useEffect(() => {
      applyDomTransform();
      syncCullAndLod(true);
    }, [layout, applyDomTransform, syncCullAndLod]);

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
        const targetScale = Math.max(viewportRef.current.scale, 0.85);
        scheduleViewportUpdate(
          {
            x: cw / 2 - targetX * targetScale,
            y: ch / 2 - targetY * targetScale,
            scale: targetScale,
          },
          true
        );
      },
      [layout, scheduleViewportUpdate]
    );

    const exportPng = useCallback(
      async (fileName = 'gia-pha-nguyen-dinh.png') => {
        setIsExporting(true);
        // Wait two frames so all culled nodes mount in full detail before capture
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        try {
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
        } finally {
          setIsExporting(false);
        }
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
        const prev = viewportRef.current;
        const nextScale = Math.max(
          MIN_SCALE,
          Math.min(MAX_SCALE, prev.scale * factor)
        );
        const ratio = nextScale / prev.scale;
        scheduleViewportUpdate({
          scale: nextScale,
          x: px - (px - prev.x) * ratio,
          y: py - (py - prev.y) * ratio,
        });
      },
      [scheduleViewportUpdate]
    );

    useEffect(() => {
      const el = containerRef.current;
      if (!el) return;
      const onWheelNative = (e: WheelEvent) => {
        e.preventDefault();
        // Normalize line/page wheel deltas across mice and trackpads
        const rawDelta =
          e.deltaMode === 1
            ? e.deltaY * 32
            : e.deltaMode === 2
              ? e.deltaY * 400
              : e.deltaY;
        const delta = Math.max(-180, Math.min(180, rawDelta));
        const factor = Math.exp(-delta * 0.0018);
        zoomAtPoint(factor, e.clientX, e.clientY);
      };
      el.addEventListener('wheel', onWheelNative, { passive: false });
      return () => el.removeEventListener('wheel', onWheelNative);
    }, [zoomAtPoint]);

    const handleMouseDown = (e: React.MouseEvent) => {
      if ((e.target as HTMLElement).closest('[data-card-interactive="true"]')) {
        return;
      }
      setIsPanning(true);
      panOriginRef.current = {
        mx: e.clientX,
        my: e.clientY,
        vx: viewportRef.current.x,
        vy: viewportRef.current.y,
      };
    };

    useEffect(() => {
      const handleMove = (e: MouseEvent) => {
        if (!panOriginRef.current) return;
        const dx = e.clientX - panOriginRef.current.mx;
        const dy = e.clientY - panOriginRef.current.my;
        scheduleViewportUpdate({
          scale: viewportRef.current.scale,
          x: panOriginRef.current.vx + dx,
          y: panOriginRef.current.vy + dy,
        });
      };
      const handleUp = () => {
        if (!panOriginRef.current) return;
        setIsPanning(false);
        panOriginRef.current = null;
        syncCullAndLod(false);
      };
      window.addEventListener('mousemove', handleMove);
      window.addEventListener('mouseup', handleUp);
      return () => {
        window.removeEventListener('mousemove', handleMove);
        window.removeEventListener('mouseup', handleUp);
      };
    }, [scheduleViewportUpdate, syncCullAndLod]);

    const handleMinimapClick = (e: React.MouseEvent<SVGSVGElement>) => {
      const svgRect = e.currentTarget.getBoundingClientRect();
      const mx = e.clientX - svgRect.left;
      const my = e.clientY - svgRect.top;
      const worldX = mx / miniScale;
      const worldY = my / miniScale;
      const el = containerRef.current;
      if (!el) return;
      const s = viewportRef.current.scale;
      scheduleViewportUpdate(
        {
          scale: s,
          x: el.clientWidth / 2 - worldX * s,
          y: el.clientHeight / 2 - worldY * s,
        },
        true
      );
    };

    // Viewport-culled units & edges (bypassed only during full-tree PNG export)
    const visibleUnits = useMemo(() => {
      if (isExporting) return layout.units;
      return layout.units.filter(
        (u) =>
          u.x + u.width >= cullBounds.minX &&
          u.x <= cullBounds.maxX &&
          u.y + u.height >= cullBounds.minY &&
          u.y <= cullBounds.maxY
      );
    }, [layout.units, cullBounds, isExporting]);

    const visibleEdges = useMemo(() => {
      if (isExporting) return layout.edges;
      return layout.edges.filter((edge) => {
        const minX = Math.min(edge.fromX, edge.toX);
        const maxX = Math.max(edge.fromX, edge.toX);
        const minY = Math.min(edge.fromY, edge.toY);
        const maxY = Math.max(edge.fromY, edge.toY);
        return (
          maxX >= cullBounds.minX &&
          minX <= cullBounds.maxX &&
          maxY >= cullBounds.minY &&
          minY <= cullBounds.maxY
        );
      });
    }, [layout.edges, cullBounds, isExporting]);

    // SVG bounding box covering culled region (keeps SVG element small and fast!)
    const svgView = useMemo(() => {
      if (isExporting) {
        return { x: 0, y: 0, width: layout.width, height: layout.height };
      }
      const x = Math.max(0, Math.floor(cullBounds.minX));
      const y = Math.max(0, Math.floor(cullBounds.minY));
      const maxX = Math.min(layout.width, Math.ceil(cullBounds.maxX));
      const maxY = Math.min(layout.height, Math.ceil(cullBounds.maxY));
      return {
        x,
        y,
        width: Math.max(1, maxX - x),
        height: Math.max(1, maxY - y),
      };
    }, [cullBounds, isExporting, layout.width, layout.height]);

    const useSimpleCards = lodSimple && !isExporting;
    const hasSearchActive = searchHighlightIds.size > 0;

    const renderPersonCard = (
      unit: PositionedUnit,
      cardX: number,
      cardY: number,
      person: FamilyMember | undefined,
      spouseFallback?: SpouseInfo,
      isPrimary = true
    ) => {
      const id =
        person?.id || spouseFallback?.personId || spouseFallback?.id || unit.id;
      const fullName = person?.fullName || spouseFallback?.fullName || '';
      const gender =
        person?.gender || (unit.primary.gender === 'male' ? 'female' : 'male');
      const isAlive = person ? person.isAlive : spouseFallback?.isAlive ?? true;
      const isSelected = selectedMemberId === id;
      const isSearchHit = searchHighlightIds.has(id);
      const isOnPath = pathSet.has(id);
      const dimmed = hasSearchActive && !isSearchHit && !isSelected && !isOnPath;
      const clickableId = person?.id || spouseFallback?.personId;

      const borderColor = isOnPath
        ? 'border-[#D97706] ring-2 ring-[#F59E0B]'
        : isSelected
          ? 'border-[#8B1E1E] ring-2 ring-[#8B1E1E]/60'
          : isSearchHit
            ? 'border-[#B8860B] ring-2 ring-[#FDE047]'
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

      const avatar = person?.avatar;
      const birthYr = person
        ? extractYear(person.birthDateSolar) ?? extractYear(person.birthDateLunar)
        : extractYear(spouseFallback?.birthYear);
      const deathYr = person
        ? extractYear(person.deathDateSolar) ?? extractYear(person.deathDateLunar)
        : extractYear(spouseFallback?.deathYear);
      const ageLabel = person ? computeMemberAgeLabel(person) : null;
      const gioLunar = person?.deathDateLunar || spouseFallback?.deathDateLunar;
      const accentBar = !isAlive
        ? 'bg-[#5C5346]'
        : gender === 'male'
          ? 'bg-[#2B4C65]'
          : 'bg-[#9B3D4C]';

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
          className={`absolute rounded-xl border-2 ${borderColor} ${bgClass} cursor-pointer select-none overflow-hidden flex flex-col hover:border-[#8B1E1E] ${
            dimmed ? 'opacity-25' : ''
          }`}
        >
          <div className={`h-1.5 w-full ${accentBar} shrink-0`} />

          {!isAlive && (
            <div
              title="Đã mất"
              className="absolute top-1.5 right-0 bg-[#3E352B] text-[#FDE68A] text-[9px] font-semibold px-1.5 py-0.5 rounded-bl-md"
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
                    loading="lazy"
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
                  <span className="text-[9px] font-bold px-1 rounded bg-[#F3E6CC] text-[#7C4A03] shrink-0">
                    {spouseFallback.marriageOrder === 1
                      ? 'Cả'
                      : `V${spouseFallback.marriageOrder}`}
                  </span>
                )}
                <p
                  className={`font-bold leading-tight text-[#2C1E16] line-clamp-2 ${
                    filters.compactCards
                      ? 'text-[12px] text-center w-full'
                      : 'text-[12.5px]'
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
                      {isAlive
                        ? 'nay'
                        : deathYr
                          ? `${deathYr}`
                          : gioLunar
                            ? `Giỗ ${gioLunar}`
                            : 'Đã mất'}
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
        onMouseDown={handleMouseDown}
        className={`relative flex-1 w-full h-full overflow-hidden parchment-grid select-none ${
          isPanning ? 'cursor-grabbing' : 'cursor-grab'
        }`}
      >
        {/* Zero-sized GPU-accelerated Transform Anchor (avoids 50,000px backing texture allocation) */}
        <div
          ref={transformLayerRef}
          style={{
            transform: `translate3d(${viewportRef.current.x}px, ${viewportRef.current.y}px, 0) scale(${viewportRef.current.scale})`,
            transformOrigin: '0 0',
          }}
          className="absolute top-0 left-0 w-0 h-0 overflow-visible"
        >
          <div ref={exportSurfaceRef} className="relative overflow-visible">
            {/* Generation band stripes limited to active culled viewport */}
            {layout.bands.map((band, idx) => {
              if (idx % 2 !== 1) return null;
              if (orientation === 'top-down') {
                return (
                  <div
                    key={band.generation}
                    style={{
                      top: band.pos,
                      left: svgView.x,
                      width: svgView.width,
                      height: band.size,
                    }}
                    className="absolute pointer-events-none bg-[#EFE4CC]/40 border-y border-[#E3D3B3]/50"
                  />
                );
              }
              return (
                <div
                  key={band.generation}
                  style={{
                    left: band.pos,
                    top: svgView.y,
                    width: band.size,
                    height: svgView.height,
                  }}
                  className="absolute pointer-events-none bg-[#EFE4CC]/40 border-x border-[#E3D3B3]/50"
                />
              );
            })}

            {/* Culled SVG Edges, Couple Dashed Lines & Macro-LOD SVG Nodes */}
            <svg
              style={{ left: svgView.x, top: svgView.y }}
              width={svgView.width}
              height={svgView.height}
              viewBox={`${svgView.x} ${svgView.y} ${svgView.width} ${svgView.height}`}
              className={`absolute overflow-visible ${useSimpleCards ? '' : 'pointer-events-none'}`}
            >
              {visibleEdges.map((edge) => {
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

              {visibleUnits.map((u) =>
                u.spouses.map((sp, idx) => {
                  const prevX = idx === 0 ? u.primaryX : u.spouses[idx - 1].x;
                  const prevY = idx === 0 ? u.primaryY : u.spouses[idx - 1].y;
                  if (orientation === 'top-down') {
                    const cy = u.primaryY + layout.cardHeight / 2;
                    return (
                      <line
                        key={`sp-${u.id}-${idx}`}
                        x1={prevX + layout.cardWidth}
                        y1={cy}
                        x2={sp.x}
                        y2={cy}
                        stroke="#9B3D4C"
                        strokeWidth={2}
                        strokeDasharray="4 3"
                      />
                    );
                  }
                  const cx = u.primaryX + layout.cardWidth / 2;
                  return (
                    <line
                      key={`sp-${u.id}-${idx}`}
                      x1={cx}
                      y1={prevY + layout.cardHeight}
                      x2={cx}
                      y2={sp.y}
                      stroke="#9B3D4C"
                      strokeWidth={2}
                      strokeDasharray="4 3"
                    />
                  );
                })
              )}

              {/* Pure SVG Macro-LOD cards when zoomed out (< 34%) for 60fps overview */}
              {useSimpleCards &&
                visibleUnits.map((unit) => {
                  const renderSvgNode = (
                    id: string,
                    x: number,
                    y: number,
                    name: string,
                    gender: 'male' | 'female',
                    isAlive: boolean,
                    clickableId?: string
                  ) => {
                    const isSel = selectedMemberId === id;
                    const isHit = searchHighlightIds.has(id);
                    const isPath = pathSet.has(id);
                    const stroke = isPath
                      ? '#D97706'
                      : isSel
                        ? '#8B1E1E'
                        : isHit
                          ? '#B8860B'
                          : !isAlive
                            ? '#5C5346'
                            : gender === 'male'
                              ? '#2B4C65'
                              : '#9B3D4C';
                    const fill = !isAlive
                      ? '#F4EFE4'
                      : gender === 'male'
                        ? '#FFFDF9'
                        : '#FFF9F6';
                    const op =
                      hasSearchActive && !isHit && !isSel && !isPath ? 0.25 : 1;
                    const shortName =
                      name.length > 18 ? `${name.slice(0, 17)}…` : name;

                    return (
                      <g
                        key={`svg-${unit.id}-${id}`}
                        data-card-interactive="true"
                        opacity={op}
                        style={{ cursor: clickableId ? 'pointer' : 'default' }}
                        onClick={() => clickableId && onSelectMember(clickableId)}
                      >
                        <rect
                          x={x}
                          y={y}
                          width={layout.cardWidth}
                          height={layout.cardHeight}
                          rx={8}
                          fill={fill}
                          stroke={stroke}
                          strokeWidth={isSel || isPath || isHit ? 4 : 2}
                        />
                        <text
                          x={x + layout.cardWidth / 2}
                          y={y + layout.cardHeight / 2 + 5}
                          textAnchor="middle"
                          fontSize={16}
                          fontWeight="bold"
                          fill="#2C1E16"
                        >
                          {shortName}
                        </text>
                      </g>
                    );
                  };

                  return (
                    <React.Fragment key={`svg-u-${unit.id}`}>
                      {renderSvgNode(
                        unit.primary.id,
                        unit.primaryX,
                        unit.primaryY,
                        unit.primary.fullName,
                        unit.primary.gender,
                        unit.primary.isAlive,
                        unit.primary.id
                      )}
                      {unit.spouses.map((sp) =>
                        renderSvgNode(
                          sp.member?.id || sp.info.personId || sp.info.id,
                          sp.x,
                          sp.y,
                          sp.member?.fullName || sp.info.fullName,
                          sp.member?.gender ||
                            (unit.primary.gender === 'male' ? 'female' : 'male'),
                          sp.member ? sp.member.isAlive : sp.info.isAlive,
                          sp.member?.id || sp.info.personId
                        )
                      )}
                    </React.Fragment>
                  );
                })}
            </svg>

            {/* Detailed HTML Couple Units (rendered only when zoomed in >= 34% or exporting PNG) */}
            {!useSimpleCards &&
              visibleUnits.map((unit) => (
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
                      {!useSimpleCards && (
                        <div
                          style={{ left: badgeX, top: badgeY }}
                          className="absolute w-[18px] h-[18px] rounded-full bg-[#FFFDF8] border border-[#9B3D4C]/60 flex items-center justify-center pointer-events-none"
                        >
                          <Heart className="w-2.5 h-2.5 text-[#9B3D4C] fill-[#9B3D4C]/25" />
                        </div>
                      )}
                    </React.Fragment>
                  );
                })}

                {unit.hasChildren && !useSimpleCards && (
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
                    className={`absolute z-10 h-[22px] px-1.5 rounded-full border text-[10px] font-bold flex items-center gap-0.5 cursor-pointer ${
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

        {/* Floating Generation Ruler (Pinned to Left for Top-Down, Top for Left-Right) */}
        <div
          ref={rulerLayerRef}
          className={`no-print pointer-events-none absolute z-15 ${
            orientation === 'top-down' ? 'left-2.5 top-0 w-0' : 'top-2.5 left-0 h-0'
          }`}
        >
          {layout.bands.map((band) => (
            <div
              key={`r-${band.generation}`}
              className="absolute top-0 left-0 whitespace-nowrap px-2.5 py-1 rounded-full bg-[#8B1E1E]/88 text-[#FDE68A] text-[10.5px] font-bold shadow-xs will-change-transform"
            >
              {getGenerationLabel(band.generation)}
            </div>
          ))}
        </div>

        {/* Bottom-Left Zoom, Fit View & Tree Density Controls */}
        <div className="no-print absolute bottom-4 left-4 z-20 flex flex-wrap items-center gap-1.5 bg-[#FFFDF8]/95 border border-[#D9C7A7] rounded-xl p-1.5 shadow-lg">
          <button
            type="button"
            onClick={() => zoomAtPoint(1.22)}
            className="p-2 rounded-lg hover:bg-[#F3E6CC] text-[#4A3328] cursor-pointer"
            title="Phóng to"
          >
            <Plus className="w-4 h-4" />
          </button>
          <span
            ref={zoomLabelRef}
            className="text-xs font-semibold text-[#5C4938] min-w-[44px] text-center"
          >
            {Math.round(viewportRef.current.scale * 100)}%
          </span>
          <button
            type="button"
            onClick={() => zoomAtPoint(0.82)}
            className="p-2 rounded-lg hover:bg-[#F3E6CC] text-[#4A3328] cursor-pointer"
            title="Thu nhỏ"
          >
            <Minus className="w-4 h-4" />
          </button>
          <div className="w-px h-5 bg-[#E2D4BA] mx-0.5" />
          <button
            type="button"
            onClick={fitView}
            className="px-2.5 py-1.5 rounded-lg hover:bg-[#F3E6CC] text-[#8B1E1E] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            title="Căn giữa toàn bộ cây (Fit View)"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>Căn giữa</span>
          </button>
          <button
            type="button"
            onClick={onExpandAll}
            className="px-2 py-1.5 rounded-lg hover:bg-[#F3E6CC] text-[#4A3328] text-xs font-medium flex items-center gap-1 cursor-pointer"
            title="Mở rộng toàn bộ các nhánh"
          >
            <Expand className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Mở hết</span>
          </button>
          <button
            type="button"
            onClick={onCollapseDeep}
            className="px-2 py-1.5 rounded-lg hover:bg-[#F3E6CC] text-[#4A3328] text-xs font-medium flex items-center gap-1 cursor-pointer"
            title="Thu gọn từ Đời 5 trở xuống"
          >
            <Shrink className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Gọn Đời 5+</span>
          </button>
        </div>

        {/* Bottom-Right Interactive Mini-Map */}
        <div className="no-print hidden md:block absolute bottom-4 right-4 z-20 bg-[#FFFDF8]/95 border border-[#D9C7A7] rounded-xl p-2 shadow-lg">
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
            <MinimapNodes
              units={layout.units}
              miniScale={miniScale}
              selectedMemberId={selectedMemberId}
              pathSet={pathSet}
            />
            <rect
              ref={minimapViewportRef}
              x={0}
              y={0}
              width={40}
              height={30}
              fill="#8B1E1E"
              fillOpacity={0.14}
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
