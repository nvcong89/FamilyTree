export type Gender = 'male' | 'female';

export type LineageType =
  | 'tien_to'
  | 'dinh_nam'
  | 'nu_toc'
  | 'dau'
  | 're'
  | 'ngoai_toc';

export interface SpouseInfo {
  id: string;
  personId?: string; // Links to a Person node if present in the database
  fullName: string;
  birthYear?: string;
  deathYear?: string;
  deathDateLunar?: string;
  isAlive: boolean;
  marriageOrder: number;
  note?: string;
}

export interface FamilyMember {
  id: string;
  fullName: string;
  otherName?: string;
  gender: Gender;
  generation: number;
  isAlive: boolean;
  birthDateSolar?: string;
  birthDateLunar?: string;
  deathDateSolar?: string;
  deathDateLunar?: string;
  birthPlace?: string;
  burialPlace?: string;
  avatar?: string;
  occupation?: string;
  biography?: string;
  parentId: string | null; // Primary bloodline parent ID
  fatherId?: string | null;
  motherId?: string | null;
  unionId?: string | null; // Union ID of parents (which wife/mother branch)
  spouses: SpouseInfo[];
  childOrder: number;
  // Cultural & archival metadata preserved from raw genealogy records
  branch?: string;
  lineageType?: LineageType;
  hoSo?: string[];
  isHoHead?: boolean;
  sourceImages?: string[];
}

export interface FamilyMetadata {
  title: string;
  clanName: string;
  location: string;
  ancestralHall: string;
  preface: string;
  sources: string[];
  council2018: { role: string; name: string }[];
}

export interface FamilyTreeDataset {
  version: string;
  metadata: FamilyMetadata;
  members: FamilyMember[];
}

export type ViewMode =
  | 'top-down'
  | 'left-right'
  | 'focus'
  | 'directory'
  | 'book'
  | 'print';

export interface TreeFilterOptions {
  generationFilter: number | 'all';
  mainLineOnly: boolean; // Filter strictly bloodline / Đinh nam + Tiền tổ
  compactCards: boolean; // Show name-only compact cards
  branchFilter: string; // 'all' | 'Chi I' | 'Chi II' | etc.
}
