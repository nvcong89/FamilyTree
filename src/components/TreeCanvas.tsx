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

const MIN_SCALE = 0.04;
const MAX_SCALE = 2.0;
const LOD_HTML_THRESHOLD = 0.42;
const OVERSCAN_PX = 400;

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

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

interface HtmlPersonCardProps {
  id: string;
  cardX: number;
  cardY: number;
  cardWidth: number;
  cardHeight: number;
  fullName: string;
  gender: 'male' | 'female';
  isAlive: boolean;
  generation: number;
  compactCards: boolean;
  isPrimary: boolean;
  spouseCount: number;
  marriageOrder?: number;
  person?: FamilyMember;
  spouseFallback?: SpouseInfo;
  isSelected: boolean;
  isSearchHit: boolean;
  isOnPath: boolean;
  dimmed: boolean;
  clickableId?: string;
  onSelectMember: (id: string) => void;
}

const HtmlPersonCard = memo<HtmlPersonCardProps>(
  ({
    cardX,
    cardY,
    cardWidth,
    cardHeight,
    fullName,
    gender,
    isAlive,
    generation,
    compactCards,
    isPrimary,
    spouseCount,
    marriageOrder,
    person,
    spouseFallback,
    isSelected,
    isSearchHit,
    isOnPath,
    dimmed,
    clickableId,
    onSelectMember,
  }) => {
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

    const accentBar = !isAlive
      ? 'bg-[#5C5346]'
      : gender === 'male'
        ? 'bg-[#2B4C65]'
        : 'bg-[#9B3D4C]';

    const avatar = person?.avatar;
    const birthYr = person
      ? extractYear(person.birthDateSolar) ?? extractYear(person.birthDateLunar)
      : extractYear(spouseFallback?.birthYear);
    const deathYr = person
      ? extractYear(person.deathDateSolar) ?? extractYear(person.deathDateLunar)
      : extractYear(spouseFallback?.deathYear);
    const ageLabel = person ? computeMemberAgeLabel(person) : null;
    const gioLunar = person?.deathDateLunar || spouseFallback?.deathDateLunar;

    return (
      <div
        data-card-interactive="true"
        onClick={() => clickableId && onSelectMember(clickableId)}
        style={{
          left: cardX,
          top: cardY,
          width: cardWidth,
          height: cardHeight,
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
          {!compactCards && (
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
              {!isPrimary && spouseCount > 1 && marriageOrder && (
                <span className="text-[9px] font-bold px-1 rounded bg-[#F3E6CC] text-[#7C4A03] shrink-0">
                  {marriageOrder === 1 ? 'Cả' : `V${marriageOrder}`}
                </span>
              )}
              <p
                className={`font-bold leading-tight text-[#2C1E16] line-clamp-2 ${
                  compactCards
                    ? 'text-[12px] text-center w-full'
                    : 'text-[12.5px]'
                }`}
              >
                {fullName}
              </p>
            </div>

            {!compactCards && (
              <div className="mt-1 space-y-0.5 text-[10.5px] text-[#6B5B4D] leading-tight">
                <div className="flex items-center gap-1 flex-wrap">
                  <span className="font-medium text-[#8B1E1E]">
                    {getGenerationLabel(generation).replace(' (Thủy Tổ)', '')}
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
  }
);
HtmlPersonCard.displayName = 'HtmlPersonCard';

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
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const htmlLayerRef = useRef<HTMLDivElement>(null);
    const minimapViewportRef = useRef<SVGRectElement>(null);
    const zoomLabelRef = useRef<HTMLSpanElement>(null);
    const rulerLayerRef = useRef<HTMLDivElement>(null);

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
      moved: boolean;
    } | null>(null);

    const [isPanning, setIsPanning] = useState(false);
    const [showHtmlCards, setShowHtmlCards] = useState(true);
    const [cullBounds, setCullBounds] = useState<WorldBounds>({
      minX: -1000,
      minY: -1000,
      maxX: 4000,
      maxY: 3000,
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

    const syncHtmlCulling = useCallback(
      (force = false) => {
        const vp = viewportRef.current;
        const shouldShowHtml = vp.scale >= LOD_HTML_THRESHOLD;
        setShowHtmlCards((prev) =>
          prev !== shouldShowHtml ? shouldShowHtml : prev
        );

        if (!shouldShowHtml) return;

        const next = computeCurrentWorldBounds(vp);
        setCullBounds((prev) => {
          if (force) return next;
          const el = containerRef.current;
          const cw = el?.clientWidth || 1200;
          const ch = el?.clientHeight || 720;
          const viewMinX = -vp.x / vp.scale;
          const viewMinY = -vp.y / vp.scale;
          const viewMaxX = (cw - vp.x) / vp.scale;
          const viewMaxY = (ch - vp.y) / vp.scale;

          const stillInside =
            viewMinX >= prev.minX &&
            viewMinY >= prev.minY &&
            viewMaxX <= prev.maxX &&
            viewMaxY <= prev.maxY;

          const prevW = prev.maxX - prev.minX;
          const nextW = next.maxX - next.minX;
          const scaleDrifted = Math.abs(prevW - nextW) / Math.max(1, prevW) > 0.25;
          if (stillInside && !scaleDrifted) return prev;
          return next;
        });
      },
      [computeCurrentWorldBounds]
    );

    // Paint bands, edges, dashed spouse lines, and (at < 42% zoom) Canvas 2D macro cards in < 2ms
    const drawCanvas = useCallback(() => {
      const canvas = canvasRef.current;
      const container = containerRef.current;
      if (!canvas || !container) return;

      const cw = container.clientWidth || 1000;
      const ch = container.clientHeight || 640;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const targetW = Math.floor(cw * dpr);
      const targetH = Math.floor(ch * dpr);

      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const vp = viewportRef.current;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cw, ch);

      ctx.save();
      ctx.translate(vp.x, vp.y);
      ctx.scale(vp.scale, vp.scale);

      const minX = -vp.x / vp.scale - 120;
      const minY = -vp.y / vp.scale - 120;
      const maxX = (cw - vp.x) / vp.scale + 120;
      const maxY = (ch - vp.y) / vp.scale + 120;

      // 1. Alternating generation bands
      ctx.fillStyle = 'rgba(239, 228, 204, 0.42)';
      ctx.strokeStyle = 'rgba(227, 211, 179, 0.55)';
      ctx.lineWidth = 1 / vp.scale;
      for (let i = 0; i < layout.bands.length; i++) {
        if (i % 2 !== 1) continue;
        const band = layout.bands[i];
        if (orientation === 'top-down') {
          if (band.pos + band.size < minY || band.pos > maxY) continue;
          ctx.fillRect(minX, band.pos, maxX - minX, band.size);
        } else {
          if (band.pos + band.size < minX || band.pos > maxX) continue;
          ctx.fillRect(band.pos, minY, band.size, maxY - minY);
        }
      }

      // 2. Orthogonal lineage edges (culled to viewport)
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const edge of layout.edges) {
        const eMinX = Math.min(edge.fromX, edge.toX);
        const eMaxX = Math.max(edge.fromX, edge.toX);
        const eMinY = Math.min(edge.fromY, edge.toY);
        const eMaxY = Math.max(edge.fromY, edge.toY);
        if (eMaxX < minX || eMinX > maxX || eMaxY < minY || eMinY > maxY) {
          continue;
        }
        ctx.beginPath();
        ctx.moveTo(edge.fromX, edge.fromY);
        if (orientation === 'top-down') {
          ctx.lineTo(edge.fromX, edge.midCoord);
          ctx.lineTo(edge.toX, edge.midCoord);
        } else {
          ctx.lineTo(edge.midCoord, edge.fromY);
          ctx.lineTo(edge.midCoord, edge.toY);
        }
        ctx.lineTo(edge.toX, edge.toY);
        ctx.strokeStyle = edge.isHighlighted
          ? '#D97706'
          : 'rgba(139, 69, 19, 0.45)';
        ctx.lineWidth = edge.isHighlighted ? 3.5 : 1.75;
        ctx.stroke();
      }

      // 3. Dashed marriage connectors (culled)
      ctx.save();
      ctx.strokeStyle = '#9B3D4C';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 3]);
      for (const u of layout.units) {
        if (
          u.spouses.length === 0 ||
          u.x + u.width < minX ||
          u.x > maxX ||
          u.y + u.height < minY ||
          u.y > maxY
        ) {
          continue;
        }
        for (let idx = 0; idx < u.spouses.length; idx++) {
          const sp = u.spouses[idx];
          const prevX = idx === 0 ? u.primaryX : u.spouses[idx - 1].x;
          const prevY = idx === 0 ? u.primaryY : u.spouses[idx - 1].y;
          ctx.beginPath();
          if (orientation === 'top-down') {
            const cy = u.primaryY + layout.cardHeight / 2;
            ctx.moveTo(prevX + layout.cardWidth, cy);
            ctx.lineTo(sp.x, cy);
          } else {
            const cx = u.primaryX + layout.cardWidth / 2;
            ctx.moveTo(cx, prevY + layout.cardHeight);
            ctx.lineTo(cx, sp.y);
          }
          ctx.stroke();
        }
      }
      ctx.restore();

      // 4. Macro-LOD Canvas 2D Cards (drawn when zoomed out < 42%, zero HTML cards in DOM!)
      if (vp.scale < LOD_HTML_THRESHOLD) {
        const hasSearch = searchHighlightIds.size > 0;
        const showLabels = vp.scale >= 0.14;
        ctx.font = '700 14px "Be Vietnam Pro", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        const drawMiniCard = (
          id: string,
          x: number,
          y: number,
          name: string,
          gender: 'male' | 'female',
          isAlive: boolean
        ) => {
          const isSel = selectedMemberId === id;
          const isHit = searchHighlightIds.has(id);
          const isPath = pathSet.has(id);
          const dimmed = hasSearch && !isHit && !isSel && !isPath;

          ctx.globalAlpha = dimmed ? 0.25 : 1;
          ctx.fillStyle = !isAlive
            ? '#F4EFE4'
            : gender === 'male'
              ? '#FFFDF9'
              : '#FFF9F6';
          ctx.strokeStyle = isPath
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
          ctx.lineWidth = isSel || isPath || isHit ? 4 : 2;

          drawRoundedRect(ctx, x, y, layout.cardWidth, layout.cardHeight, 8);
          ctx.fill();
          ctx.stroke();

          if (showLabels) {
            ctx.fillStyle = '#2C1E16';
            const shortName =
              name.length > 18 ? `${name.slice(0, 17)}…` : name;
            ctx.fillText(
              shortName,
              x + layout.cardWidth / 2,
              y + layout.cardHeight / 2
            );
          }
          ctx.globalAlpha = 1;
        };

        for (const u of layout.units) {
          if (
            u.x + u.width < minX ||
            u.x > maxX ||
            u.y + u.height < minY ||
            u.y > maxY
          ) {
            continue;
          }
          drawMiniCard(
            u.primary.id,
            u.primaryX,
            u.primaryY,
            u.primary.fullName,
            u.primary.gender,
            u.primary.isAlive
          );
          for (const sp of u.spouses) {
            const spId = sp.member?.id || sp.info.personId || sp.info.id;
            drawMiniCard(
              spId,
              sp.x,
              sp.y,
              sp.member?.fullName || sp.info.fullName,
              sp.member?.gender ||
                (u.primary.gender === 'male' ? 'female' : 'male'),
              sp.member ? sp.member.isAlive : sp.info.isAlive
            );
          }
        }
      }

      ctx.restore();
    }, [layout, orientation, pathSet, searchHighlightIds, selectedMemberId]);

    const applyDomTransform = useCallback(() => {
      const vp = viewportRef.current;
      drawCanvas();

      if (htmlLayerRef.current) {
        htmlLayerRef.current.style.transform = `translate3d(${vp.x}px, ${vp.y}px, 0) scale(${vp.scale})`;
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
    }, [drawCanvas, layout.bands, miniScale, orientation]);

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
          syncHtmlCulling(true);
        } else {
          if (idleTimerRef.current !== null) {
            window.clearTimeout(idleTimerRef.current);
          }
          idleTimerRef.current = window.setTimeout(() => {
            idleTimerRef.current = null;
            syncHtmlCulling(false);
          }, 95);
        }
      },
      [applyDomTransform, syncHtmlCulling]
    );

    useEffect(() => {
      return () => {
        if (rafIdRef.current !== null) cancelAnimationFrame(rafIdRef.current);
        if (idleTimerRef.current !== null) clearTimeout(idleTimerRef.current);
      };
    }, []);

    // Re-sync canvas & culling when container resizes (e.g. drawer opens/closes)
    useEffect(() => {
      const el = containerRef.current;
      if (!el || typeof ResizeObserver === 'undefined') return;
      const ro = new ResizeObserver(() => {
        applyDomTransform();
        syncHtmlCulling(false);
      });
      ro.observe(el);
      return () => ro.disconnect();
    }, [applyDomTransform, syncHtmlCulling]);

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
          x: tx,
          y: ty,
          scale: nextScale,
        },
        true
      );
    }, [layout.width, layout.height, layout.units.length, orientation, scheduleViewportUpdate]);

    useEffect(() => {
      fitView();
    }, [orientation, filters.branchFilter]); // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
      applyDomTransform();
      syncHtmlCulling(true);
    }, [layout, selectedMemberId, searchHighlightIds, relationshipPathIds, applyDomTransform, syncHtmlCulling]);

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

    // Direct offscreen Canvas 2D PNG export (< 150ms, zero DOM cloning freeze!)
    const exportPng = useCallback(
      async (fileName = 'gia-pha-nguyen-dinh.png') => {
        const maxDim = Math.max(layout.width, layout.height);
        const exportScale = maxDim > 6000 ? Math.max(0.25, 11000 / maxDim) : 1.5;
        const outW = Math.ceil(layout.width * exportScale);
        const outH = Math.ceil(layout.height * exportScale);

        const offscreen = document.createElement('canvas');
        offscreen.width = outW;
        offscreen.height = outH;
        const ctx = offscreen.getContext('2d');
        if (!ctx) return;

        ctx.fillStyle = '#faf5e9';
        ctx.fillRect(0, 0, outW, outH);
        ctx.scale(exportScale, exportScale);

        // Bands & labels
        for (let i = 0; i < layout.bands.length; i++) {
          const band = layout.bands[i];
          if (i % 2 === 1) {
            ctx.fillStyle = 'rgba(239, 228, 204, 0.45)';
            if (orientation === 'top-down') {
              ctx.fillRect(12, band.pos, layout.width - 24, band.size);
            } else {
              ctx.fillRect(band.pos, 12, band.size, layout.height - 24);
            }
          }
          ctx.fillStyle = '#8B1E1E';
          ctx.font = 'bold 12px "Be Vietnam Pro", sans-serif';
          ctx.textAlign = 'left';
          ctx.fillText(
            getGenerationLabel(band.generation),
            orientation === 'top-down' ? 20 : band.pos + 12,
            orientation === 'top-down' ? band.pos + 24 : 26
          );
        }

        // Edges
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (const edge of layout.edges) {
          ctx.beginPath();
          ctx.moveTo(edge.fromX, edge.fromY);
          if (orientation === 'top-down') {
            ctx.lineTo(edge.fromX, edge.midCoord);
            ctx.lineTo(edge.toX, edge.midCoord);
          } else {
            ctx.lineTo(edge.midCoord, edge.fromY);
            ctx.lineTo(edge.midCoord, edge.toY);
          }
          ctx.lineTo(edge.toX, edge.toY);
          ctx.strokeStyle = edge.isHighlighted ? '#D97706' : '#8B4513';
          ctx.lineWidth = edge.isHighlighted ? 3.5 : 1.75;
          ctx.stroke();
        }

        // Spouse dashed lines
        ctx.save();
        ctx.strokeStyle = '#9B3D4C';
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 3]);
        for (const u of layout.units) {
          for (let idx = 0; idx < u.spouses.length; idx++) {
            const sp = u.spouses[idx];
            const prevX = idx === 0 ? u.primaryX : u.spouses[idx - 1].x;
            const prevY = idx === 0 ? u.primaryY : u.spouses[idx - 1].y;
            ctx.beginPath();
            if (orientation === 'top-down') {
              const cy = u.primaryY + layout.cardHeight / 2;
              ctx.moveTo(prevX + layout.cardWidth, cy);
              ctx.lineTo(sp.x, cy);
            } else {
              const cx = u.primaryX + layout.cardWidth / 2;
              ctx.moveTo(cx, prevY + layout.cardHeight);
              ctx.lineTo(cx, sp.y);
            }
            ctx.stroke();
          }
        }
        ctx.restore();

        // All cards
        const drawExportCard = (
          x: number,
          y: number,
          name: string,
          gender: 'male' | 'female',
          isAlive: boolean,
          gen: number,
          birth?: string,
          deathLunar?: string
        ) => {
          ctx.fillStyle = !isAlive
            ? '#F4EFE4'
            : gender === 'male'
              ? '#FFFDF9'
              : '#FFF9F6';
          ctx.strokeStyle = !isAlive
            ? '#5C5346'
            : gender === 'male'
              ? '#2B4C65'
              : '#9B3D4C';
          ctx.lineWidth = 2;
          drawRoundedRect(ctx, x, y, layout.cardWidth, layout.cardHeight, 10);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#2C1E16';
          ctx.font = 'bold 12px "Be Vietnam Pro", sans-serif';
          ctx.textAlign = 'center';
          const shortName =
            name.length > 20 ? `${name.slice(0, 19)}…` : name;
          ctx.fillText(shortName, x + layout.cardWidth / 2, y + 34);

          ctx.fillStyle = '#6B5B4D';
          ctx.font = '10px "Be Vietnam Pro", sans-serif';
          const meta = [
            getGenerationLabel(gen).replace(' (Thủy Tổ)', ''),
            birth || '',
            !isAlive && deathLunar ? `Giỗ ${deathLunar}` : '',
          ]
            .filter(Boolean)
            .join(' • ');
          ctx.fillText(
            meta.slice(0, 26),
            x + layout.cardWidth / 2,
            y + layout.cardHeight - 16
          );
        };

        for (const u of layout.units) {
          drawExportCard(
            u.primaryX,
            u.primaryY,
            u.primary.fullName,
            u.primary.gender,
            u.primary.isAlive,
            u.generation,
            u.primary.birthDateSolar,
            u.primary.deathDateLunar
          );
          for (const sp of u.spouses) {
            drawExportCard(
              sp.x,
              sp.y,
              sp.member?.fullName || sp.info.fullName,
              sp.member?.gender ||
                (u.primary.gender === 'male' ? 'female' : 'male'),
              sp.member ? sp.member.isAlive : sp.info.isAlive,
              u.generation,
              sp.member?.birthDateSolar || sp.info.birthYear,
              sp.member?.deathDateLunar || sp.info.deathDateLunar
            );
          }
        }

        const dataUrl = offscreen.toDataURL('image/png');
        const a = document.createElement('a');
        a.href = dataUrl;
        a.download = fileName;
        a.click();
      },
      [layout, orientation]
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
        moved: false,
      };
    };

    const handleCanvasClick = (e: React.MouseEvent) => {
      if (panOriginRef.current?.moved) return;
      if (viewportRef.current.scale >= LOD_HTML_THRESHOLD) return;
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const vp = viewportRef.current;
      const wx = (e.clientX - rect.left - vp.x) / vp.scale;
      const wy = (e.clientY - rect.top - vp.y) / vp.scale;

      for (const u of layout.units) {
        if (
          wx >= u.primaryX &&
          wx <= u.primaryX + layout.cardWidth &&
          wy >= u.primaryY &&
          wy <= u.primaryY + layout.cardHeight
        ) {
          onSelectMember(u.primary.id);
          return;
        }
        for (const sp of u.spouses) {
          if (
            wx >= sp.x &&
            wx <= sp.x + layout.cardWidth &&
            wy >= sp.y &&
            wy <= sp.y + layout.cardHeight
          ) {
            const targetId = sp.member?.id || sp.info.personId;
            if (targetId) onSelectMember(targetId);
            return;
          }
        }
      }
    };

    useEffect(() => {
      const handleMove = (e: MouseEvent) => {
        if (!panOriginRef.current) return;
        const dx = e.clientX - panOriginRef.current.mx;
        const dy = e.clientY - panOriginRef.current.my;
        if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
          panOriginRef.current.moved = true;
        }
        scheduleViewportUpdate({
          scale: viewportRef.current.scale,
          x: panOriginRef.current.vx + dx,
          y: panOriginRef.current.vy + dy,
        });
      };
      const handleUp = () => {
        if (!panOriginRef.current) return;
        setIsPanning(false);
        const wasMoved = panOriginRef.current.moved;
        panOriginRef.current = null;
        if (wasMoved) syncHtmlCulling(false);
      };
      window.addEventListener('mousemove', handleMove);
      window.addEventListener('mouseup', handleUp);
      return () => {
        window.removeEventListener('mousemove', handleMove);
        window.removeEventListener('mouseup', handleUp);
      };
    }, [scheduleViewportUpdate, syncHtmlCulling]);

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

    const visibleUnits = useMemo(() => {
      if (!showHtmlCards) return [];
      return layout.units.filter(
        (u) =>
          u.x + u.width >= cullBounds.minX &&
          u.x <= cullBounds.maxX &&
          u.y + u.height >= cullBounds.minY &&
          u.y <= cullBounds.maxY
      );
    }, [layout.units, cullBounds, showHtmlCards]);

    const hasSearchActive = searchHighlightIds.size > 0;

    return (
      <div
        ref={containerRef}
        onMouseDown={handleMouseDown}
        onClick={handleCanvasClick}
        className={`relative flex-1 w-full h-full overflow-hidden parchment-grid select-none ${
          isPanning ? 'cursor-grabbing' : 'cursor-grab'
        }`}
      >
        {/* Hardware-accelerated Canvas 2D Layer for Bands, Edges, Dashed Lines & Macro LOD */}
        <canvas
          ref={canvasRef}
          className="absolute inset-0 w-full h-full pointer-events-none"
        />

        {/* Detailed Culled HTML Cards Layer (only mounted when zoomed in >= 42%) */}
        <div
          ref={htmlLayerRef}
          style={{
            transform: `translate3d(${viewportRef.current.x}px, ${viewportRef.current.y}px, 0) scale(${viewportRef.current.scale})`,
            transformOrigin: '0 0',
          }}
          className="absolute top-0 left-0 w-0 h-0 overflow-visible"
        >
          {showHtmlCards &&
            visibleUnits.map((unit) => {
              const pId = unit.primary.id;
              const pSel = selectedMemberId === pId;
              const pHit = searchHighlightIds.has(pId);
              const pPath = pathSet.has(pId);

              return (
                <React.Fragment key={unit.id}>
                  <HtmlPersonCard
                    id={pId}
                    cardX={unit.primaryX}
                    cardY={unit.primaryY}
                    cardWidth={layout.cardWidth}
                    cardHeight={layout.cardHeight}
                    fullName={unit.primary.fullName}
                    gender={unit.primary.gender}
                    isAlive={unit.primary.isAlive}
                    generation={unit.generation}
                    compactCards={filters.compactCards}
                    isPrimary={true}
                    spouseCount={unit.spouses.length}
                    person={unit.primary}
                    isSelected={pSel}
                    isSearchHit={pHit}
                    isOnPath={pPath}
                    dimmed={hasSearchActive && !pHit && !pSel && !pPath}
                    clickableId={pId}
                    onSelectMember={onSelectMember}
                  />

                  {unit.spouses.map((sp, idx) => {
                    const prevX =
                      idx === 0 ? unit.primaryX : unit.spouses[idx - 1].x;
                    const prevY =
                      idx === 0 ? unit.primaryY : unit.spouses[idx - 1].y;
                    const badgeX =
                      orientation === 'top-down'
                        ? (prevX + layout.cardWidth + sp.x) / 2 - 9
                        : unit.primaryX + layout.cardWidth / 2 - 9;
                    const badgeY =
                      orientation === 'top-down'
                        ? unit.primaryY + layout.cardHeight / 2 - 9
                        : (prevY + layout.cardHeight + sp.y) / 2 - 9;

                    const spId =
                      sp.member?.id || sp.info.personId || sp.info.id;
                    const spSel = selectedMemberId === spId;
                    const spHit = searchHighlightIds.has(spId);
                    const spPath = pathSet.has(spId);

                    return (
                      <React.Fragment key={`sp-wrap-${unit.id}-${sp.info.id}`}>
                        <HtmlPersonCard
                          id={spId}
                          cardX={sp.x}
                          cardY={sp.y}
                          cardWidth={layout.cardWidth}
                          cardHeight={layout.cardHeight}
                          fullName={sp.member?.fullName || sp.info.fullName}
                          gender={
                            sp.member?.gender ||
                            (unit.primary.gender === 'male' ? 'female' : 'male')
                          }
                          isAlive={
                            sp.member ? sp.member.isAlive : sp.info.isAlive
                          }
                          generation={unit.generation}
                          compactCards={filters.compactCards}
                          isPrimary={false}
                          spouseCount={unit.spouses.length}
                          marriageOrder={sp.info.marriageOrder}
                          person={sp.member}
                          spouseFallback={sp.info}
                          isSelected={spSel}
                          isSearchHit={spHit}
                          isOnPath={spPath}
                          dimmed={
                            hasSearchActive && !spHit && !spSel && !spPath
                          }
                          clickableId={sp.member?.id || sp.info.personId}
                          onSelectMember={onSelectMember}
                        />
                        <div
                          style={{ left: badgeX, top: badgeY }}
                          className="absolute w-[18px] h-[18px] rounded-full bg-[#FFFDF8] border border-[#9B3D4C]/60 flex items-center justify-center pointer-events-none"
                        >
                          <Heart className="w-2.5 h-2.5 text-[#9B3D4C] fill-[#9B3D4C]/25" />
                        </div>
                      </React.Fragment>
                    );
                  })}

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
              );
            })}
        </div>

        {/* Floating Generation Ruler */}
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
            onClick={() => zoomAtPoint(1.24)}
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
            onClick={() => zoomAtPoint(0.8)}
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
