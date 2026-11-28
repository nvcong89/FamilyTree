import { Lunar, LunarYear, Solar } from 'lunar-javascript';
import type { FamilyMember } from '../types/family';

const CAN_VI: Record<string, string> = {
  甲: 'Giáp',
  乙: 'Ất',
  丙: 'Bính',
  丁: 'Đinh',
  戊: 'Mậu',
  己: 'Kỷ',
  庚: 'Canh',
  辛: 'Tân',
  壬: 'Nhâm',
  癸: 'Quý',
};

const CHI_VI: Record<string, string> = {
  子: 'Tý',
  丑: 'Sửu',
  寅: 'Dần',
  卯: 'Mão',
  辰: 'Thìn',
  巳: 'Tỵ',
  午: 'Ngọ',
  未: 'Mùi',
  申: 'Thân',
  酉: 'Dậu',
  戌: 'Tuất',
  亥: 'Hợi',
};

export function translateGanZhi(gz: string): string {
  if (!gz || gz.length < 2) return gz;
  const c = CAN_VI[gz[0]] || gz[0];
  const z = CHI_VI[gz[1]] || gz[1];
  return `${c} ${z}`;
}

export interface ParsedDateParts {
  day?: number;
  month?: number;
  year?: number;
}

/**
 * Parses flexible Vietnamese date strings such as:
 * "12-5", "05 - 6", "16-2-1944", "1961", "2017-02-16", "29-11-1667 (có thể là 1967)".
 */
export function parseFlexibleDate(raw?: string): ParsedDateParts | null {
  if (!raw) return null;
  const cleaned = raw.trim();
  if (!cleaned) return null;

  // ISO YYYY-MM-DD
  const isoMatch = cleaned.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (isoMatch) {
    return {
      year: parseInt(isoMatch[1], 10),
      month: parseInt(isoMatch[2], 10),
      day: parseInt(isoMatch[3], 10),
    };
  }

  // Pure 4-digit year
  const yearOnly = cleaned.match(/^(\d{4})$/);
  if (yearOnly) {
    return { year: parseInt(yearOnly[1], 10) };
  }

  // D-M-YYYY or D/M/YYYY (with optional spaces around dashes)
  const dmyMatch = cleaned.match(/^(\d{1,2})\s*[-/]\s*(\d{1,2})\s*[-/]\s*(\d{4})/);
  if (dmyMatch) {
    const day = parseInt(dmyMatch[1], 10);
    const month = parseInt(dmyMatch[2], 10);
    let year = parseInt(dmyMatch[3], 10);
    // Handle noted typo like "1667 (có thể là 1967)"
    const altYear = cleaned.match(/19\d{2}|20\d{2}/);
    if (year < 1750 && altYear) {
      year = parseInt(altYear[0], 10);
    }
    if (day >= 1 && day <= 31 && month >= 1 && month <= 12) {
      return { day, month, year };
    }
  }

  // D-M or D/M (lunar anniversary format)
  const dmMatch = cleaned.match(/^(\d{1,2})\s*[-/]\s*(\d{1,2})$/);
  if (dmMatch) {
    const day = parseInt(dmMatch[1], 10);
    const month = parseInt(dmMatch[2], 10);
    if (day >= 1 && day <= 31 && month >= 1 && month <= 12) {
      return { day, month };
    }
  }

  // Fallback: extract any 4-digit year
  const anyYear = cleaned.match(/\b(1[789]\d{2}|20\d{2})\b/);
  if (anyYear) {
    return { year: parseInt(anyYear[1], 10) };
  }

  return null;
}

export function extractYear(raw?: string): number | null {
  const parts = parseFlexibleDate(raw);
  return parts?.year ?? null;
}

export function solarToLunarStr(solarDateStr?: string): string {
  const parts = parseFlexibleDate(solarDateStr);
  if (!parts || !parts.year || !parts.month || !parts.day) return '';
  try {
    const solar = Solar.fromYmd(parts.year, parts.month, parts.day);
    const lunar = solar.getLunar();
    const d = String(lunar.getDay()).padStart(2, '0');
    const m = String(Math.abs(lunar.getMonth())).padStart(2, '0');
    return `${d}/${m}/${lunar.getYear()}`;
  } catch {
    return '';
  }
}

export function normalizeSolarIso(raw?: string): string {
  const parts = parseFlexibleDate(raw);
  if (!parts) return raw?.trim() || '';
  if (parts.year && parts.month && parts.day) {
    return `${parts.year}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`;
  }
  if (parts.year) return String(parts.year);
  return raw?.trim() || '';
}

export function normalizeLunarDisplay(raw?: string): string {
  const parts = parseFlexibleDate(raw);
  if (!parts) return raw?.trim() || '';
  if (parts.day && parts.month && parts.year) {
    return `${String(parts.day).padStart(2, '0')}/${String(parts.month).padStart(2, '0')}/${parts.year}`;
  }
  if (parts.day && parts.month) {
    return `${String(parts.day).padStart(2, '0')}/${String(parts.month).padStart(2, '0')}`;
  }
  if (parts.year) return String(parts.year);
  return raw?.trim() || '';
}

export interface NextAnniversaryInfo {
  lunarDay: number;
  lunarMonth: number;
  lunarYear: number;
  solarDate: Date;
  solarDateFormatted: string;
  lunarFormatted: string;
  daysRemaining: number;
  isToday: boolean;
}

function getSafeLunarToSolar(lunarYear: number, lunarMonth: number, lunarDay: number): Solar | null {
  try {
    const ly = LunarYear.fromYear(lunarYear);
    const lm = ly.getMonth(lunarMonth);
    const maxDay = lm ? lm.getDayCount() : 29;
    const safeDay = Math.min(lunarDay, maxDay);
    return Lunar.fromYmd(lunarYear, lunarMonth, safeDay).getSolar();
  } catch {
    try {
      return Lunar.fromYmd(lunarYear, lunarMonth, Math.min(lunarDay, 29)).getSolar();
    } catch {
      return null;
    }
  }
}

/**
 * Computes the next solar occurrence of a Vietnamese lunar death anniversary (Ngày Giỗ)
 * relative to the given reference date (defaults to today).
 */
export function getNextLunarAnniversary(
  deathDateLunar?: string,
  referenceDate: Date = new Date()
): NextAnniversaryInfo | null {
  const parts = parseFlexibleDate(deathDateLunar);
  if (!parts || !parts.day || !parts.month) return null;

  const refStart = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );
  const todaySolar = Solar.fromYmd(
    refStart.getFullYear(),
    refStart.getMonth() + 1,
    refStart.getDate()
  );
  const currentLunarYear = todaySolar.getLunar().getYear();

  // Check current lunar year and next lunar year (and previous in case Jan solar falls in prior lunar year)
  const candidateYears = [currentLunarYear - 1, currentLunarYear, currentLunarYear + 1];
  for (const ly of candidateYears) {
    const sol = getSafeLunarToSolar(ly, parts.month, parts.day);
    if (!sol) continue;
    const sDate = new Date(sol.getYear(), sol.getMonth() - 1, sol.getDay());
    const diffDays = Math.round((sDate.getTime() - refStart.getTime()) / (1000 * 60 * 60 * 24));
    if (diffDays >= 0) {
      return {
        lunarDay: parts.day,
        lunarMonth: parts.month,
        lunarYear: ly,
        solarDate: sDate,
        solarDateFormatted: `${String(sDate.getDate()).padStart(2, '0')}/${String(
          sDate.getMonth() + 1
        ).padStart(2, '0')}/${sDate.getFullYear()}`,
        lunarFormatted: `${String(parts.day).padStart(2, '0')}/${String(parts.month).padStart(
          2,
          '0'
        )} Âm lịch`,
        daysRemaining: diffDays,
        isToday: diffDays === 0,
      };
    }
  }
  return null;
}

export function getTodayLunarSummary(referenceDate: Date = new Date()) {
  const solar = Solar.fromYmd(
    referenceDate.getFullYear(),
    referenceDate.getMonth() + 1,
    referenceDate.getDate()
  );
  const lunar = solar.getLunar();
  const d = String(lunar.getDay()).padStart(2, '0');
  const m = String(Math.abs(lunar.getMonth())).padStart(2, '0');
  const leapPrefix = lunar.getMonth() < 0 ? 'nhuận ' : '';
  return {
    solarStr: `${String(referenceDate.getDate()).padStart(2, '0')}/${String(
      referenceDate.getMonth() + 1
    ).padStart(2, '0')}/${referenceDate.getFullYear()}`,
    lunarStr: `${d}/${leapPrefix}${m}/${lunar.getYear()}`,
    canChiYear: translateGanZhi(lunar.getYearInGanZhi()),
  };
}

export function computeMemberAgeLabel(
  member: FamilyMember,
  referenceYear: number = new Date().getFullYear()
): string | null {
  const bYear = extractYear(member.birthDateSolar) ?? extractYear(member.birthDateLunar);
  const dYear = extractYear(member.deathDateSolar) ?? extractYear(member.deathDateLunar);

  if (member.isAlive) {
    if (!bYear) return null;
    const age = referenceYear - bYear;
    if (age < 0 || age > 130) return null;
    return `${age} tuổi`;
  }

  if (bYear && dYear && dYear >= bYear) {
    const age = dYear - bYear + 1; // Traditional Vietnamese "tuổi mụ" or exact age
    const prefix = age >= 50 ? 'Hưởng thọ' : 'Hưởng dương';
    return `${prefix} ${age} tuổi`;
  }
  return null;
}

export function getGenerationLabel(gen: number): string {
  if (gen === -1) return 'Tiền Tổ (Cao Tổ)';
  if (gen === 0) return 'Tiền Tổ (Tằng Tổ)';
  if (gen === 1) return 'Đời 1 (Thủy Tổ)';
  return `Đời ${gen}`;
}
