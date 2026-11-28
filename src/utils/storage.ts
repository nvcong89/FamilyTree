import rawGiaPha from '../data/gia_pha.json';
import type { FamilyTreeDataset } from '../types/family';
import {
  adaptRawDataset,
  isNormalizedDataset,
  isRawGenealogyJson,
} from './rawAdapter';

const STORAGE_KEY = 'vn_family_tree_nguyen_dinh_v1';

export function getDefaultDataset(): FamilyTreeDataset {
  return adaptRawDataset(rawGiaPha as Parameters<typeof adaptRawDataset>[0]);
}

export function loadStoredDataset(): {
  dataset: FamilyTreeDataset;
  fromLocalStorage: boolean;
} {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (isNormalizedDataset(parsed)) {
        return { dataset: parsed, fromLocalStorage: true };
      }
      if (isRawGenealogyJson(parsed)) {
        return { dataset: adaptRawDataset(parsed), fromLocalStorage: true };
      }
    }
  } catch {
    // Ignore corrupted storage and fall back to bundled raw dataset
  }
  return { dataset: getDefaultDataset(), fromLocalStorage: false };
}

export function saveDatasetToStorage(dataset: FamilyTreeDataset): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(dataset));
    return true;
  } catch {
    return false;
  }
}

export function clearStoredDataset(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function exportDatasetJson(dataset: FamilyTreeDataset): void {
  const jsonStr = JSON.stringify(dataset, null, 2);
  const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const dateTag = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `gia-pha-nguyen-dinh-${dateTag}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function parseImportedJsonText(text: string): FamilyTreeDataset {
  const parsed = JSON.parse(text);
  if (isNormalizedDataset(parsed)) {
    return parsed;
  }
  if (isRawGenealogyJson(parsed)) {
    return adaptRawDataset(parsed);
  }
  throw new Error(
    'Tệp JSON không đúng định dạng Gia Phả (cần mảng members hoặc persons + unions).'
  );
}
