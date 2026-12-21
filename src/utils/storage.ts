import { FormationId, MatchRecord, PlayerCard, Position, Squad, TacticalStyle } from '../types/fifa';

const DB_NAME = 'taktik_fc_db';
const DB_VERSION = 1;
const STORE_NAME = 'app_state';

interface StoredState {
  cards?: PlayerCard[];
  squads?: Squad[];
  matches?: MatchRecord[];
}

export interface HiddenDraftTeamConfig {
  id: 'hidden-draft-team-1' | 'hidden-draft-team-2';
  name: string;
  accentColor: string;
  tacticalStyle: TacticalStyle;
}

export interface StoredHiddenDraftRound {
  slotIndex: number;
  role: Position;
  slotLabel: string;
  visibleCardId: string;
  hiddenCardId: string;
  visibleOnFirstSide: boolean;
}

export interface StoredHiddenDraftResolution {
  pickerSide: 'A' | 'B';
  pickedChoice: 'visible' | 'hidden';
  cardForAId: string;
  cardForBId: string;
}

export interface HiddenDraftStoredState {
  teamA: HiddenDraftTeamConfig;
  teamB: HiddenDraftTeamConfig;
  formation: FormationId;
  turnMode: 'alternate' | 'always-a';
  currentRoundIdx: number;
  rounds: StoredHiddenDraftRound[];
  resolutions: Record<number, StoredHiddenDraftResolution>;
  squadsSnapshot?: [Squad, Squad];
}

export type SecretBoxTargetMode = 'opponent' | 'self';

export interface SecretBoxTeamConfig {
  id: 'secret-box-team-1' | 'secret-box-team-2';
  name: string;
  accentColor: string;
  tacticalStyle: TacticalStyle;
  formation?: FormationId;
}

export interface StoredSecretBoxTurn {
  turnIndex: number;
  slotIndex: number;
  role: Position;
  slotLabel: string;
  pickerSide: 'A' | 'B';
  targetSide: 'A' | 'B';
  boxCardIds: string[];
  openedIndices: number[];
  selectedBoxIndex?: number;
  assignedCardId?: string;
}

export interface SecretBoxStoredState {
  teamA: SecretBoxTeamConfig;
  teamB: SecretBoxTeamConfig;
  formation?: FormationId;
  targetMode?: SecretBoxTargetMode;
  currentTurnIdx: number;
  turns: StoredSecretBoxTurn[];
  squadsSnapshot?: [Squad, Squad];
}

const FAVORITES_KEY = 'amr_fc_favorite_cards';
const BACKUP_CARDS_KEY = 'custom_cards_backup';
const DELETED_CARDS_KEY = 'amr_fc_deleted_card_ids';
const SYNCED_CLOUD_CARDS_KEY = 'amr_fc_synced_cloud_card_ids';
const HIDDEN_DRAFT_KEY = 'amr_fc_hidden_draft_v1';
const SECRET_BOX_KEY = 'amr_fc_secret_box_v1';

export function loadHiddenDraftState(): HiddenDraftStoredState | null {
  try {
    const raw = localStorage.getItem(HIDDEN_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as HiddenDraftStoredState;
    if (!parsed || typeof parsed !== 'object' || !parsed.teamA || !parsed.teamB) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveHiddenDraftState(state: HiddenDraftStoredState): void {
  try {
    localStorage.setItem(HIDDEN_DRAFT_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadSecretBoxState(): SecretBoxStoredState | null {
  try {
    const raw = localStorage.getItem(SECRET_BOX_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SecretBoxStoredState;
    if (!parsed || typeof parsed !== 'object' || !parsed.teamA || !parsed.teamB) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveSecretBoxState(state: SecretBoxStoredState): void {
  try {
    localStorage.setItem(SECRET_BOX_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadFavoriteCardIds(): string[] {
  try {
    const raw = localStorage.getItem(FAVORITES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((id): id is string => typeof id === 'string')
      : [];
  } catch {
    return [];
  }
}

export function saveFavoriteCardIds(ids: string[]): void {
  try {
    localStorage.setItem(FAVORITES_KEY, JSON.stringify(ids));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadDeletedCardIds(): string[] {
  try {
    const raw = localStorage.getItem(DELETED_CARDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((id): id is string => typeof id === 'string')
      : [];
  } catch {
    return [];
  }
}

function saveDeletedCardIds(ids: string[]): void {
  try {
    const trimmed = Array.from(new Set(ids)).slice(-500);
    localStorage.setItem(DELETED_CARDS_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota errors
  }
}

export function markCardsDeleted(ids: string[]): string[] {
  const next = Array.from(new Set([...loadDeletedCardIds(), ...ids]));
  saveDeletedCardIds(next);
  return next;
}

export function unmarkCardsDeleted(ids: string[]): string[] {
  const removeSet = new Set(ids);
  const next = loadDeletedCardIds().filter((id) => !removeSet.has(id));
  saveDeletedCardIds(next);
  return next;
}

export function loadSyncedCloudCardIds(): string[] {
  try {
    const raw = localStorage.getItem(SYNCED_CLOUD_CARDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((id): id is string => typeof id === 'string')
      : [];
  } catch {
    return [];
  }
}

export function markCardsSyncedToCloud(ids: string[]): string[] {
  const next = Array.from(new Set([...loadSyncedCloudCardIds(), ...ids])).slice(-800);
  try {
    localStorage.setItem(SYNCED_CLOUD_CARDS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export function unmarkCardsSyncedToCloud(ids: string[]): string[] {
  const removeSet = new Set(ids);
  const next = loadSyncedCloudCardIds().filter((id) => !removeSet.has(id));
  try {
    localStorage.setItem(SYNCED_CLOUD_CARDS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export function replaceSyncedCloudCardIds(ids: string[]): string[] {
  const next = Array.from(new Set(ids)).slice(-800);
  try {
    localStorage.setItem(SYNCED_CLOUD_CARDS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function loadFallbackState(): StoredState | null {
  try {
    const raw = localStorage.getItem('taktik_fc_fallback');
    return raw ? (JSON.parse(raw) as StoredState) : null;
  } catch {
    return null;
  }
}

function normalizeStoredCards(raw: unknown): PlayerCard[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (c): c is PlayerCard =>
        Boolean(c && typeof c === 'object' && typeof (c as PlayerCard).id === 'string' && typeof (c as PlayerCard).name === 'string')
    )
    .map((c) => ({
      ...c,
      isCustom: c.isCustom !== false,
    }));
}

export async function loadCustomCardsBackup(): Promise<PlayerCard[]> {
  try {
    const db = await openDatabase();
    const res = await new Promise<unknown>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(BACKUP_CARDS_KEY);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return normalizeStoredCards(res);
  } catch {
    return [];
  }
}

export async function saveCustomCardsBackup(incomingCards: PlayerCard[]): Promise<PlayerCard[]> {
  const deletedSet = new Set(loadDeletedCardIds());
  const existing = await loadCustomCardsBackup();
  const byId = new Map<string, PlayerCard>();

  for (const card of existing) {
    if (card?.id && !deletedSet.has(card.id)) {
      byId.set(card.id, { ...card, isCustom: true });
    }
  }
  for (const card of incomingCards) {
    if (card?.id && !deletedSet.has(card.id)) {
      byId.set(card.id, { ...card, isCustom: true });
    }
  }

  const merged = Array.from(byId.values());
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(merged, BACKUP_CARDS_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Ignore IndexedDB backup errors
  }
  return merged;
}

export async function replaceCustomCardsBackup(libraryCards: PlayerCard[]): Promise<PlayerCard[]> {
  const byId = new Map<string, PlayerCard>();
  for (const card of libraryCards) {
    if (card?.id) {
      byId.set(card.id, { ...card, isCustom: true });
    }
  }
  const clean = Array.from(byId.values());
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(clean, BACKUP_CARDS_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Ignore IndexedDB backup errors
  }
  return clean;
}

export async function removeCardsFromBackup(cardIds: string[]): Promise<PlayerCard[]> {
  const removeSet = new Set(cardIds);
  const existing = await loadCustomCardsBackup();
  const remaining = existing.filter((c) => !removeSet.has(c.id));
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(remaining, BACKUP_CARDS_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Ignore IndexedDB backup errors
  }
  return remaining;
}

export async function loadAppState(): Promise<StoredState | null> {
  let idbState: StoredState | null = null;
  try {
    const db = await openDatabase();
    idbState = await new Promise<StoredState | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get('root');
      req.onsuccess = () => resolve((req.result as StoredState) || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    idbState = null;
  }

  const fallbackState = loadFallbackState();
  const backupCards = await loadCustomCardsBackup();
  const deletedSet = new Set(loadDeletedCardIds());

  const mergedById = new Map<string, PlayerCard>();
  for (const card of backupCards) {
    if (!deletedSet.has(card.id)) mergedById.set(card.id, card);
  }
  for (const card of normalizeStoredCards(fallbackState?.cards)) {
    if (!deletedSet.has(card.id)) mergedById.set(card.id, card);
  }
  for (const card of normalizeStoredCards(idbState?.cards)) {
    if (!deletedSet.has(card.id)) mergedById.set(card.id, card);
  }

  const mergedCards = Array.from(mergedById.values());
  const squads =
    idbState?.squads && idbState.squads.length > 0
      ? idbState.squads
      : fallbackState?.squads;
  const matches =
    idbState?.matches && idbState.matches.length > 0
      ? idbState.matches
      : fallbackState?.matches;

  if (!idbState && !fallbackState && mergedCards.length === 0) {
    return null;
  }

  return {
    cards: mergedCards,
    squads,
    matches,
  };
}

export async function saveAppState(state: StoredState): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(state, 'root');
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    try {
      localStorage.setItem('taktik_fc_fallback', JSON.stringify(state));
    } catch {
      // Ignore storage quota overflow in fallback mode
    }
  }
}

/**
 * Resizes/compresses uploaded FIFA card images cleanly into high-clarity WebP/JPEG payloads
 * (up to 720px, high smoothing, preserving transparency on WebP) within Firestore limits.
 */
export function processUploadedImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      const img = new Image();
      img.onload = () => {
        const maxDim = 720;
        let { width, height } = img;
        if (width <= maxDim && height <= maxDim && dataUrl.length <= 190_000) {
          resolve(dataUrl);
          return;
        }
        const scale = Math.min(maxDim / width, maxDim / height, 1);
        width = Math.max(1, Math.round(width * scale));
        height = Math.max(1, Math.round(height * scale));

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, width, height);

        let result = canvas.toDataURL('image/webp', 0.9);
        if (result.length > 180_000) {
          result = canvas.toDataURL('image/webp', 0.82);
        }
        if (result.length > 180_000) {
          result = canvas.toDataURL('image/webp', 0.74);
        }
        if (result.length > 195_000) {
          result = canvas.toDataURL('image/jpeg', 0.84);
        }
        resolve(result);
      };
      img.onerror = () => reject(new Error('تعذر قراءة الصورة'));
      img.src = dataUrl;
    };
    reader.onerror = () => reject(new Error('تعذر تحميل الملف'));
    reader.readAsDataURL(file);
  });
}

function applyUnsharpAndColorPolish(
  src: Uint8ClampedArray,
  width: number,
  height: number,
  amount: number,
  contrast: number,
  brightness: number,
  saturation: number
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(src.length);
  const coring = 3; // Skip micro-noise so smooth backgrounds stay clean
  const len = src.length;

  // Pre-build lightly polished buffer for accurate blur sampling
  const base = new Float32Array(width * height * 3);
  for (let i = 0, p = 0; i < len; i += 4, p += 3) {
    let r = (src[i] - 128) * contrast + 128 + brightness;
    let g = (src[i + 1] - 128) * contrast + 128 + brightness;
    let b = (src[i + 2] - 128) * contrast + 128 + brightness;

    const luma = 0.299 * r + 0.587 * g + 0.114 * b;
    r = luma + (r - luma) * saturation;
    g = luma + (g - luma) * saturation;
    b = luma + (b - luma) * saturation;

    base[p] = r;
    base[p + 1] = g;
    base[p + 2] = b;
  }

  for (let y = 0; y < height; y++) {
    const yPrev = y > 0 ? y - 1 : y;
    const yNext = y < height - 1 ? y + 1 : y;

    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const a = src[idx + 3];
      out[idx + 3] = a;

      if (a === 0) {
        out[idx] = src[idx];
        out[idx + 1] = src[idx + 1];
        out[idx + 2] = src[idx + 2];
        continue;
      }

      const xPrev = x > 0 ? x - 1 : x;
      const xNext = x < width - 1 ? x + 1 : x;

      const cIdx = (y * width + x) * 3;
      const tl = (yPrev * width + xPrev) * 3;
      const tc = (yPrev * width + x) * 3;
      const tr = (yPrev * width + xNext) * 3;
      const ml = (y * width + xPrev) * 3;
      const mr = (y * width + xNext) * 3;
      const bl = (yNext * width + xPrev) * 3;
      const bc = (yNext * width + x) * 3;
      const br = (yNext * width + xNext) * 3;

      for (let ch = 0; ch < 3; ch++) {
        const center = base[cIdx + ch];
        const blur =
          (base[tl + ch] +
            2 * base[tc + ch] +
            base[tr + ch] +
            2 * base[ml + ch] +
            4 * center +
            2 * base[mr + ch] +
            base[bl + ch] +
            2 * base[bc + ch] +
            base[br + ch]) /
          16;

        let diff = center - blur;
        if (Math.abs(diff) < coring) diff = 0;
        const val = center + amount * diff;
        out[idx + ch] = val < 0 ? 0 : val > 255 ? 255 : Math.round(val);
      }
    }
  }

  return out;
}

/**
 * Enhances clarity and resolution of an existing FIFA card image completely client-side:
 * - High-quality upscaling for low-res cards (up to 720px max edge, preserving aspect ratio)
 * - Gentle contrast/brightness/saturation polish + Gaussian unsharp-mask edge sharpening
 * - Preserves alpha transparency (for full-card PNG/WebP cutouts)
 * - Outputs WebP within Firestore/cloudSync budget (<= 180k chars) so it won't be re-compressed
 */
export function enhanceCardImage(
  imageUrl: string,
  opts?: { isSecondPass?: boolean }
): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (/^https?:\/\//i.test(imageUrl)) {
      img.crossOrigin = 'anonymous';
    }

    img.onload = () => {
      try {
        const natW = img.naturalWidth || img.width;
        const natH = img.naturalHeight || img.height;
        if (!natW || !natH) {
          reject(new Error('تعذر قراءة أبعاد الصورة'));
          return;
        }

        const maxDim = 720;
        const minTargetDim = 640;
        const longest = Math.max(natW, natH);

        let scale = 1;
        if (longest > maxDim) {
          scale = maxDim / longest;
        } else if (longest < minTargetDim && !opts?.isSecondPass) {
          // Gently upscale blurry low-res cards without over-blowing tiny icons
          scale = Math.min(minTargetDim / longest, 2.2);
        }

        let width = Math.max(1, Math.round(natW * scale));
        let height = Math.max(1, Math.round(natH * scale));

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          reject(new Error('المتصفح لا يدعم تحسين الصور'));
          return;
        }

        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, width, height);

        let imgData: ImageData;
        try {
          imgData = ctx.getImageData(0, 0, width, height);
        } catch {
          reject(new Error('لا يمكن تحسين صورة من رابط خارجي محمي. قم برفع الصورة من جهازك أولاً.'));
          return;
        }

        // Detect transparent cutouts so we never convert them to opaque JPEG
        let hasTransparency = false;
        const raw = imgData.data;
        for (let i = 3; i < raw.length; i += 16) {
          if (raw[i] < 245) {
            hasTransparency = true;
            break;
          }
        }

        const isSecond = Boolean(opts?.isSecondPass);
        const enhancedPixels = applyUnsharpAndColorPolish(
          raw,
          width,
          height,
          isSecond ? 0.45 : 0.68,
          isSecond ? 1.04 : 1.08,
          isSecond ? 1 : 3,
          isSecond ? 1.04 : 1.09
        );

        const outImageData = new ImageData(new Uint8ClampedArray(enhancedPixels), width, height);
        ctx.putImageData(outImageData, 0, 0);

        const MAX_CLOUD_CHARS = 180_000;
        const qualities = [0.92, 0.86, 0.8, 0.74, 0.68];
        let result = '';
        for (const q of qualities) {
          result = canvas.toDataURL('image/webp', q);
          if (result.length <= MAX_CLOUD_CHARS) break;
        }

        // If still oversized for cloud pass-through, step down slightly to 620px
        if (result.length > MAX_CLOUD_CHARS && Math.max(width, height) > 600) {
          const shrink = 600 / Math.max(width, height);
          const sCanvas = document.createElement('canvas');
          sCanvas.width = Math.max(1, Math.round(width * shrink));
          sCanvas.height = Math.max(1, Math.round(height * shrink));
          const sCtx = sCanvas.getContext('2d');
          if (sCtx) {
            sCtx.imageSmoothingEnabled = true;
            sCtx.imageSmoothingQuality = 'high';
            sCtx.drawImage(canvas, 0, 0, sCanvas.width, sCanvas.height);
            for (const q of [0.88, 0.82, 0.75, 0.68]) {
              const candidate = sCanvas.toDataURL('image/webp', q);
              if (candidate.length <= MAX_CLOUD_CHARS || q === 0.68) {
                result = candidate;
                break;
              }
            }
          }
        }

        if (!hasTransparency && result.length > MAX_CLOUD_CHARS) {
          for (const q of [0.86, 0.8, 0.74]) {
            const jpg = canvas.toDataURL('image/jpeg', q);
            if (jpg.length <= MAX_CLOUD_CHARS || q === 0.74) {
              result = jpg;
              break;
            }
          }
        }

        resolve(result);
      } catch {
        reject(new Error('تعذر تحسين جودة الصورة'));
      }
    };

    img.onerror = () =>
      reject(new Error('تعذر تحميل الصورة للتحسين. تأكد من صلاحية الصورة أو أعد رفعها.'));
    img.src = imageUrl;
  });
}

