import type { FamilyMember } from '../types/family';
import { extractYear } from './lunar';

export interface RelationshipResult {
  found: boolean;
  aCallsB: string;
  bCallsA: string;
  explanation: string;
  lcaId: string | null;
  pathIds: string[];
}

function isOlderSibling(a: FamilyMember, b: FamilyMember): boolean {
  if (a.childOrder !== b.childOrder) {
    return a.childOrder < b.childOrder;
  }
  const ya = extractYear(a.birthDateSolar) ?? extractYear(a.birthDateLunar);
  const yb = extractYear(b.birthDateSolar) ?? extractYear(b.birthDateLunar);
  if (ya && yb && ya !== yb) {
    return ya < yb;
  }
  return a.generation < b.generation;
}

function getAncestorChain(
  startId: string,
  memberMap: Map<string, FamilyMember>
): string[] {
  const chain: string[] = [];
  const seen = new Set<string>();
  let curr: string | null | undefined = startId;
  while (curr && !seen.has(curr)) {
    seen.add(curr);
    chain.push(curr);
    const m = memberMap.get(curr);
    if (!m) break;
    curr = m.parentId || m.fatherId || m.motherId || null;
  }
  return chain;
}

function directDescendantTitles(
  elder: FamilyMember,
  depth: number,
  isPaternalSide: boolean
): { elderToYounger: string; youngerToElder: string } {
  if (depth === 1) {
    return {
      elderToYounger: 'Con',
      youngerToElder: elder.gender === 'male' ? 'Cha (Bố)' : 'Mẹ',
    };
  }
  if (depth === 2) {
    const side = isPaternalSide ? 'nội' : 'ngoại';
    return {
      elderToYounger: 'Cháu',
      youngerToElder: elder.gender === 'male' ? `Ông ${side}` : `Bà ${side}`,
    };
  }
  if (depth === 3) {
    return {
      elderToYounger: 'Chắt',
      youngerToElder: elder.gender === 'male' ? 'Cụ ông' : 'Cụ bà',
    };
  }
  if (depth === 4) {
    return {
      elderToYounger: 'Chút (Chít)',
      youngerToElder: elder.gender === 'male' ? 'Kỵ ông' : 'Kỵ bà',
    };
  }
  return {
    elderToYounger: `Hậu duệ (cách ${depth} đời)`,
    youngerToElder: `Tổ tiên (cách ${depth} đời)`,
  };
}

function collateralElderTitle(
  target: FamilyMember,
  targetBranchChild: FamilyMember,
  otherBranchChild: FamilyMember,
  depthFromLcaToOther: number
): string {
  const targetIsSeniorBranch = isOlderSibling(targetBranchChild, otherBranchChild);
  const throughMother = otherBranchChild.gender === 'female';

  let baseTitle = '';
  if (targetIsSeniorBranch) {
    baseTitle = 'Bác';
  } else if (throughMother) {
    baseTitle = target.gender === 'male' ? 'Cậu' : 'Dì';
  } else {
    baseTitle = target.gender === 'male' ? 'Chú' : 'Cô';
  }

  if (depthFromLcaToOther === 2) {
    return baseTitle;
  }
  if (depthFromLcaToOther === 3) {
    return `${target.gender === 'male' ? 'Ông' : 'Bà'} ${baseTitle.toLowerCase()}`;
  }
  return `${target.gender === 'male' ? 'Cụ ông' : 'Cụ bà'} (${baseTitle.toLowerCase()} đời trên)`;
}

/**
 * Calculates the traditional Vietnamese kinship relation between member A and member B
 * using Lowest Common Ancestor (LCA) traversal + spouse edge resolution.
 */
export function calculateRelationship(
  idA: string,
  idB: string,
  members: FamilyMember[]
): RelationshipResult {
  const map = new Map(members.map((m) => [m.id, m]));
  const a = map.get(idA);
  const b = map.get(idB);

  if (!a || !b) {
    return {
      found: false,
      aCallsB: 'Không xác định',
      bCallsA: 'Không xác định',
      explanation: 'Không tìm thấy thông tin thành viên.',
      lcaId: null,
      pathIds: [],
    };
  }

  if (a.id === b.id) {
    return {
      found: true,
      aCallsB: 'Chính mình',
      bCallsA: 'Chính mình',
      explanation: `${a.fullName} là cùng một người.`,
      lcaId: a.id,
      pathIds: [a.id],
    };
  }

  // Check direct spouse relationship
  const aSpouseIds = new Set(a.spouses.map((s) => s.personId).filter(Boolean));
  const bSpouseIds = new Set(b.spouses.map((s) => s.personId).filter(Boolean));
  if (aSpouseIds.has(b.id) || bSpouseIds.has(a.id)) {
    return {
      found: true,
      aCallsB: b.gender === 'male' ? 'Chồng' : 'Vợ',
      bCallsA: a.gender === 'male' ? 'Chồng' : 'Vợ',
      explanation: `${a.fullName} và ${b.fullName} là vợ chồng.`,
      lcaId: null,
      pathIds: [a.id, b.id],
    };
  }

  // Helper: map a person (possibly dau/re spouse) to their bloodline anchor for kinship lookup
  const resolveAnchor = (
    p: FamilyMember
  ): { anchor: FamilyMember; viaSpouse: boolean } => {
    if (p.parentId || p.fatherId || p.motherId) {
      return { anchor: p, viaSpouse: false };
    }
    const spLink = p.spouses.find((s) => s.personId && map.has(s.personId));
    if (spLink?.personId) {
      const sp = map.get(spLink.personId)!;
      return { anchor: sp, viaSpouse: true };
    }
    return { anchor: p, viaSpouse: false };
  };

  const resA = resolveAnchor(a);
  const resB = resolveAnchor(b);

  const chainA = getAncestorChain(resA.anchor.id, map);
  const chainB = getAncestorChain(resB.anchor.id, map);
  const indexB = new Map(chainB.map((id, idx) => [id, idx]));

  let lcaId: string | null = null;
  let dA = -1;
  let dB = -1;
  for (let i = 0; i < chainA.length; i++) {
    const id = chainA[i];
    if (indexB.has(id)) {
      lcaId = id;
      dA = i;
      dB = indexB.get(id)!;
      break;
    }
  }

  if (!lcaId) {
    return {
      found: false,
      aCallsB: 'Chưa rõ vai vế',
      bCallsA: 'Chưa rõ vai vế',
      explanation: 'Hai thành viên chưa có tổ tiên chung được liên kết trong phả đồ.',
      lcaId: null,
      pathIds: [],
    };
  }

  const lca = map.get(lcaId)!;
  const pathUp = chainA.slice(0, dA + 1);
  const pathDown = chainB.slice(0, dB).reverse();
  const corePath = [...pathUp, ...pathDown];
  const fullPath = [
    ...(resA.viaSpouse ? [a.id] : []),
    ...corePath,
    ...(resB.viaSpouse ? [b.id] : []),
  ];

  let aCallsB = '';
  let bCallsA = '';
  let explanation = '';

  const anchorA = resA.anchor;
  const anchorB = resB.anchor;

  if (dA === 0) {
    // anchorA is a direct ancestor of anchorB
    const childUnderLca = map.get(chainB[dB - 1]);
    const isPaternal = childUnderLca ? anchorA.gender === 'male' : true;
    const titles = directDescendantTitles(anchorA, dB, isPaternal);
    aCallsB = titles.elderToYounger;
    bCallsA = titles.youngerToElder;
    explanation = `${anchorA.fullName} là bậc tiền bối trực hệ cách ${dB} đời của ${anchorB.fullName}.`;
  } else if (dB === 0) {
    // anchorB is a direct ancestor of anchorA
    const childUnderLca = map.get(chainA[dA - 1]);
    const isPaternal = childUnderLca ? anchorB.gender === 'male' : true;
    const titles = directDescendantTitles(anchorB, dA, isPaternal);
    aCallsB = titles.youngerToElder;
    bCallsA = titles.elderToYounger;
    explanation = `${anchorB.fullName} là bậc tiền bối trực hệ cách ${dA} đời của ${anchorA.fullName}.`;
  } else {
    // Collateral relatives sharing LCA
    const branchA = map.get(chainA[dA - 1])!;
    const branchB = map.get(chainB[dB - 1])!;
    const diff = dB - dA; // > 0 means A is higher generation than B

    if (dA === 1 && dB === 1) {
      const aOlder = isOlderSibling(anchorA, anchorB);
      if (aOlder) {
        aCallsB = anchorB.gender === 'male' ? 'Em trai' : 'Em gái';
        bCallsA = anchorA.gender === 'male' ? 'Anh trai' : 'Chị gái';
      } else {
        aCallsB = anchorB.gender === 'male' ? 'Anh trai' : 'Chị gái';
        bCallsA = anchorA.gender === 'male' ? 'Em trai' : 'Em gái';
      }
      explanation = `Cùng là con ruột của ${lca.fullName} (Đời ${lca.generation}).`;
    } else if (diff === 0) {
      // Same generation (Cousins)
      const aSeniorBranch = isOlderSibling(branchA, branchB);
      const prefix = dA === 2 ? 'họ' : `họ (đời thứ ${dA} từ ${lca.fullName})`;
      if (aSeniorBranch) {
        aCallsB = `Em ${prefix}`.trim();
        bCallsA = `${anchorA.gender === 'male' ? 'Anh' : 'Chị'} ${prefix}`.trim();
      } else {
        aCallsB = `${anchorB.gender === 'male' ? 'Anh' : 'Chị'} ${prefix}`.trim();
        bCallsA = `Em ${prefix}`.trim();
      }
      explanation = `Cùng thuộc thế hệ cháu/chắt (cách tổ chung ${lca.fullName} ${dA} đời); nhánh ${branchA.fullName} là ${
        aSeniorBranch ? 'nhánh trên (con bác)' : 'nhánh dưới (con chú/cô)'
      } so với nhánh ${branchB.fullName}.`;
    } else if (diff > 0) {
      // A is higher generation than B
      if (dA === 1) {
        bCallsA = collateralElderTitle(anchorA, branchA, branchB, dB);
        aCallsB = dB === 2 ? 'Cháu' : dB === 3 ? 'Cháu (hàng chắt)' : `Cháu (cách ${diff} bậc)`;
      } else {
        const base =
          diff === 1
            ? `${anchorA.gender === 'male' ? (isOlderSibling(branchA, branchB) ? 'Bác' : 'Chú') : isOlderSibling(branchA, branchB) ? 'Bác' : 'Cô'} họ`
            : diff === 2
              ? `${anchorA.gender === 'male' ? 'Ông' : 'Bà'} (họ hàng trên ${diff} đời)`
              : `Bậc tiền bối (trên ${diff} đời)`;
        bCallsA = base;
        aCallsB = diff === 1 ? 'Cháu họ' : `Cháu họ (dưới ${diff} bậc)`;
      }
      explanation = `${anchorA.fullName} ở bậc trên (${diff} đời) so với ${anchorB.fullName}, cùng gốc từ ${lca.fullName}.`;
    } else {
      // B is higher generation than A (diff < 0)
      const absDiff = -diff;
      if (dB === 1) {
        aCallsB = collateralElderTitle(anchorB, branchB, branchA, dA);
        bCallsA = dA === 2 ? 'Cháu' : dA === 3 ? 'Cháu (hàng chắt)' : `Cháu (cách ${absDiff} bậc)`;
      } else {
        const base =
          absDiff === 1
            ? `${anchorB.gender === 'male' ? (isOlderSibling(branchB, branchA) ? 'Bác' : 'Chú') : isOlderSibling(branchB, branchA) ? 'Bác' : 'Cô'} họ`
            : absDiff === 2
              ? `${anchorB.gender === 'male' ? 'Ông' : 'Bà'} (họ hàng trên ${absDiff} đời)`
              : `Bậc tiền bối (trên ${absDiff} đời)`;
        aCallsB = base;
        bCallsA = absDiff === 1 ? 'Cháu họ' : `Cháu họ (dưới ${absDiff} bậc)`;
      }
      explanation = `${anchorB.fullName} ở bậc trên (${absDiff} đời) so với ${anchorA.fullName}, cùng gốc từ ${lca.fullName}.`;
    }
  }

  // Decorate if A or B is an in-law spouse (Dâu / Rể)
  if (resA.viaSpouse && !resB.viaSpouse) {
    bCallsA = `${bCallsA} (${a.gender === 'female' ? 'dâu' : 'rể'} của ${anchorA.fullName})`;
    aCallsB = `${aCallsB} (bên nhà ${a.gender === 'female' ? 'chồng' : 'vợ'})`;
  } else if (!resA.viaSpouse && resB.viaSpouse) {
    aCallsB = `${aCallsB} (${b.gender === 'female' ? 'dâu' : 'rể'} của ${anchorB.fullName})`;
    bCallsA = `${bCallsA} (bên nhà ${b.gender === 'female' ? 'chồng' : 'vợ'})`;
  } else if (resA.viaSpouse && resB.viaSpouse && anchorA.id === anchorB.id) {
    aCallsB = 'Đồng hao / Bạn dâu';
    bCallsA = 'Đồng hao / Bạn dâu';
  }

  return {
    found: true,
    aCallsB,
    bCallsA,
    explanation,
    lcaId,
    pathIds: fullPath,
  };
}
