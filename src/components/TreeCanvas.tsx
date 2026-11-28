import React, {
  forwardRef,
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
} from 'react';
import {
  Compass,
  Expand,
  Maximize2,
  Minus,
  Plus,
  Shrink,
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

interface PreparedCard {
  id: string;
  clickableId?: string;
  x: number;
  y: number;
  w: number;
  h: number;
  gender: 'male' | 'female';
  isAlive: boolean;
  avatar?: string;
  nameLines: string[];
  subLine1: string;
  subLine2: string;
  subLine3: string;
  badgeText?: string; // e.g. "Cả" or "V2"
  initials: string;
}

interface PreparedUnitRender {
  unit: PositionedUnit;
  cards: PreparedCard[];
  heartPositions: Array<{ x: number; y: number }>;
  toggleRect?: {
    x: number;
    y: number;
    w: number;
    h: number;
    isCollapsed: boolean;
    label: string;
  };
}

interface HitRegion {
  type: 'card' | 'toggle';
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

const MIN_SCALE = 0.04;
const MAX_SCALE = 2.0;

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

function wrapTextFast(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/);
  if (words.length === 0) return [''];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const next = `${current} ${words[i]}`;
    if (ctx.measureText(next).width <= maxWidth) {
      current = next;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length >= maxLines - 1) {
        // Append remaining words and truncate if needed
        const rest = words.slice(i).join(' ');
        current = rest;
        break;
      }
    }
  }
  lines.push(current);

  // Truncate final line with ellipsis if wider than maxWidth
  const lastIdx = lines.length - 1;
  let last = lines[lastIdx];
  while (last.length > 3 && ctx.measureText(last).width > maxWidth) {
    last = `${last.slice(0, -2)}…`;
  }
  lines[lastIdx] = last;
  return lines.slice(0, maxLines);
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0][0]?.toUpperCase() || '?';
  return `${parts[parts.length - 1][0] || ''}`.toUpperCase();
}

/**
 * Memoized static mini-map nodes so pan/zoom never re-renders SVG elements.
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
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const minimapViewportRef = useRef<SVGRectElement>(null);
    const zoomLabelRef = useRef<HTMLSpanElement>(null);
    const rulerLayerRef = useRef<HTMLDivElement>(null);

    const viewportRef = useRef<ViewportTransform>({
      x: 40,
      y: 24,
      scale: 0.6,
    });
    const rafIdRef = useRef<number | null>(null);
    const panOriginRef = useRef<{
      mx: number;
      my: number;
      vx: number;
      vy: number;
      moved: boolean;
    } | null>(null);

    // Hit regions updated only for currently visible cards/toggles
    const hitRegionsRef = useRef<HitRegion[]>([]);
    const hoveredIdRef = useRef<string | null>(null);
    const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());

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

    // Pre-compute wrapped text lines and card metadata ONCE per layout change (zero measureText during pan/zoom!)
    const preparedUnits: PreparedUnitRender[] = useMemo(() => {
      const measureCanvas = document.createElement('canvas');
      const ctx = measureCanvas.getContext('2d');
      if (ctx) {
        ctx.font = '700 12px "Be Vietnam Pro", system-ui, sans-serif';
      }

      const buildCard = (
        id: string,
        x: number,
        y: number,
        person: FamilyMember | undefined,
        spouseFallback: SpouseInfo | undefined,
        isPrimary: boolean,
        spouseCount: number,
        gen: number,
        fallbackGender: 'male' | 'female'
      ): PreparedCard => {
        const fullName = person?.fullName || spouseFallback?.fullName || '';
        const gender = person?.gender || fallbackGender;
        const isAlive = person ? person.isAlive : spouseFallback?.isAlive ?? true;
        const clickableId = person?.id || spouseFallback?.personId;

        const textMaxW = filters.compactCards
          ? layout.cardWidth - 16
          : layout.cardWidth - 62;
        const nameLines = ctx
          ? wrapTextFast(ctx, fullName, textMaxW, 2)
          : [fullName];

        let subLine1 = '';
        let subLine2 = '';
        let subLine3 = '';

        if (!filters.compactCards) {
          const genShort = getGenerationLabel(gen).replace(' (Thủy Tổ)', '');
          const ho =
            person?.hoSo && person.hoSo.length > 0
              ? ` • Hộ ${person.hoSo[person.hoSo.length - 1]}`
              : '';
          subLine1 = `${genShort}${ho}`;

          const birthYr = person
            ? extractYear(person.birthDateSolar) ?? extractYear(person.birthDateLunar)
            : extractYear(spouseFallback?.birthYear);
          const deathYr = person
            ? extractYear(person.deathDateSolar) ?? extractYear(person.deathDateLunar)
            : extractYear(spouseFallback?.deathYear);
          const gioLunar = person?.deathDateLunar || spouseFallback?.deathDateLunar;

          if (birthYr || deathYr || gioLunar) {
            subLine2 = `${birthYr ? birthYr : '?'} – ${
              isAlive
                ? 'nay'
                : deathYr
                  ? deathYr
                  : gioLunar
                    ? `Giỗ ${gioLunar}`
                    : 'Đã mất'
            }`;
          }

          const ageLabel = person ? computeMemberAgeLabel(person) : null;
          if (!isAlive && (ageLabel || gioLunar)) {
            subLine3 = ageLabel || `ÂL: ${gioLunar}`;
          } else if (isAlive && ageLabel) {
            subLine3 = ageLabel;
          }
        }

        const badgeText =
          !isPrimary && spouseCount > 1 && spouseFallback?.marriageOrder
            ? spouseFallback.marriageOrder === 1
              ? 'Cả'
              : `V${spouseFallback.marriageOrder}`
            : undefined;

        return {
          id,
          clickableId,
          x,
          y,
          w: layout.cardWidth,
          h: layout.cardHeight,
          gender,
          isAlive,
          avatar: person?.avatar,
          nameLines,
          subLine1,
          subLine2,
          subLine3,
          badgeText,
          initials: getInitials(fullName),
        };
      };

      return layout.units.map((u) => {
        const cards: PreparedCard[] = [
          buildCard(
            u.primary.id,
            u.primaryX,
            u.primaryY,
            u.primary,
            undefined,
            true,
            u.spouses.length,
            u.generation,
            u.primary.gender
          ),
        ];
        const heartPositions: Array<{ x: number; y: number }> = [];

        u.spouses.forEach((sp, idx) => {
          const spId = sp.member?.id || sp.info.personId || sp.info.id;
          cards.push(
            buildCard(
              spId,
              sp.x,
              sp.y,
              sp.member,
              sp.info,
              false,
              u.spouses.length,
              u.generation,
              u.primary.gender === 'male' ? 'female' : 'male'
            )
          );

          const prevX = idx === 0 ? u.primaryX : u.spouses[idx - 1].x;
          const prevY = idx === 0 ? u.primaryY : u.spouses[idx - 1].y;
          heartPositions.push({
            x:
              orientation === 'top-down'
                ? (prevX + layout.cardWidth + sp.x) / 2
                : u.primaryX + layout.cardWidth / 2,
            y:
              orientation === 'top-down'
                ? u.primaryY + layout.cardHeight / 2
                : (prevY + layout.cardHeight + sp.y) / 2,
          });
        });

        let toggleRect: PreparedUnitRender['toggleRect'];
        if (u.hasChildren) {
          const label = u.isCollapsed ? `+${u.totalDescendantsCount}` : '−';
          const tw = u.isCollapsed ? Math.max(28, 16 + label.length * 6) : 22;
          const th = 22;
          const tx =
            orientation === 'top-down'
              ? u.primaryX + layout.cardWidth / 2 - tw / 2
              : u.x + u.width - 10;
          const ty =
            orientation === 'top-down'
              ? u.y + u.height - 11
              : u.primaryY + layout.cardHeight / 2 - 11;
          toggleRect = {
            x: tx,
            y: ty,
            w: tw,
            h: th,
            isCollapsed: u.isCollapsed,
            label,
          };
        }

        return { unit: u, cards, heartPositions, toggleRect };
      });
    }, [layout, filters.compactCards, orientation]);

    const miniW = 190;
    const miniH = 124;
    const miniScale = useMemo(
      () => Math.min(miniW / layout.width, miniH / layout.height),
      [layout.width, layout.height]
    );

    const drawToContext = useCallback(
      (
        ctx: CanvasRenderingContext2D,
        cw: number,
        ch: number,
        vp: ViewportTransform,
        recordHitRegions: boolean
      ) => {
        ctx.clearRect(0, 0, cw, ch);

        ctx.save();
        ctx.translate(vp.x, vp.y);
        ctx.scale(vp.scale, vp.scale);

        const minX = -vp.x / vp.scale - 140;
        const minY = -vp.y / vp.scale - 140;
        const maxX = (cw - vp.x) / vp.scale + 140;
        const maxY = (ch - vp.y) / vp.scale + 140;

        // 1. Alternating generation bands
        ctx.fillStyle = 'rgba(239, 228, 204, 0.42)';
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

        // 2. Batched Orthogonal Edges (2 draw calls total instead of 389!)
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        let hasHighlighted = false;
        for (const edge of layout.edges) {
          const eMinX = Math.min(edge.fromX, edge.toX);
          const eMaxX = Math.max(edge.fromX, edge.toX);
          const eMinY = Math.min(edge.fromY, edge.toY);
          const eMaxY = Math.max(edge.fromY, edge.toY);
          if (eMaxX < minX || eMinX > maxX || eMaxY < minY || eMinY > maxY) {
            continue;
          }
          if (edge.isHighlighted) {
            hasHighlighted = true;
            continue;
          }
          ctx.moveTo(edge.fromX, edge.fromY);
          if (orientation === 'top-down') {
            ctx.lineTo(edge.fromX, edge.midCoord);
            ctx.lineTo(edge.toX, edge.midCoord);
          } else {
            ctx.lineTo(edge.midCoord, edge.fromY);
            ctx.lineTo(edge.midCoord, edge.toY);
          }
          ctx.lineTo(edge.toX, edge.toY);
        }
        ctx.strokeStyle = 'rgba(139, 69, 19, 0.5)';
        ctx.lineWidth = Math.max(1.75, 1.2 / vp.scale);
        ctx.stroke();

        if (hasHighlighted) {
          ctx.beginPath();
          for (const edge of layout.edges) {
            if (!edge.isHighlighted) continue;
            ctx.moveTo(edge.fromX, edge.fromY);
            if (orientation === 'top-down') {
              ctx.lineTo(edge.fromX, edge.midCoord);
              ctx.lineTo(edge.toX, edge.midCoord);
            } else {
              ctx.lineTo(edge.midCoord, edge.fromY);
              ctx.lineTo(edge.midCoord, edge.toY);
            }
            ctx.lineTo(edge.toX, edge.toY);
          }
          ctx.strokeStyle = '#D97706';
          ctx.lineWidth = Math.max(3.5, 2.5 / vp.scale);
          ctx.stroke();
        }

        // 3. Batched Dashed Marriage Lines (1 draw call total!)
        ctx.save();
        ctx.beginPath();
        for (const pu of preparedUnits) {
          const u = pu.unit;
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
            if (orientation === 'top-down') {
              const cy = u.primaryY + layout.cardHeight / 2;
              ctx.moveTo(prevX + layout.cardWidth, cy);
              ctx.lineTo(sp.x, cy);
            } else {
              const cx = u.primaryX + layout.cardWidth / 2;
              ctx.moveTo(cx, prevY + layout.cardHeight);
              ctx.lineTo(cx, sp.y);
            }
          }
        }
        ctx.strokeStyle = '#9B3D4C';
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 3]);
        ctx.stroke();
        ctx.restore();

        const hits: HitRegion[] = [];
        const hasSearch = searchHighlightIds.size > 0;
        const ultraMacro = vp.scale < 0.14;
        const showFullDetails = vp.scale >= 0.44;

        // 4. Cards (Adaptive LOD directly in Canvas 2D — zero DOM stutter!)
        for (const pu of preparedUnits) {
          const u = pu.unit;
          if (
            u.x + u.width < minX ||
            u.x > maxX ||
            u.y + u.height < minY ||
            u.y > maxY
          ) {
            continue;
          }

          for (const card of pu.cards) {
            const isSel = selectedMemberId === card.id;
            const isHit = searchHighlightIds.has(card.id);
            const isPath = pathSet.has(card.id);
            const isHovered = hoveredIdRef.current === card.id;
            const dimmed = hasSearch && !isHit && !isSel && !isPath;

            if (recordHitRegions && card.clickableId) {
              hits.push({
                type: 'card',
                id: card.clickableId,
                x: card.x,
                y: card.y,
                w: card.w,
                h: card.h,
              });
            }

            ctx.globalAlpha = dimmed ? 0.24 : 1;

            const fillColor = !card.isAlive
              ? '#F4EFE4'
              : card.gender === 'male'
                ? '#FFFDF9'
                : '#FFF9F6';

            const strokeColor = isPath
              ? '#D97706'
              : isSel
                ? '#8B1E1E'
                : isHit
                  ? '#B8860B'
                  : isHovered
                    ? '#8B1E1E'
                    : !card.isAlive
                      ? card.gender === 'male'
                        ? '#4A5568'
                        : '#7C5348'
                      : card.gender === 'male'
                        ? '#2B4C65'
                        : '#9B3D4C';

            if (ultraMacro) {
              ctx.fillStyle = fillColor;
              ctx.fillRect(card.x, card.y, card.w, card.h);
              ctx.strokeStyle = strokeColor;
              ctx.lineWidth = Math.max(2.5, (isSel || isPath || isHit ? 2.5 : 1.2) / vp.scale);
              ctx.strokeRect(card.x, card.y, card.w, card.h);
              ctx.globalAlpha = 1;
              continue;
            }

            // Rounded card body
            ctx.fillStyle = fillColor;
            ctx.strokeStyle = strokeColor;
            ctx.lineWidth = isSel || isPath || isHit ? 3.5 : 1.8;
            drawRoundedRect(ctx, card.x, card.y, card.w, card.h, 10);
            ctx.fill();
            ctx.stroke();

            // Top accent stripe
            const accentColor = !card.isAlive
              ? '#5C5346'
              : card.gender === 'male'
                ? '#2B4C65'
                : '#9B3D4C';
            ctx.fillStyle = accentColor;
            ctx.fillRect(card.x + 2, card.y + 1, card.w - 4, 5);

            if (!showFullDetails) {
              // Medium LOD (0.22 - 0.44): crisp single/double name lines centered
              ctx.fillStyle = '#2C1E16';
              ctx.font = '700 13px "Be Vietnam Pro", system-ui, sans-serif';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              const lineCount = card.nameLines.length;
              const startY =
                card.y + card.h / 2 - ((lineCount - 1) * 16) / 2 + 2;
              card.nameLines.forEach((ln, idx) => {
                ctx.fillText(ln, card.x + card.w / 2, startY + idx * 16);
              });
              ctx.globalAlpha = 1;
              continue;
            }

            // Full Detail LOD (>= 0.44)
            // Deceased "Cố" ribbon
            if (!card.isAlive) {
              ctx.fillStyle = '#3E352B';
              ctx.fillRect(card.x + card.w - 24, card.y + 6, 22, 14);
              ctx.fillStyle = '#FDE68A';
              ctx.font = '600 9px "Be Vietnam Pro", system-ui, sans-serif';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText('Cố', card.x + card.w - 13, card.y + 13);
            }

            let textLeftX = card.x + card.w / 2;
            let textAlignMode: CanvasTextAlign = 'center';

            if (!filters.compactCards) {
              const avCx = card.x + 25;
              const avCy = card.y + card.h / 2 + 2;
              const avR = 17;

              // Avatar circle or Initials
              ctx.save();
              ctx.beginPath();
              ctx.arc(avCx, avCy, avR, 0, Math.PI * 2);
              ctx.fillStyle =
                card.gender === 'male' ? '#EBF1F5' : '#FAECEF';
              ctx.fill();
              ctx.lineWidth = 1;
              ctx.strokeStyle =
                card.gender === 'male'
                  ? 'rgba(43,76,101,0.35)'
                  : 'rgba(155,61,76,0.35)';
              ctx.stroke();

              if (card.avatar) {
                let img = imageCacheRef.current.get(card.avatar);
                if (!img) {
                  img = new Image();
                  img.onload = () => {
                    if (rafIdRef.current === null) {
                      rafIdRef.current = requestAnimationFrame(() => {
                        rafIdRef.current = null;
                        const canvas = canvasRef.current;
                        const container = containerRef.current;
                        if (!canvas || !container) return;
                        const c2 = canvas.getContext('2d');
                        if (!c2) return;
                        const dpr = Math.min(2, window.devicePixelRatio || 1);
                        c2.setTransform(dpr, 0, 0, dpr, 0, 0);
                        drawToContext(
                          c2,
                          container.clientWidth || 1000,
                          container.clientHeight || 640,
                          viewportRef.current,
                          true
                        );
                      });
                    }
                  };
                  img.src = card.avatar;
                  imageCacheRef.current.set(card.avatar, img);
                }
                if (img.complete && img.naturalWidth > 0) {
                  ctx.clip();
                  ctx.drawImage(
                    img,
                    avCx - avR,
                    avCy - avR,
                    avR * 2,
                    avR * 2
                  );
                }
              } else {
                ctx.fillStyle =
                  card.gender === 'male' ? '#2B4C65' : '#9B3D4C';
                ctx.font = '700 13px "Be Vietnam Pro", system-ui, sans-serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(card.initials, avCx, avCy + 1);
              }
              ctx.restore();

              textLeftX = card.x + 49;
              textAlignMode = 'left';
            }

            // Name lines
            ctx.fillStyle = '#2C1E16';
            ctx.font = '700 12px "Be Vietnam Pro", system-ui, sans-serif';
            ctx.textAlign = textAlignMode;
            ctx.textBaseline = 'top';
            const nameStartY = filters.compactCards
              ? card.y + (card.nameLines.length === 1 ? 24 : 16)
              : card.y + 14;
            card.nameLines.forEach((ln, idx) => {
              const prefix =
                idx === 0 && card.badgeText ? `[${card.badgeText}] ` : '';
              ctx.fillText(`${prefix}${ln}`, textLeftX, nameStartY + idx * 15);
            });

            if (!filters.compactCards) {
              const metaStartY = nameStartY + card.nameLines.length * 15 + 4;
              if (card.subLine1) {
                ctx.fillStyle = '#8B1E1E';
                ctx.font = '600 10px "Be Vietnam Pro", system-ui, sans-serif';
                ctx.fillText(card.subLine1, textLeftX, metaStartY);
              }
              if (card.subLine2) {
                ctx.fillStyle = '#6B5B4D';
                ctx.font = '500 10px "Be Vietnam Pro", system-ui, sans-serif';
                ctx.fillText(card.subLine2, textLeftX, metaStartY + 13);
              }
              if (card.subLine3) {
                ctx.fillStyle = card.isAlive ? '#3B6E52' : '#5C5346';
                ctx.font = '600 9.5px "Be Vietnam Pro", system-ui, sans-serif';
                ctx.fillText(card.subLine3, textLeftX, metaStartY + 26);
              }
            }

            ctx.globalAlpha = 1;
          }

          // Marriage Heart Badges
          if (showFullDetails) {
            for (const hp of pu.heartPositions) {
              ctx.beginPath();
              ctx.arc(hp.x, hp.y, 8, 0, Math.PI * 2);
              ctx.fillStyle = '#FFFDF8';
              ctx.fill();
              ctx.lineWidth = 1.2;
              ctx.strokeStyle = 'rgba(155,61,76,0.65)';
              ctx.stroke();

              ctx.fillStyle = '#9B3D4C';
              ctx.font = '700 10px sans-serif';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText('♥', hp.x, hp.y + 0.5);
            }
          }

          // Interactive Collapse / Expand Toggle Button
          if (pu.toggleRect && !ultraMacro) {
            const tr = pu.toggleRect;
            if (recordHitRegions) {
              hits.push({
                type: 'toggle',
                id: u.id,
                x: tr.x,
                y: tr.y,
                w: tr.w,
                h: tr.h,
              });
            }
            ctx.fillStyle = tr.isCollapsed ? '#8B1E1E' : '#FFFDF8';
            ctx.strokeStyle = tr.isCollapsed ? '#681212' : '#CBBBA0';
            ctx.lineWidth = 1.5;
            drawRoundedRect(ctx, tr.x, tr.y, tr.w, tr.h, 11);
            ctx.fill();
            ctx.stroke();

            ctx.fillStyle = tr.isCollapsed ? '#FDE68A' : '#5C4938';
            ctx.font = '700 10.5px "Be Vietnam Pro", system-ui, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(tr.label, tr.x + tr.w / 2, tr.y + tr.h / 2 + 0.5);
          }
        }

        ctx.restore();

        if (recordHitRegions) {
          hitRegionsRef.current = hits;
        }
      },
      [
        filters.compactCards,
        layout.bands,
        layout.cardHeight,
        layout.cardWidth,
        layout.edges,
        orientation,
        pathSet,
        preparedUnits,
        searchHighlightIds,
        selectedMemberId,
      ]
    );

    const renderFrame = useCallback(() => {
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
      drawToContext(ctx, cw, ch, vp, true);

      if (zoomLabelRef.current) {
        zoomLabelRef.current.textContent = `${Math.round(vp.scale * 100)}%`;
      }
      if (minimapViewportRef.current) {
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
        let lastRightEdge = -Infinity;
        for (let i = 0; i < layout.bands.length && i < pills.length; i++) {
          const band = layout.bands[i];
          const pill = pills[i] as HTMLElement;
          if (orientation === 'top-down') {
            const screenY = (band.pos + 24) * vp.scale + vp.y;
            pill.style.opacity = '1';
            pill.style.transform = `translate3d(0, ${screenY}px, 0)`;
          } else {
            const screenX = (band.pos + 16) * vp.scale + vp.x;
            const pillW = pill.offsetWidth || 72;
            if (screenX < lastRightEdge + 6) {
              pill.style.opacity = '0';
            } else {
              pill.style.opacity = '1';
              lastRightEdge = screenX + pillW;
            }
            pill.style.transform = `translate3d(${screenX}px, 0, 0)`;
          }
        }
      }
    }, [drawToContext, layout.bands, miniScale, orientation]);

    const scheduleFrame = useCallback(
      (nextVp?: ViewportTransform) => {
        if (nextVp) viewportRef.current = nextVp;
        if (rafIdRef.current === null) {
          rafIdRef.current = requestAnimationFrame(() => {
            rafIdRef.current = null;
            renderFrame();
          });
        }
      },
      [renderFrame]
    );

    useEffect(() => {
      return () => {
        if (rafIdRef.current !== null) {
          cancelAnimationFrame(rafIdRef.current);
          rafIdRef.current = null;
        }
      };
    }, []);

    useEffect(() => {
      const el = containerRef.current;
      if (!el || typeof ResizeObserver === 'undefined') return;
      const ro = new ResizeObserver(() => scheduleFrame());
      ro.observe(el);
      return () => ro.disconnect();
    }, [scheduleFrame]);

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
      scheduleFrame({ x: tx, y: ty, scale: nextScale });
    }, [layout.width, layout.height, layout.units.length, orientation, scheduleFrame]);

    useEffect(() => {
      fitView();
    }, [orientation, filters.branchFilter]); // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
      scheduleFrame();
    }, [preparedUnits, selectedMemberId, searchHighlightIds, relationshipPathIds, scheduleFrame]);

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
        scheduleFrame({
          x: cw / 2 - targetX * targetScale,
          y: ch / 2 - targetY * targetScale,
          scale: targetScale,
        });
      },
      [layout, scheduleFrame]
    );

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
        drawToContext(
          ctx,
          outW,
          outH,
          { x: 0, y: 0, scale: exportScale },
          false
        );

        const dataUrl = offscreen.toDataURL('image/png');
        const a = document.createElement('a');
        a.href = dataUrl;
        a.download = fileName;
        a.click();
      },
      [drawToContext, layout.width, layout.height]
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
        scheduleFrame({
          scale: nextScale,
          x: px - (px - prev.x) * ratio,
          y: py - (py - prev.y) * ratio,
        });
      },
      [scheduleFrame]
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

    const hitTestAtClient = useCallback(
      (clientX: number, clientY: number): HitRegion | null => {
        const el = containerRef.current;
        if (!el) return null;
        const rect = el.getBoundingClientRect();
        const vp = viewportRef.current;
        const wx = (clientX - rect.left - vp.x) / vp.scale;
        const wy = (clientY - rect.top - vp.y) / vp.scale;

        // Check toggle buttons first, then cards (reverse draw order)
        const hits = hitRegionsRef.current;
        for (let i = hits.length - 1; i >= 0; i--) {
          const h = hits[i];
          if (h.type === 'toggle' && wx >= h.x && wx <= h.x + h.w && wy >= h.y && wy <= h.y + h.h) {
            return h;
          }
        }
        for (let i = hits.length - 1; i >= 0; i--) {
          const h = hits[i];
          if (h.type === 'card' && wx >= h.x && wx <= h.x + h.w && wy >= h.y && wy <= h.y + h.h) {
            return h;
          }
        }
        return null;
      },
      []
    );

    const handleMouseDown = (e: React.MouseEvent) => {
      if (e.button !== 0) return;
      panOriginRef.current = {
        mx: e.clientX,
        my: e.clientY,
        vx: viewportRef.current.x,
        vy: viewportRef.current.y,
        moved: false,
      };
      if (containerRef.current) {
        containerRef.current.style.cursor = 'grabbing';
      }
    };

    const handleCanvasClick = (e: React.MouseEvent) => {
      if (panOriginRef.current?.moved) return;
      const hit = hitTestAtClient(e.clientX, e.clientY);
      if (!hit) return;
      if (hit.type === 'toggle') {
        onToggleCollapse(hit.id);
      } else {
        onSelectMember(hit.id);
      }
    };

    useEffect(() => {
      const handleMove = (e: MouseEvent) => {
        if (panOriginRef.current) {
          const dx = e.clientX - panOriginRef.current.mx;
          const dy = e.clientY - panOriginRef.current.my;
          if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
            panOriginRef.current.moved = true;
          }
          scheduleFrame({
            scale: viewportRef.current.scale,
            x: panOriginRef.current.vx + dx,
            y: panOriginRef.current.vy + dy,
          });
          return;
        }

        // Hover cursor & subtle highlight without React re-render
        const el = containerRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        if (
          e.clientX < rect.left ||
          e.clientX > rect.right ||
          e.clientY < rect.top ||
          e.clientY > rect.bottom
        ) {
          return;
        }
        const hit = hitTestAtClient(e.clientX, e.clientY);
        el.style.cursor = hit ? 'pointer' : 'grab';
        const nextHover = hit?.type === 'card' ? hit.id : null;
        if (nextHover !== hoveredIdRef.current) {
          hoveredIdRef.current = nextHover;
          scheduleFrame();
        }
      };

      const handleUp = () => {
        if (!panOriginRef.current) return;
        panOriginRef.current = null;
        if (containerRef.current) {
          containerRef.current.style.cursor = 'grab';
        }
      };

      window.addEventListener('mousemove', handleMove);
      window.addEventListener('mouseup', handleUp);
      return () => {
        window.removeEventListener('mousemove', handleMove);
        window.removeEventListener('mouseup', handleUp);
      };
    }, [hitTestAtClient, scheduleFrame]);

    const handleMinimapClick = (e: React.MouseEvent<SVGSVGElement>) => {
      const svgRect = e.currentTarget.getBoundingClientRect();
      const mx = e.clientX - svgRect.left;
      const my = e.clientY - svgRect.top;
      const worldX = mx / miniScale;
      const worldY = my / miniScale;
      const el = containerRef.current;
      if (!el) return;
      const s = viewportRef.current.scale;
      scheduleFrame({
        scale: s,
        x: el.clientWidth / 2 - worldX * s,
        y: el.clientHeight / 2 - worldY * s,
      });
    };

    return (
      <div
        ref={containerRef}
        onMouseDown={handleMouseDown}
        onClick={handleCanvasClick}
        style={{ cursor: 'grab' }}
        className="relative flex-1 w-full h-full overflow-hidden bg-[#faf5e9] select-none"
      >
        {/* 100% Pure Hardware-Accelerated Canvas 2D Surface */}
        <canvas
          ref={canvasRef}
          className="absolute inset-0 w-full h-full block"
        />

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
              {orientation === 'left-right'
                ? band.generation === -1
                  ? 'Cao Tổ'
                  : band.generation === 0
                    ? 'Tằng Tổ'
                    : `Đời ${band.generation}`
                : getGenerationLabel(band.generation)}
            </div>
          ))}
        </div>

        {/* Bottom-Left Zoom, Fit View & Tree Density Controls */}
        <div
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="no-print absolute bottom-4 left-4 z-20 flex flex-wrap items-center gap-1.5 bg-[#FFFDF8]/95 border border-[#D9C7A7] rounded-xl p-1.5 shadow-lg"
        >
          <button
            type="button"
            onClick={() => zoomAtPoint(1.25)}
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
            title="Thu gọn từ Đời 3 trở xuống"
          >
            <Shrink className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Gọn Đời 3+</span>
          </button>
        </div>

        {/* Bottom-Right Interactive Mini-Map */}
        <div
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="no-print hidden md:block absolute bottom-4 right-4 z-20 bg-[#FFFDF8]/95 border border-[#D9C7A7] rounded-xl p-2 shadow-lg"
        >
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
