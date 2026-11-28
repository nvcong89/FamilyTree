import rawGiaPha from '../data/gia_pha.json';
import type { FamilyTreeDataset } from '../types/family';
import {
  adaptRawDataset,
  isNormalizedDataset,
  isRawGenealogyJson,
} from './rawAdapter';

const STORAGE_KEY = 'vn_family_tree_nguyen_dinh_v1';
const BUNDLE_FP_KEY = 'vn_family_tree_bundle_fp_v1';
const DIRTY_KEY = 'vn_family_tree_dirty_v1';

/**
 * Fast deterministic FNV-1a fingerprint used to detect when src/data/gia_pha.json
 * has been updated in a new Git deployment.
 */
export function computeDatasetFingerprint(data: unknown): string {
  const str = JSON.stringify(data) || '';
  let hash = 2166136261;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `${str.length}_${(hash >>> 0).toString(16)}`;
}

export function getDefaultDataset(): FamilyTreeDataset {
  const bundled: unknown = rawGiaPha;
  if (isNormalizedDataset(bundled)) {
    return structuredClone(bundled);
  }
  if (isRawGenealogyJson(bundled)) {
    return adaptRawDataset(bundled);
  }
  throw new Error('src/data/gia_pha.json không đúng định dạng Gia Phả.');
}

const BUNDLE_FINGERPRINT = computeDatasetFingerprint(getDefaultDataset());

export function loadStoredDataset(): {
  dataset: FamilyTreeDataset;
  fromLocalStorage: boolean;
  isDirty: boolean;
} {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const storedFp = localStorage.getItem(BUNDLE_FP_KEY);
    const isDirty = localStorage.getItem(DIRTY_KEY) === '1';

    // Always track current bundle fingerprint on read
    localStorage.setItem(BUNDLE_FP_KEY, BUNDLE_FINGERPRINT);

    // If a new gia_pha.json bundle was deployed and this browser has no un-pushed local edits,
    // discard stale cache and load the updated bundle automatically.
    if (storedFp !== BUNDLE_FINGERPRINT && !isDirty) {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(DIRTY_KEY);
      return {
        dataset: getDefaultDataset(),
        fromLocalStorage: false,
        isDirty: false,
      };
    }

    if (raw) {
      const parsed = JSON.parse(raw);
      let loaded: FamilyTreeDataset | null = null;
      if (isNormalizedDataset(parsed)) {
        loaded = parsed;
      } else if (isRawGenealogyJson(parsed)) {
        loaded = adaptRawDataset(parsed);
      }
      if (loaded) {
        // If local draft now matches the deployed bundle, clear dirty flag cleanly
        if (computeDatasetFingerprint(loaded) === BUNDLE_FINGERPRINT) {
          localStorage.removeItem(STORAGE_KEY);
          localStorage.removeItem(DIRTY_KEY);
          return { dataset: loaded, fromLocalStorage: false, isDirty: false };
        }
        return { dataset: loaded, fromLocalStorage: true, isDirty };
      }
    }
  } catch {
    // Ignore corrupted storage and fall back to bundled dataset
  }
  return { dataset: getDefaultDataset(), fromLocalStorage: false, isDirty: false };
}

export function saveDatasetToStorage(
  dataset: FamilyTreeDataset,
  markDirty = true
): boolean {
  try {
    if (markDirty) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(dataset));
      localStorage.setItem(DIRTY_KEY, '1');
      localStorage.setItem(BUNDLE_FP_KEY, BUNDLE_FINGERPRINT);
    }
    return true;
  } catch {
    return false;
  }
}

export function clearStoredDataset(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(DIRTY_KEY);
    localStorage.setItem(BUNDLE_FP_KEY, BUNDLE_FINGERPRINT);
  } catch {
    // ignore
  }
}

interface SavePickerWindow extends Window {
  showSaveFilePicker?: (options?: {
    suggestedName?: string;
    types?: Array<{
      description?: string;
      accept: Record<string, string[]>;
    }>;
  }) => Promise<{
    createWritable: () => Promise<{
      write: (data: string) => Promise<void>;
      close: () => Promise<void>;
    }>;
  }>;
}

/**
 * Exports the full dataset (including Base64 avatars) as `gia_pha.json` so Admin
 * can overwrite `src/data/gia_pha.json` and push updates to GitHub Pages.
 */
export async function exportDatasetJson(
  dataset: FamilyTreeDataset
): Promise<'saved' | 'cancelled'> {
  const jsonStr = JSON.stringify(dataset, null, 2);
  const w = window as SavePickerWindow;

  if (typeof w.showSaveFilePicker === 'function') {
    try {
      const handle = await w.showSaveFilePicker({
        suggestedName: 'gia_pha.json',
        types: [
          {
            description: 'Gia Phả JSON (src/data/gia_pha.json)',
            accept: { 'application/json': ['.json'] },
          },
        ],
      });
      const writable = await handle.createWritable();
      await writable.write(jsonStr);
      await writable.close();
      return 'saved';
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return 'cancelled';
      }
      // Fall back to standard download on unexpected picker errors
    }
  }

  const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'gia_pha.json';
  a.click();
  URL.revokeObjectURL(url);
  return 'saved';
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
