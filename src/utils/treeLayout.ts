import type {
  FamilyMember,
  SpouseInfo,
  TreeFilterOptions,
  ViewMode,
} from '../types/family';

export interface PositionedCard {
  id: string;
  member?: FamilyMember;
  spouseInfo?: SpouseInfo;
  isPrimary: boolean;
  unitId: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PositionedUnit {
  id: string;
  primary: FamilyMember;
  spouses: Array<{
    info: SpouseInfo;
    member?: FamilyMember;
    x: number;
    y: number;
  }>;
  primaryX: number;
  primaryY: number;
  x: number; // bounding box left
  y: number; // bounding box top
  width: number;
  height: number;
  generation: number;
  hiddenChildrenCount: number;
  totalDescendantsCount: number;
  hasChildren: boolean;
  isCollapsed: boolean;
}

export interface TreeEdge {
  id: string;
  fromUnitId: string;
  toUnitId: string;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  midCoord: number; // Y for top-down, X for left-right
  isHighlighted: boolean;
}

export interface GenerationBand {
  generation: number;
  pos: number; // Y in top-down, X in left-right
  size: number;
}

export interface TreeLayoutResult {
  units: PositionedUnit[];
  edges: TreeEdge[];
  bands: GenerationBand[];
  width: number;
  height: number;
  orientation: 'top-down' | 'left-right';
  cardWidth: number;
  cardHeight: number;
  minGen: number;
  maxGen: number;
}

interface InternalTreeNode {
  member: FamilyMember;
  spouses: Array<{ info: SpouseInfo; member?: FamilyMember }>;
  children: InternalTreeNode[];
  hiddenChildrenCount: number;
  totalDescendantsCount: number;
  hasChildren: boolean;
  isCollapsed: boolean;
  // Relative breadth coordinate of cluster center
  relBreadth: number;
  // Cluster dimensions along breadth (perpendicular to generation axis) and depth
  breadthSize: number;
  depthSize: number;
  // Contours keyed by generation number: [minBreadth, maxBreadth]
  contours: Map<number, [number, number]>;
}

const SPOUSE_GAP = 22;
const SIBLING_GAP = 32;
const GEN_GAP = 64;
const PADDING_TOP = 64;
const PADDING_LEFT = 148;

export function stripVietnameseAccents(str: string): string {
  return (str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

function shouldIncludeMember(
  m: FamilyMember,
  filters: TreeFilterOptions
): boolean {
  if (filters.generationFilter !== 'all' && m.generation > filters.generationFilter) {
    return false;
  }
  if (filters.mainLineOnly) {
    if (
      m.lineageType === 'ngoai_toc' ||
      m.lineageType === 'nu_toc' ||
      m.lineageType === 're'
    ) {
      // Allow nu_toc only if not filtering to strict male line? Main bloodline ("dòng chính")
      // keeps tien_to + dinh_nam (and dau spouses if not compact).
      return false;
    }
  }
  return true;
}

/**
 * Computes a guaranteed collision-free hierarchical tree layout supporting
 * multi-spouse couple clusters, collapsible branches, and both Top-Down and
 * Left-Right orientations.
 */
export function computeTreeLayout(
  members: FamilyMember[],
  mode: Extract<ViewMode, 'top-down' | 'left-right'>,
  filters: TreeFilterOptions,
  collapsedIds: Set<string>,
  highlightedPathIds: Set<string>
): TreeLayoutResult {
  const isTopDown = mode === 'top-down';
  const cardWidth = filters.compactCards ? 148 : 176;
  const cardHeight = filters.compactCards ? 62 : 108;

  const memberMap = new Map(members.map((m) => [m.id, m]));

  // Determine root node based on branch filter or earliest ancestor
  let rootMember: FamilyMember | undefined;
  if (filters.branchFilter === 'Chi I') {
    rootMember =
      members.find((m) => m.id === 'P_H04_C_002') ||
      members.find((m) => m.generation === 2 && m.fullName.includes('Đình Cẩn'));
  } else if (filters.branchFilter === 'Chi II') {
    rootMember =
      members.find((m) => m.id === 'P_H04_C_003') ||
      members.find((m) => m.generation === 2 && m.fullName.includes('Văn Thủ'));
  } else if (filters.branchFilter === 'Gốc (Đời 1)') {
    rootMember =
      members.find((m) => m.id === 'P_D1_DU') ||
      members.find((m) => m.generation === 1 && m.lineageType === 'dinh_nam');
  }

  if (!rootMember) {
    // Pick the earliest bloodline root
    const roots = members
      .filter(
        (m) =>
          !m.parentId &&
          m.lineageType !== 'dau' &&
          m.lineageType !== 're'
      )
      .sort((a, b) => a.generation - b.generation || a.childOrder - b.childOrder);
    rootMember = roots[0] || members[0];
  }

  if (!rootMember) {
    return {
      units: [],
      edges: [],
      bands: [],
      width: 800,
      height: 500,
      orientation: mode,
      cardWidth,
      cardHeight,
      minGen: 1,
      maxGen: 1,
    };
  }

  // Build children adjacency map keyed by bloodline parentId
  const childrenMap = new Map<string, FamilyMember[]>();
  for (const m of members) {
    if (!m.parentId) continue;
    const list = childrenMap.get(m.parentId) || [];
    list.push(m);
    childrenMap.set(m.parentId, list);
  }

  // Sort children by mother's marriageOrder (if multiple wives) then childOrder
  for (const [pid, list] of childrenMap.entries()) {
    const parent = memberMap.get(pid);
    const unionOrder = new Map<string, number>();
    parent?.spouses.forEach((sp, idx) => {
      unionOrder.set(sp.id, sp.marriageOrder || idx + 1);
    });
    list.sort((a, b) => {
      const ua = a.unionId ? unionOrder.get(a.unionId) ?? 99 : 99;
      const ub = b.unionId ? unionOrder.get(b.unionId) ?? 99 : 99;
      if (ua !== ub) return ua - ub;
      if (a.childOrder !== b.childOrder) return a.childOrder - b.childOrder;
      return a.fullName.localeCompare(b.fullName, 'vi');
    });
  }

  const visited = new Set<string>();

  function countDescendants(pid: string): number {
    const kids = childrenMap.get(pid) || [];
    let count = 0;
    for (const k of kids) {
      if (shouldIncludeMember(k, filters)) {
        count += 1 + countDescendants(k.id);
      }
    }
    return count;
  }

  function buildNode(m: FamilyMember): InternalTreeNode {
    visited.add(m.id);

    const visibleSpouses = filters.compactCards
      ? []
      : m.spouses.map((sp) => ({
          info: sp,
          member: sp.personId ? memberMap.get(sp.personId) : undefined,
        }));

    const rawKids = (childrenMap.get(m.id) || []).filter(
      (k) => !visited.has(k.id) && shouldIncludeMember(k, filters)
    );

    const isCollapsed = collapsedIds.has(m.id);
    const visibleKids = isCollapsed ? [] : rawKids;
    const childNodes = visibleKids.map((k) => buildNode(k));

    const clusterCount = 1 + visibleSpouses.length;
    const breadthSize = isTopDown
      ? clusterCount * cardWidth + Math.max(0, clusterCount - 1) * SPOUSE_GAP
      : clusterCount * cardHeight + Math.max(0, clusterCount - 1) * SPOUSE_GAP;

    const depthSize = isTopDown ? cardHeight : cardWidth;

    return {
      member: m,
      spouses: visibleSpouses,
      children: childNodes,
      hiddenChildrenCount: isCollapsed ? rawKids.length : 0,
      totalDescendantsCount: countDescendants(m.id),
      hasChildren: rawKids.length > 0,
      isCollapsed,
      relBreadth: 0,
      breadthSize,
      depthSize,
      contours: new Map(),
    };
  }

  const rootNode = buildNode(rootMember);

  // Compute min and max generation present in visible tree
  let minGen = rootNode.member.generation;
  let maxGen = rootNode.member.generation;
  const walkGens = (n: InternalTreeNode) => {
    if (n.member.generation < minGen) minGen = n.member.generation;
    if (n.member.generation > maxGen) maxGen = n.member.generation;
    n.children.forEach(walkGens);
  };
  walkGens(rootNode);

  // Bottom-up contour layout: guarantees zero overlaps across all generations
  function layoutSubtree(node: InternalTreeNode): void {
    const gen = node.member.generation;
    const halfSelf = node.breadthSize / 2;

    if (node.children.length === 0) {
      node.relBreadth = 0;
      node.contours = new Map([[gen, [-halfSelf, halfSelf]]]);
      return;
    }

    for (const ch of node.children) {
      layoutSubtree(ch);
    }

    // Place first child at 0, then shift subsequent siblings using exact contour overlap
    const childOffsets: number[] = [0];
    const mergedContours = new Map<number, [number, number]>();
    for (const [g, [l, r]] of node.children[0].contours.entries()) {
      mergedContours.set(g, [l, r]);
    }

    for (let i = 1; i < node.children.length; i++) {
      const ch = node.children[i];
      let neededShift = -Infinity;

      for (const [g, [chLeft]] of ch.contours.entries()) {
        const merged = mergedContours.get(g);
        if (merged) {
          const [, prevRight] = merged;
          const shift = prevRight + SIBLING_GAP - chLeft;
          if (shift > neededShift) neededShift = shift;
        }
      }

      if (neededShift === -Infinity) {
        // Disjoint generations (rare edge case): place after previous child's root box
        const prevChild = node.children[i - 1];
        neededShift =
          childOffsets[i - 1] +
          prevChild.breadthSize / 2 +
          SIBLING_GAP +
          ch.breadthSize / 2;
      }

      childOffsets.push(neededShift);

      // Merge ch's shifted contour into mergedContours
      for (const [g, [chL, chR]] of ch.contours.entries()) {
        const sl = chL + neededShift;
        const sr = chR + neededShift;
        const existing = mergedContours.get(g);
        if (existing) {
          mergedContours.set(g, [Math.min(existing[0], sl), Math.max(existing[1], sr)]);
        } else {
          mergedContours.set(g, [sl, sr]);
        }
      }
    }

    // Center parent over span of its children's centers
    const firstCenter = childOffsets[0];
    const lastCenter = childOffsets[childOffsets.length - 1];
    const childrenMid = (firstCenter + lastCenter) / 2;

    // Shift all children so parent ends up at relBreadth = 0
    const finalContours = new Map<number, [number, number]>();
    finalContours.set(gen, [-halfSelf, halfSelf]);

    node.children.forEach((ch, idx) => {
      const shifted = childOffsets[idx] - childrenMid;
      ch.relBreadth = shifted;
      for (const [g, [cl, cr]] of ch.contours.entries()) {
        const nl = cl + shifted;
        const nr = cr + shifted;
        const cur = finalContours.get(g);
        if (cur) {
          finalContours.set(g, [Math.min(cur[0], nl), Math.max(cur[1], nr)]);
        } else {
          finalContours.set(g, [nl, nr]);
        }
      }
    });

    node.relBreadth = 0;
    node.contours = finalContours;
  }

  layoutSubtree(rootNode);

  // Find global minimum breadth coordinate so entire tree sits comfortably with padding
  let minBreadth = Infinity;
  let maxBreadth = -Infinity;
  for (const [l, r] of rootNode.contours.values()) {
    if (l < minBreadth) minBreadth = l;
    if (r > maxBreadth) maxBreadth = r;
  }

  const breadthOffset =
    (isTopDown ? PADDING_LEFT : PADDING_TOP) - minBreadth;

  const genStep = (isTopDown ? cardHeight : cardWidth) + GEN_GAP;
  const depthOrigin = isTopDown ? PADDING_TOP : PADDING_LEFT;

  const units: PositionedUnit[] = [];
  const unitMap = new Map<string, PositionedUnit>();
  const edges: TreeEdge[] = [];

  function assignCoordinates(
    node: InternalTreeNode,
    parentAbsBreadth: number
  ): void {
    const absCenterBreadth = parentAbsBreadth + node.relBreadth;
    const genIndex = node.member.generation - minGen;
    const depthStart = depthOrigin + genIndex * genStep;
    const breadthStart = absCenterBreadth - node.breadthSize / 2;

    const unitX = isTopDown ? breadthStart : depthStart;
    const unitY = isTopDown ? depthStart : breadthStart;
    const unitW = isTopDown ? node.breadthSize : node.depthSize;
    const unitH = isTopDown ? node.depthSize : node.breadthSize;

    const primaryX = unitX;
    const primaryY = unitY;

    const spousesPositioned = node.spouses.map((sp, idx) => {
      const offset = (idx + 1) * ((isTopDown ? cardWidth : cardHeight) + SPOUSE_GAP);
      return {
        info: sp.info,
        member: sp.member,
        x: isTopDown ? unitX + offset : unitX,
        y: isTopDown ? unitY : unitY + offset,
      };
    });

    const positioned: PositionedUnit = {
      id: node.member.id,
      primary: node.member,
      spouses: spousesPositioned,
      primaryX,
      primaryY,
      x: unitX,
      y: unitY,
      width: unitW,
      height: unitH,
      generation: node.member.generation,
      hiddenChildrenCount: node.hiddenChildrenCount,
      totalDescendantsCount: node.totalDescendantsCount,
      hasChildren: node.hasChildren,
      isCollapsed: node.isCollapsed,
    };

    units.push(positioned);
    unitMap.set(positioned.id, positioned);

    for (const ch of node.children) {
      assignCoordinates(ch, absCenterBreadth);
      const childUnit = unitMap.get(ch.member.id)!;

      // Determine anchor point on parent unit (prefer spouse-pair anchor if child has unionId!)
      let anchorBreadth = isTopDown
        ? positioned.primaryX + cardWidth / 2
        : positioned.primaryY + cardHeight / 2;

      if (ch.member.unionId) {
        const matchedSp = positioned.spouses.find(
          (s) => s.info.id === ch.member.unionId
        );
        if (matchedSp) {
          if (isTopDown) {
            anchorBreadth =
              (positioned.primaryX + cardWidth + matchedSp.x) / 2;
          } else {
            anchorBreadth =
              (positioned.primaryY + cardHeight + matchedSp.y) / 2;
          }
        }
      } else if (positioned.spouses.length === 1) {
        const sp = positioned.spouses[0];
        if (isTopDown) {
          anchorBreadth = (positioned.primaryX + cardWidth + sp.x) / 2;
        } else {
          anchorBreadth = (positioned.primaryY + cardHeight + sp.y) / 2;
        }
      }

      const fromX = isTopDown
        ? anchorBreadth
        : positioned.x + positioned.width;
      const fromY = isTopDown
        ? positioned.y + positioned.height
        : anchorBreadth;

      const toX = isTopDown
        ? childUnit.primaryX + cardWidth / 2
        : childUnit.x;
      const toY = isTopDown
        ? childUnit.y
        : childUnit.primaryY + cardHeight / 2;

      const midCoord = isTopDown
        ? fromY + (toY - fromY) * 0.48
        : fromX + (toX - fromX) * 0.48;

      const isHighlighted =
        highlightedPathIds.has(positioned.id) &&
        highlightedPathIds.has(childUnit.id);

      edges.push({
        id: `${positioned.id}->${childUnit.id}`,
        fromUnitId: positioned.id,
        toUnitId: childUnit.id,
        fromX,
        fromY,
        toX,
        toY,
        midCoord,
        isHighlighted,
      });
    }
  }

  assignCoordinates(rootNode, breadthOffset);

  const bands: GenerationBand[] = [];
  for (let g = minGen; g <= maxGen; g++) {
    bands.push({
      generation: g,
      pos: depthOrigin + (g - minGen) * genStep - 16,
      size: genStep,
    });
  }

  const totalBreadth = maxBreadth - minBreadth + (isTopDown ? PADDING_LEFT : PADDING_TOP) + 80;
  const totalDepth = depthOrigin + (maxGen - minGen + 1) * genStep + 60;

  return {
    units,
    edges,
    bands,
    width: Math.max(900, isTopDown ? totalBreadth : totalDepth),
    height: Math.max(600, isTopDown ? totalDepth : totalBreadth),
    orientation: mode,
    cardWidth,
    cardHeight,
    minGen,
    maxGen,
  };
}
