import type {
  FamilyMember,
  FamilyMetadata,
  FamilyTreeDataset,
  Gender,
  LineageType,
  SpouseInfo,
} from '../types/family';
import { normalizeLunarDisplay, normalizeSolarIso, solarToLunarStr, extractYear } from './lunar';

interface RawPerson {
  id: string;
  name: string;
  aliases?: string[];
  gender?: string;
  generation: number;
  branch?: string;
  lineage_type?: LineageType;
  ho_so?: string[];
  is_ho_head?: boolean;
  birth_date?: string;
  death_date?: string;
  death_calendar?: string;
  burial_site?: string;
  avatar?: string;
  notes?: string;
  source_images?: string[];
  father_id?: string | null;
  mother_id?: string | null;
  union_ids?: string[];
}

interface RawUnion {
  id: string;
  father_id?: string | null;
  mother_id?: string | null;
  wife_order?: number | null;
  children_ids?: string[];
  declared_children?: string;
  ho_so?: string;
}

interface RawDataset {
  metadata?: {
    title?: string;
    location?: string;
    ancestral_hall?: string;
    sources?: string[];
    council_2018?: { role: string; name: string }[];
  };
  persons: RawPerson[];
  unions: RawUnion[];
}

const DECEASED_NOTE_REGEX =
  /(đã mất|mất sớm|tử sỹ|liệt sỹ|hiển cao tổ|hiển tằng tổ|hiển tổ|cụ tổ|phần mộ|an nghỉ|tử\s*:|\[tay:.*tử)/i;

function inferIsAlive(p: RawPerson): boolean {
  if (p.death_date && p.death_date.trim() !== '') return false;
  if (p.burial_site && p.burial_site.trim() !== '') return false;
  if (p.notes && DECEASED_NOTE_REGEX.test(p.notes)) return false;
  if (p.generation <= 3) return false;
  return true;
}

function mapGender(g?: string): Gender {
  return g === 'F' ? 'female' : 'male';
}

export function isRawGenealogyJson(data: unknown): data is RawDataset {
  return (
    typeof data === 'object' &&
    data !== null &&
    Array.isArray((data as RawDataset).persons) &&
    Array.isArray((data as RawDataset).unions)
  );
}

export function isNormalizedDataset(data: unknown): data is FamilyTreeDataset {
  return (
    typeof data === 'object' &&
    data !== null &&
    Array.isArray((data as FamilyTreeDataset).members) &&
    typeof (data as FamilyTreeDataset).metadata === 'object'
  );
}

/**
 * Converts the raw `gia_pha.json` graph (persons + unions) into our unified
 * `FamilyTreeDataset` while preserving all relationships, marriage orders,
 * sibling orders, lineage roles, and archival metadata.
 */
export function adaptRawDataset(raw: RawDataset): FamilyTreeDataset {
  const personMap = new Map<string, RawPerson>();
  for (const p of raw.persons) {
    personMap.set(p.id, p);
  }

  const unionMap = new Map<string, RawUnion>();
  for (const u of raw.unions) {
    unionMap.set(u.id, u);
  }

  // Track each child's parent union and sequential child order across parent's unions (by wife_order)
  const childUnionLookup = new Map<string, { unionId: string; order: number }>();
  const parentChildCounter = new Map<string, number>();
  const sortedUnions = [...raw.unions].sort(
    (a, b) => (a.wife_order ?? 99) - (b.wife_order ?? 99)
  );
  for (const u of sortedUnions) {
    const anchorParent =
      (u.father_id && personMap.get(u.father_id)?.lineage_type !== 're'
        ? u.father_id
        : u.mother_id) ||
      u.father_id ||
      u.mother_id ||
      u.id;
    (u.children_ids || []).forEach((cid, idx) => {
      if (!childUnionLookup.has(cid)) {
        const nextOrder = (parentChildCounter.get(anchorParent) || 0) + 1;
        parentChildCounter.set(anchorParent, nextOrder || idx + 1);
        childUnionLookup.set(cid, { unionId: u.id, order: nextOrder });
      }
    });
  }

  const members: FamilyMember[] = raw.persons.map((p) => {
    const gender = mapGender(p.gender);
    const isAlive = inferIsAlive(p);

    const birthSolar = normalizeSolarIso(p.birth_date);
    const birthLunar = birthSolar.includes('-') ? solarToLunarStr(birthSolar) : '';

    let deathSolar = '';
    let deathLunar = '';
    if (p.death_date && p.death_date.trim()) {
      if (p.death_calendar === 'solar_or_mixed' && /\d{4}/.test(p.death_date)) {
        deathSolar = normalizeSolarIso(p.death_date);
        deathLunar = solarToLunarStr(deathSolar) || normalizeLunarDisplay(p.death_date);
      } else {
        // Traditional Vietnamese genealogy dates (D-M or D-M-YYYY) represent Lunar giỗ dates
        deathLunar = normalizeLunarDisplay(p.death_date);
      }
    }

    // Determine primary bloodline parentId so the hierarchical tree stays connected
    // even for ngoại tộc descendants through a nữ tộc daughter + con rể husband.
    let parentId: string | null = null;
    const father = p.father_id ? personMap.get(p.father_id) : undefined;
    const mother = p.mother_id ? personMap.get(p.mother_id) : undefined;
    if (father && father.lineage_type !== 're') {
      parentId = father.id;
    } else if (mother && mother.lineage_type !== 'dau') {
      parentId = mother.id;
    } else {
      parentId = p.father_id || p.mother_id || null;
    }

    // Build spouses array from union_ids
    const spouses: SpouseInfo[] = [];
    (p.union_ids || []).forEach((uid, idx) => {
      const u = unionMap.get(uid);
      if (!u) return;
      const spouseId = u.father_id === p.id ? u.mother_id : u.father_id;
      const sp = spouseId ? personMap.get(spouseId) : undefined;
      if (sp) {
        const spAlive = inferIsAlive(sp);
        const spBirthYr = extractYear(sp.birth_date);
        const spDeathYr = extractYear(sp.death_date);
        spouses.push({
          id: uid,
          personId: sp.id,
          fullName: sp.name,
          birthYear: spBirthYr ? String(spBirthYr) : sp.birth_date || undefined,
          deathYear: spDeathYr ? String(spDeathYr) : undefined,
          deathDateLunar: sp.death_date ? normalizeLunarDisplay(sp.death_date) : undefined,
          isAlive: spAlive,
          marriageOrder: u.wife_order || idx + 1,
          note: [u.declared_children, sp.notes].filter(Boolean).join(' • ') || undefined,
        });
      }
    });

    const childInfo = childUnionLookup.get(p.id);
    const occupationParts: string[] = [];
    if (p.is_ho_head) occupationParts.push('Chủ hộ');
    if (p.notes && /trưởng họ/i.test(p.notes)) occupationParts.push('Trưởng Họ');
    if (p.notes && /trưởng chi/i.test(p.notes)) {
      const m = p.notes.match(/trưởng chi\s*[IVX0-9]*/i);
      if (m) occupationParts.push(m[0]);
    }

    return {
      id: p.id,
      fullName: p.name,
      otherName: p.aliases && p.aliases.length > 0 ? p.aliases.join(', ') : undefined,
      gender,
      generation: p.generation,
      isAlive,
      birthDateSolar: birthSolar || undefined,
      birthDateLunar: birthLunar || undefined,
      deathDateSolar: deathSolar || undefined,
      deathDateLunar: deathLunar || undefined,
      birthPlace:
        p.lineage_type === 'tien_to' ||
        p.lineage_type === 'dinh_nam' ||
        p.lineage_type === 'nu_toc'
          ? 'Thôn Lưu Thượng, Phú Túc, Phú Xuyên, Hà Nội'
          : undefined,
      burialPlace: p.burial_site || undefined,
      avatar: p.avatar || undefined,
      occupation: occupationParts.length > 0 ? occupationParts.join(' • ') : undefined,
      biography: p.notes || undefined,
      parentId,
      fatherId: p.father_id ?? null,
      motherId: p.mother_id ?? null,
      unionId: childInfo?.unionId ?? null,
      spouses,
      childOrder: childInfo?.order ?? 1,
      branch: p.branch,
      lineageType: p.lineage_type,
      hoSo: p.ho_so || [],
      isHoHead: Boolean(p.is_ho_head),
      sourceImages: p.source_images || [],
    };
  });

  const metadata: FamilyMetadata = {
    title: raw.metadata?.title || 'Gia Phả Dòng Họ Nguyễn Đình — Thôn Lưu Thượng',
    clanName: 'Dòng Họ Nguyễn Đình',
    location:
      raw.metadata?.location ||
      'Thôn Lưu Thượng, Xã Phú Túc, Huyện Phú Xuyên, Thành phố Hà Nội',
    ancestralHall: raw.metadata?.ancestral_hall || 'Số nhà thờ 06, Xóm 7, Thôn Lưu Thượng',
    preface:
      'Gia phả là sợi dây thiêng liêng kết nối bao thế hệ con cháu Dòng họ Nguyễn Đình tại Thôn Lưu Thượng, lưu giữ công đức của Tiền Tổ từ trước năm 1818 qua hơn 200 năm dựng họ, truyền thừa qua các đời Đinh nam, Nữ tộc và Ngoại tộc để muôn đời con cháu nhớ về nguồn cội.',
    sources: raw.metadata?.sources || [],
    council2018: raw.metadata?.council_2018 || [],
  };

  return {
    version: '1.0.0',
    metadata,
    members,
  };
}
