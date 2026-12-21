import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckSquare,
  Cloud,
  CloudUpload,
  Copy,
  Download,
  Eye,
  Loader2,
  Lock,
  LogIn,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  ScanText,
  Search,
  ShieldCheck,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { POSITION_LABELS_AR } from '../data/formations';
import { CardTier, MAX_CARD_LIBRARY_CAPACITY, PlayerCard, Position } from '../types/fifa';
import { CloudClub } from '../utils/cloudSync';
import { generateDefaultStatsForPosition, parseCardFilenameHint } from '../utils/chemistry';
import { extractCardDetailsFromImage, CardVisionError } from '../utils/cardVision';
import { POSITION_LABELS_EN, useLanguage } from '../utils/i18n';
import { getPlayerTypeMeta } from '../utils/playerType';
import { processUploadedImage } from '../utils/storage';
import { ClubBadge } from './ClubBadge';
import { FifaCardView } from './FifaCardView';
import { NationFlag } from './NationFlag';

interface CardLibraryProps {
  cards: PlayerCard[];
  favoriteIds?: string[];
  onToggleFavorite?: (cardId: string) => void;
  canManageCards?: boolean;
  onOpenNewCard: () => void;
  onEditCard: (card: PlayerCard) => void;
  onDeleteCard: (cardId: string) => void;
  onBulkDeleteCards?: (cardIds: string[]) => Promise<void> | void;
  onBatchAddCards: (cards: PlayerCard[]) => void;
  onBulkUpdateCards?: (cards: PlayerCard[]) => Promise<void> | void;
  isSignedIn?: boolean;
  isSyncingCloud?: boolean;
  activeClubId?: string;
  ownedClubs?: CloudClub[];
  localOnlyCardCount?: number;
  localOnlyCards?: PlayerCard[];
  onSignIn?: () => void;
  onSwitchClub?: (clubId: string) => void;
  onRetryCloudSync?: () => void;
  onPushLocalCards?: () => void;
  onPushSelectedLocalCards?: (cardIds: string[]) => Promise<void> | void;
}

type FilterMode = 'ALL' | Position | 'FAVORITES' | 'DUPLICATES';
type DuplicateSubFilter = 'all' | 'both' | 'name' | 'image';
type DuplicateMatchType = 'both' | 'name' | 'image';

function normalizeDuplicateName(raw: string | undefined): string {
  if (!raw) return '';
  return raw
    .trim()
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[_.\-/\\]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getDuplicateImageKey(raw: string | undefined): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (!trimmed.startsWith('data:image/')) {
    return `url:${trimmed}`;
  }
  // Fast FNV-1a 32-bit hash combined with string length for accurate data-URL matching
  let hash = 2166136261;
  for (let i = 0; i < trimmed.length; i++) {
    hash ^= trimmed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `img:${trimmed.length}:${(hash >>> 0).toString(16)}`;
}

const DISMISSED_DUPLICATES_STORAGE_KEY = 'amr_fc_dismissed_duplicate_pairs_v1';

function makeDuplicatePairKey(idA: string, idB: string): string {
  return idA < idB ? `${idA}|${idB}` : `${idB}|${idA}`;
}

function loadDismissedDuplicatePairs(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(DISMISSED_DUPLICATES_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((item): item is string => typeof item === 'string' && item.includes('|')));
  } catch {
    return new Set();
  }
}

function saveDismissedDuplicatePairs(pairs: Set<string>): void {
  if (typeof window === 'undefined') return;
  try {
    const list = Array.from(pairs).slice(-2000);
    window.localStorage.setItem(DISMISSED_DUPLICATES_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage quota errors
  }
}

export const CardLibrary: React.FC<CardLibraryProps> = ({
  cards,
  favoriteIds = [],
  onToggleFavorite,
  canManageCards = true,
  onOpenNewCard,
  onEditCard,
  onDeleteCard,
  onBulkDeleteCards,
  onBatchAddCards,
  onBulkUpdateCards,
  isSignedIn = false,
  isSyncingCloud = false,
  activeClubId = 'amr-fc-main',
  ownedClubs = [],
  localOnlyCardCount = 0,
  localOnlyCards = [],
  onSignIn,
  onSwitchClub,
  onRetryCloudSync,
  onPushLocalCards,
  onPushSelectedLocalCards,
}) => {
  const { isAr, t } = useLanguage();
  const dropInputRef = useRef<HTMLInputElement | null>(null);
  const backupImportRef = useRef<HTMLInputElement | null>(null);
  const cancelDropRef = useRef(false);
  const cancelScanRef = useRef(false);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterMode>('ALL');
  const [dupSubFilter, setDupSubFilter] = useState<DuplicateSubFilter>('all');
  const [dismissedDupPairs, setDismissedDupPairs] = useState<Set<string>>(() =>
    loadDismissedDuplicatePairs()
  );
  const [sortBy, setSortBy] = useState<'ovr' | 'name' | 'recent'>('ovr');
  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [scanningAll, setScanningAll] = useState(false);
  const [scanProgress, setScanProgress] = useState<{ done: number; total: number } | null>(null);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const [dropProgress, setDropProgress] = useState<{ done: number; total: number } | null>(null);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedCardIds, setSelectedCardIds] = useState<Set<string>>(new Set());
  const [targetPosition, setTargetPosition] = useState<Position>('ST');
  const [bulkProcessing, setBulkProcessing] = useState(false);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false);
  const [localPreviewOpen, setLocalPreviewOpen] = useState(false);
  const [localPreviewBusy, setLocalPreviewBusy] = useState(false);
  const [confirmDeleteAllLocal, setConfirmDeleteAllLocal] = useState(false);
  const [editingNameCardId, setEditingNameCardId] = useState<string | null>(null);
  const [editingNameValue, setEditingNameValue] = useState('');
  const [savingNameId, setSavingNameId] = useState<string | null>(null);
  const CARDS_PAGE_SIZE = 60;
  const [visibleCount, setVisibleCount] = useState<number>(CARDS_PAGE_SIZE);

  useEffect(() => {
    setVisibleCount(CARDS_PAGE_SIZE);
  }, [filter, dupSubFilter, search, sortBy]);

  useEffect(() => {
    if (localPreviewOpen && localOnlyCards.length === 0) {
      setLocalPreviewOpen(false);
      setConfirmDeleteAllLocal(false);
    }
  }, [localPreviewOpen, localOnlyCards.length]);

  const startEditingName = (card: PlayerCard) => {
    if (!canManageCards || selectionMode) return;
    setEditingNameCardId(card.id);
    setEditingNameValue(card.cardLabel || card.name);
  };

  const cancelEditingName = () => {
    setEditingNameCardId(null);
    setEditingNameValue('');
  };

  const saveInlineName = async (card: PlayerCard) => {
    if (!canManageCards || savingNameId === card.id) return;
    const trimmed = editingNameValue.trim().slice(0, 80);
    const currentDisplay = (card.cardLabel || card.name).trim();
    if (!trimmed || trimmed === currentDisplay) {
      cancelEditingName();
      return;
    }
    if (!onBulkUpdateCards) {
      cancelEditingName();
      return;
    }
    setSavingNameId(card.id);
    try {
      const updated: PlayerCard = card.cardLabel
        ? { ...card, cardLabel: trimmed === card.name.trim() ? undefined : trimmed }
        : { ...card, name: trimmed };
      await onBulkUpdateCards([updated]);
      setEditingNameCardId(null);
      setEditingNameValue('');
    } finally {
      setSavingNameId(null);
    }
  };

  const customCount = useMemo(() => cards.filter((c) => c.isCustom).length, [cards]);

  const favoriteIdSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);

  const favoriteCount = useMemo(
    () => cards.filter((c) => favoriteIdSet.has(c.id)).length,
    [cards, favoriteIdSet]
  );

  const duplicateAnalysis = useMemo(() => {
    const byName = new Map<string, string[]>();
    const byImage = new Map<string, string[]>();
    const cardNameKeys = new Map<string, string[]>();
    const cardImageKey = new Map<string, string>();

    for (const c of cards) {
      const nameKeys = Array.from(
        new Set([normalizeDuplicateName(c.name), normalizeDuplicateName(c.cardLabel)].filter(Boolean))
      );
      cardNameKeys.set(c.id, nameKeys);
      for (const nk of nameKeys) {
        const list = byName.get(nk);
        if (list) list.push(c.id);
        else byName.set(nk, [c.id]);
      }

      const imgKey = getDuplicateImageKey(c.imageUrl);
      if (imgKey) {
        cardImageKey.set(c.id, imgKey);
        const list = byImage.get(imgKey);
        if (list) list.push(c.id);
        else byImage.set(imgKey, [c.id]);
      }
    }

    const nameDupIds = new Set<string>();
    const imageDupIds = new Set<string>();
    const activeNamePairs: Array<[string, string]> = [];
    const activeImagePairs: Array<[string, string]> = [];
    const matchedNeighbors = new Map<string, Set<string>>();

    const addNeighbor = (a: string, b: string) => {
      let sa = matchedNeighbors.get(a);
      if (!sa) {
        sa = new Set();
        matchedNeighbors.set(a, sa);
      }
      sa.add(b);
      let sb = matchedNeighbors.get(b);
      if (!sb) {
        sb = new Set();
        matchedNeighbors.set(b, sb);
      }
      sb.add(a);
    };

    byName.forEach((ids) => {
      if (ids.length < 2) return;
      for (let i = 0; i < ids.length; i++) {
        for (let j = i + 1; j < ids.length; j++) {
          const a = ids[i];
          const b = ids[j];
          if (a === b) continue;
          if (dismissedDupPairs.has(makeDuplicatePairKey(a, b))) continue;
          nameDupIds.add(a);
          nameDupIds.add(b);
          activeNamePairs.push([a, b]);
          addNeighbor(a, b);
        }
      }
    });

    byImage.forEach((ids) => {
      if (ids.length < 2) return;
      for (let i = 0; i < ids.length; i++) {
        for (let j = i + 1; j < ids.length; j++) {
          const a = ids[i];
          const b = ids[j];
          if (a === b) continue;
          if (dismissedDupPairs.has(makeDuplicatePairKey(a, b))) continue;
          imageDupIds.add(a);
          imageDupIds.add(b);
          activeImagePairs.push([a, b]);
          addNeighbor(a, b);
        }
      }
    });

    const matchTypeById = new Map<string, DuplicateMatchType>();
    let bothCount = 0;
    let nameCount = 0;
    let imageCount = 0;

    for (const c of cards) {
      const hasName = nameDupIds.has(c.id);
      const hasImage = imageDupIds.has(c.id);
      if (hasName && hasImage) {
        matchTypeById.set(c.id, 'both');
        bothCount += 1;
        nameCount += 1;
        imageCount += 1;
      } else if (hasName) {
        matchTypeById.set(c.id, 'name');
        nameCount += 1;
      } else if (hasImage) {
        matchTypeById.set(c.id, 'image');
        imageCount += 1;
      }
    }

    // Union-Find to keep connected duplicate cards grouped side-by-side
    const parent = new Map<string, string>();
    const find = (x: string): string => {
      let cur = x;
      while (parent.get(cur) !== cur) {
        cur = parent.get(cur)!;
      }
      let p = x;
      while (parent.get(p) !== cur) {
        const next = parent.get(p)!;
        parent.set(p, cur);
        p = next;
      }
      return cur;
    };
    const union = (a: string, b: string) => {
      const ra = find(a);
      const rb = find(b);
      if (ra !== rb) parent.set(rb, ra);
    };

    matchTypeById.forEach((_type, id) => parent.set(id, id));
    activeNamePairs.forEach(([a, b]) => union(a, b));
    activeImagePairs.forEach(([a, b]) => union(a, b));

    const groups = new Map<string, PlayerCard[]>();
    for (const c of cards) {
      if (!matchTypeById.has(c.id)) continue;
      const root = find(c.id);
      const g = groups.get(root);
      if (g) g.push(c);
      else groups.set(root, [c]);
    }

    // Extra duplicate copy IDs (keep highest OVR, then oldest createdAt in each group)
    const extraCopyIds = new Set<string>();
    const groupRankById = new Map<string, number>();
    const sortedGroups = Array.from(groups.values()).sort((ga, gb) => {
      const topA = Math.max(...ga.map((x) => x.ovr));
      const topB = Math.max(...gb.map((x) => x.ovr));
      if (topB !== topA) return topB - topA;
      return (ga[0]?.name ?? '').localeCompare(gb[0]?.name ?? '', isAr ? 'ar' : 'en');
    });

    sortedGroups.forEach((members, gIdx) => {
      const ordered = [...members].sort((a, b) => {
        if (b.ovr !== a.ovr) return b.ovr - a.ovr;
        return a.createdAt - b.createdAt;
      });
      ordered.forEach((member, idx) => {
        groupRankById.set(member.id, gIdx);
        if (idx > 0) extraCopyIds.add(member.id);
      });
    });

    return {
      matchTypeById,
      groupRankById,
      extraCopyIds,
      matchedNeighbors,
      totalCount: matchTypeById.size,
      bothCount,
      nameCount,
      imageCount,
      groupCount: sortedGroups.length,
    };
  }, [cards, isAr, dismissedDupPairs]);

  const handleMarkSelectedNotDuplicate = () => {
    if (selectedCards.length === 0) return;
    const ids = selectedCards.map((c) => c.id);
    const next = new Set(dismissedDupPairs);

    if (ids.length === 1) {
      const targetId = ids[0];
      const neighbors = duplicateAnalysis.matchedNeighbors.get(targetId);
      if (neighbors) {
        neighbors.forEach((otherId) => next.add(makeDuplicatePairKey(targetId, otherId)));
      }
    } else {
      for (let i = 0; i < ids.length; i++) {
        for (let j = i + 1; j < ids.length; j++) {
          next.add(makeDuplicatePairKey(ids[i], ids[j]));
        }
      }
    }

    const addedCount = next.size - dismissedDupPairs.size;
    saveDismissedDuplicatePairs(next);
    setDismissedDupPairs(next);
    setSelectedCardIds(new Set());
    setConfirmBulkDelete(false);
    setUploadNotice(
      addedCount > 0
        ? t(
            'تم تأكيد أن الكروت المحددة غير متشابهة وإخراجها من الكروت المكررة.',
            'Selected cards were confirmed as not duplicates and removed from Duplicates.'
          )
        : t(
            'الكروت المحددة ليست متطابقة مع بعضها البعض؛ اختر الكروت المتشابهة معاً لإخراجها من المكررة.',
            'Selected cards do not match each other; select matching cards together to dismiss them.'
          )
    );
  };

  const handleRestoreDismissedDuplicates = () => {
    const empty = new Set<string>();
    saveDismissedDuplicatePairs(empty);
    setDismissedDupPairs(empty);
    setUploadNotice(
      t(
        'تمت إعادة فحص كل الكروت وإظهار المكرر المستبعد سابقاً.',
        'Restored all previously dismissed duplicate pairs.'
      )
    );
  };

  const categoryCounts = useMemo<Record<FilterMode, number>>(() => {
    const counts: Record<FilterMode, number> = {
      ALL: cards.length,
      ST: 0,
      LW: 0,
      RW: 0,
      CAM: 0,
      CM: 0,
      CDM: 0,
      LB: 0,
      RB: 0,
      CB: 0,
      GK: 0,
      LM: 0,
      RM: 0,
      CF: 0,
      FAVORITES: favoriteCount,
      DUPLICATES: duplicateAnalysis.totalCount,
    };
    for (const c of cards) {
      if (c.position === 'LM') {
        counts.LW += 1;
      } else if (c.position === 'RM') {
        counts.RW += 1;
      } else if (c.position === 'CF') {
        counts.ST += 1;
      } else if (c.position in counts) {
        counts[c.position] += 1;
      }
    }
    return counts;
  }, [cards, favoriteCount, duplicateAnalysis.totalCount]);

  const filteredCards = useMemo(() => {
    const normalizeAlif = (str: string) =>
      str.trim().toLowerCase().replace(/[أإآ]/g, 'ا');
    const q = normalizeAlif(search);
    return cards
      .filter((c) => {
        if (filter === 'FAVORITES' && !favoriteIdSet.has(c.id)) return false;
        if (filter === 'DUPLICATES') {
          const match = duplicateAnalysis.matchTypeById.get(c.id);
          if (!match) return false;
          if (dupSubFilter === 'both' && match !== 'both') return false;
          if (dupSubFilter === 'name' && match !== 'name' && match !== 'both') return false;
          if (dupSubFilter === 'image' && match !== 'image' && match !== 'both') return false;
        }
        if (filter !== 'ALL' && filter !== 'FAVORITES' && filter !== 'DUPLICATES') {
          if (filter === 'ST') {
            if (c.position !== 'ST' && c.position !== 'CF') return false;
          } else if (filter === 'LW') {
            if (c.position !== 'LW' && c.position !== 'LM') return false;
          } else if (filter === 'RW') {
            if (c.position !== 'RW' && c.position !== 'RM') return false;
          } else if (c.position !== filter) {
            return false;
          }
        }
        if (!q) return true;
        return (
          normalizeAlif(c.name).includes(q) ||
          (c.cardLabel && normalizeAlif(c.cardLabel).includes(q)) ||
          c.position.toLowerCase().includes(q) ||
          (c.nationality && normalizeAlif(c.nationality).includes(q)) ||
          (c.club && normalizeAlif(c.club).includes(q))
        );
      })
      .sort((a, b) => {
        if (filter === 'DUPLICATES') {
          const ga = duplicateAnalysis.groupRankById.get(a.id) ?? 99999;
          const gb = duplicateAnalysis.groupRankById.get(b.id) ?? 99999;
          if (ga !== gb) return ga - gb;
        }
        if (sortBy === 'ovr') return b.ovr - a.ovr;
        if (sortBy === 'recent') return b.createdAt - a.createdAt;
        return a.name.localeCompare(b.name, isAr ? 'ar' : 'en');
      });
  }, [cards, favoriteIdSet, filter, dupSubFilter, duplicateAnalysis, search, sortBy, isAr]);

  const visibleCards = useMemo(
    () => filteredCards.slice(0, visibleCount),
    [filteredCards, visibleCount]
  );

  const remainingCapacity = Math.max(0, MAX_CARD_LIBRARY_CAPACITY - cards.length);
  const capacityRatio = Math.min(100, Math.round((cards.length / MAX_CARD_LIBRARY_CAPACITY) * 100));

  const handleCancelQuickDrop = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    cancelDropRef.current = true;
  };

  const handleQuickDrop = async (files: FileList | null) => {
    if (!canManageCards || uploading) return;
    if (!files || files.length === 0) return;
    const allImageFiles = Array.from(files).filter((f) => f.type.startsWith('image/'));
    if (allImageFiles.length === 0) return;

    const currentRemaining = Math.max(0, MAX_CARD_LIBRARY_CAPACITY - cards.length);
    if (currentRemaining === 0) {
      setUploadNotice(
        t(
          `وصلت المكتبة إلى الحد الأقصى للسعة (${MAX_CARD_LIBRARY_CAPACITY} كارت). احذف بعض الكروت لإضافة كروت جديدة.`,
          `Library capacity (${MAX_CARD_LIBRARY_CAPACITY} cards) reached. Delete some cards before adding more.`
        )
      );
      return;
    }

    const skippedForCap = Math.max(0, allImageFiles.length - currentRemaining);
    const imageFiles = allImageFiles.slice(0, currentRemaining);

    cancelDropRef.current = false;
    setUploading(true);
    setUploadNotice(null);
    setDropProgress({ done: 0, total: imageFiles.length });

    try {
      const created: PlayerCard[] = [];
      for (let i = 0; i < imageFiles.length; i++) {
        if (cancelDropRef.current) break;

        const file = imageFiles[i];
        const imageUrl = await processUploadedImage(file);
        if (cancelDropRef.current) break;

        const hint = parseCardFilenameHint(file.name);
        const name = hint.name;
        const pos = hint.position ?? 'ST';
        const ovr = hint.ovr ?? 86;
        const stats = generateDefaultStatsForPosition(pos, ovr);

        created.push({
          id: `custom-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
          name,
          ovr,
          position: pos,
          tier: 'gold',
          displayMode: 'full-card',
          imageUrl,
          stats,
          isCustom: true,
          createdAt: Date.now() + i,
        });
        setDropProgress({ done: i + 1, total: imageFiles.length });

        await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
      }

      if (cancelDropRef.current) {
        setUploadNotice(
          t('تم إلغاء عملية إضافة الكروت.', 'Card addition cancelled.')
        );
        return;
      }

      if (created.length > 0) {
        onBatchAddCards(created);
      }

      if (skippedForCap > 0) {
        setUploadNotice(
          t(
            `تمت إضافة ${created.length} كارت، وتجاوز ${skippedForCap} صورة بسبب الوصول لسعة المكتبة (${MAX_CARD_LIBRARY_CAPACITY} كارت).`,
            `Added ${created.length} card(s); skipped ${skippedForCap} image(s) due to the ${MAX_CARD_LIBRARY_CAPACITY}-card library limit.`
          )
        );
      } else if (created.length > 0) {
        setUploadNotice(
          t(
            `تمت إضافة ${created.length} كارت إلى المكتبة بنجاح.`,
            `Added ${created.length} card(s) to the library.`
          )
        );
      }
    } finally {
      cancelDropRef.current = false;
      setUploading(false);
      setDropProgress(null);
    }
  };

  const selectedCards = useMemo(
    () => cards.filter((c) => selectedCardIds.has(c.id)),
    [cards, selectedCardIds]
  );

  const scanCardTargets = async (targets: PlayerCard[], isSelectedScope: boolean) => {
    if (!canManageCards || scanningAll) return;
    if (targets.length === 0) {
      setUploadNotice(
        isSelectedScope
          ? t(
              'الكروت المحددة لا تحتوي على صور لقراءة طاقاتها.',
              'None of the selected cards have images to scan.'
            )
          : t('لا توجد كروت تحتوي على صور لقراءة طاقاتها.', 'No cards with images found to scan.')
      );
      return;
    }

    cancelScanRef.current = false;
    setScanningAll(true);
    setUploadNotice(null);
    setScanProgress({ done: 0, total: targets.length });

    let totalUpdated = 0;
    let pendingFlush: PlayerCard[] = [];
    let failedCount = 0;
    let lastErrorMsg = '';
    let quotaHit = false;
    let doneCount = 0;
    let nextIdx = 0;

    const flushPending = async () => {
      if (pendingFlush.length === 0 || !onBulkUpdateCards) {
        pendingFlush = [];
        return;
      }
      const batch = pendingFlush;
      pendingFlush = [];
      await onBulkUpdateCards(batch);
    };

    const runWorker = async () => {
      while (true) {
        if (cancelScanRef.current || quotaHit) break;
        const idx = nextIdx;
        nextIdx += 1;
        if (idx >= targets.length) break;

        const card = targets[idx];
        try {
          const extracted = await extractCardDetailsFromImage(card.imageUrl!);
          const cleanName = extracted.name?.trim();
          const validName =
            cleanName && !/^(unknown|player|n\/a|none|غير معروف|لاعب)$/i.test(cleanName)
              ? cleanName
              : card.name;
          const shouldClearLabel =
            Boolean(card.cardLabel) &&
            card.cardLabel?.trim() === card.name.trim() &&
            validName !== card.name;

          pendingFlush.push({
            ...card,
            name: validName,
            ...(shouldClearLabel ? { cardLabel: undefined } : {}),
            ovr: extracted.ovr,
            position: extracted.position,
            tier: extracted.tier || card.tier,
            club: extracted.club ?? card.club,
            nationality: extracted.nationality ?? card.nationality,
            stats: extracted.stats,
          });
          totalUpdated += 1;

          if (pendingFlush.length >= 4) {
            await flushPending();
          }
        } catch (err: unknown) {
          failedCount += 1;
          if (err instanceof Error && err.message) {
            lastErrorMsg = err.message;
          }
          if (err instanceof CardVisionError && err.code === 'QUOTA_EXCEEDED') {
            quotaHit = true;
          }
        } finally {
          doneCount += 1;
          setScanProgress({ done: Math.min(doneCount, targets.length), total: targets.length });
        }
      }
    };

    try {
      const workerCount = Math.min(2, targets.length);
      await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
      await flushPending();

      if (cancelScanRef.current) {
        setUploadNotice(
          totalUpdated > 0
            ? t(
                `تم إيقاف القراءة وحفظ طاقات ${totalUpdated} كارت تمت قراءتها.`,
                `Scanning stopped; saved ${totalUpdated} scanned card(s).`
              )
            : t('تم إيقاف قراءة الكروت.', 'Card scanning stopped.')
        );
      } else if (totalUpdated > 0 && failedCount === 0) {
        setUploadNotice(
          isSelectedScope
            ? t(
                `تمت قراءة وتحديث طاقات وبيانات ${totalUpdated} كارت محدد بنجاح.`,
                `Successfully scanned and updated ${totalUpdated} selected card(s).`
              )
            : t(
                `تمت قراءة وتحديث طاقات وبيانات ${totalUpdated} كارت بنجاح من صور الكروت.`,
                `Successfully scanned and updated ${totalUpdated} card(s) from images.`
              )
        );
      } else if (totalUpdated > 0 && failedCount > 0) {
        setUploadNotice(
          t(
            `تم تحديث ${totalUpdated} كارت، وتعذر قراءة ${failedCount} كارت${lastErrorMsg ? ` (${lastErrorMsg})` : ''}.`,
            `Updated ${totalUpdated} card(s); failed to scan ${failedCount}${lastErrorMsg ? ` (${lastErrorMsg})` : ''}.`
          )
        );
      } else {
        setUploadNotice(
          lastErrorMsg ||
            t('تعذر قراءة الطاقات من صور الكروت حالياً.', 'Unable to read stats from card images right now.')
        );
      }
    } finally {
      cancelScanRef.current = false;
      setScanningAll(false);
      setScanProgress(null);
    }
  };

  const handleScanAllCards = async () => {
    const targets = cards.filter((c) => Boolean(c.imageUrl));
    await scanCardTargets(targets, false);
  };

  const handleScanSelectedCards = async () => {
    const targets = selectedCards.filter((c) => Boolean(c.imageUrl));
    await scanCardTargets(targets, true);
  };

  const toggleSelectionMode = () => {
    setSelectionMode((prev) => {
      if (prev) {
        setSelectedCardIds(new Set());
        setConfirmBulkDelete(false);
      }
      return !prev;
    });
  };

  const toggleCardSelection = (cardId: string) => {
    setConfirmBulkDelete(false);
    setSelectedCardIds((prev) => {
      const next = new Set(prev);
      if (next.has(cardId)) next.delete(cardId);
      else next.add(cardId);
      return next;
    });
  };

  const handleSelectAllFiltered = () => {
    setConfirmBulkDelete(false);
    setSelectedCardIds((prev) => {
      const next = new Set(prev);
      filteredCards.forEach((c) => next.add(c.id));
      return next;
    });
  };

  const handleClearSelection = () => {
    setConfirmBulkDelete(false);
    setSelectedCardIds(new Set());
  };

  const handleBulkAssignPosition = async () => {
    if (!canManageCards || selectedCards.length === 0 || !onBulkUpdateCards || bulkProcessing) {
      return;
    }
    setBulkProcessing(true);
    setUploadNotice(null);
    try {
      const updated = selectedCards.map((card) => ({
        ...card,
        position: targetPosition,
      }));
      await onBulkUpdateCards(updated);
      setUploadNotice(
        t(
          `تم تعيين مركز ${POSITION_LABELS_AR[targetPosition]} (${targetPosition}) لعدد ${updated.length} كارت بنجاح.`,
          `Assigned ${POSITION_LABELS_EN[targetPosition]} (${targetPosition}) to ${updated.length} card(s).`
        )
      );
      setSelectedCardIds(new Set());
      setConfirmBulkDelete(false);
    } finally {
      setBulkProcessing(false);
    }
  };

  const handleBulkDelete = async () => {
    if (!canManageCards || selectedCards.length === 0 || !onBulkDeleteCards || bulkProcessing) {
      return;
    }
    setBulkProcessing(true);
    setUploadNotice(null);
    const count = selectedCards.length;
    try {
      await onBulkDeleteCards(selectedCards.map((c) => c.id));
      setSelectedCardIds(new Set());
      setConfirmBulkDelete(false);
      setSelectionMode(false);
      setUploadNotice(t(`تم مسح ${count} كارت بنجاح.`, `Deleted ${count} card(s) successfully.`));
    } finally {
      setBulkProcessing(false);
    }
  };

  const handleDeleteAllCards = async () => {
    if (!canManageCards || cards.length === 0 || !onBulkDeleteCards || bulkProcessing) {
      return;
    }
    setBulkProcessing(true);
    setUploadNotice(null);
    const count = cards.length;
    try {
      await onBulkDeleteCards(cards.map((c) => c.id));
      setSelectedCardIds(new Set());
      setConfirmBulkDelete(false);
      setConfirmDeleteAll(false);
      setSelectionMode(false);
      setUploadNotice(
        t(`تم مسح كل الكروت (${count} كارت) بنجاح.`, `Deleted all ${count} card(s) successfully.`)
      );
    } finally {
      setBulkProcessing(false);
    }
  };

  const handleExportCardsBackup = () => {
    if (cards.length === 0) return;
    try {
      const payload = JSON.stringify({ version: 1, exportedAt: Date.now(), cards }, null, 2);
      const blob = new Blob([payload], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `amr-fc-cards-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch {
      setUploadNotice(t('تعذر تصدير النسخة الاحتياطية.', 'Failed to export backup file.'));
    }
  };

  const handleImportCardsBackup = async (file: File | undefined) => {
    if (!file || !canManageCards) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      const rawList = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === 'object' && Array.isArray((parsed as { cards?: unknown }).cards)
        ? (parsed as { cards: unknown[] }).cards
        : null;

      if (!rawList) {
        setUploadNotice(t('ملف النسخة الاحتياطية غير صالح.', 'Invalid cards backup file.'));
        return;
      }

      const allowedPos: Position[] = [
        'GK', 'CB', 'LB', 'RB', 'CDM', 'CM', 'CAM', 'LM', 'RM', 'LW', 'RW', 'CF', 'ST',
      ];
      const allowedTier: CardTier[] = ['gold', 'icon', 'silver', 'bronze', 'totw', 'toty', 'hero'];
      const existingIds = new Set(cards.map((c) => c.id));
      const imported: PlayerCard[] = [];

      rawList.forEach((entry, idx) => {
        if (!entry || typeof entry !== 'object') return;
        const raw = entry as Partial<PlayerCard>;
        const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 80) : '';
        if (!name) return;
        const pos = allowedPos.includes(raw.position as Position) ? (raw.position as Position) : 'CM';
        const ovr =
          typeof raw.ovr === 'number' && Number.isFinite(raw.ovr)
            ? Math.max(40, Math.min(99, Math.round(raw.ovr)))
            : 85;
        const tier = allowedTier.includes(raw.tier as CardTier) ? (raw.tier as CardTier) : 'gold';
        let id =
          typeof raw.id === 'string' && /^[a-zA-Z0-9_-]{2,128}$/.test(raw.id)
            ? raw.id
            : `custom-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`;
        if (existingIds.has(id)) return;
        existingIds.add(id);

        const defaultStats = generateDefaultStatsForPosition(pos, ovr);
        const s = raw.stats && typeof raw.stats === 'object' ? raw.stats : defaultStats;
        const clampStat = (v: unknown, fb: number) =>
          typeof v === 'number' && Number.isFinite(v) ? Math.max(1, Math.min(99, Math.round(v))) : fb;

        imported.push({
          id,
          name,
          cardLabel: typeof raw.cardLabel === 'string' && raw.cardLabel.trim() ? raw.cardLabel.trim().slice(0, 80) : undefined,
          ovr,
          position: pos,
          tier,
          displayMode: raw.displayMode === 'full-card' ? 'full-card' : 'portrait',
          imageUrl:
            typeof raw.imageUrl === 'string' && raw.imageUrl.length > 0 && raw.imageUrl.length <= 650_000
              ? raw.imageUrl
              : undefined,
          club: typeof raw.club === 'string' && raw.club.trim() ? raw.club.trim().slice(0, 80) : undefined,
          nationality:
            typeof raw.nationality === 'string' && raw.nationality.trim()
              ? raw.nationality.trim().slice(0, 80)
              : undefined,
          stats: {
            pac: clampStat(s.pac, defaultStats.pac),
            sho: clampStat(s.sho, defaultStats.sho),
            pas: clampStat(s.pas, defaultStats.pas),
            dri: clampStat(s.dri, defaultStats.dri),
            def: clampStat(s.def, defaultStats.def),
            phy: clampStat(s.phy, defaultStats.phy),
          },
          isCustom: true,
          createdAt: typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt) ? raw.createdAt : Date.now() + idx,
        });
      });

      if (imported.length === 0) {
        setUploadNotice(
          t(
            'كل الكروت الموجودة في الملف مضافة بالفعل أو الملف فارغ.',
            'All cards in this file are already in your library or the file is empty.'
          )
        );
        return;
      }

      onBatchAddCards(imported);
      setUploadNotice(
        t(
          `تم استرجاع وإضافة ${imported.length} كارت من النسخة الاحتياطية بنجاح.`,
          `Restored ${imported.length} card(s) from backup successfully.`
        )
      );
    } catch {
      setUploadNotice(t('تعذر قراءة ملف النسخة الاحتياطية.', 'Could not read backup file.'));
    }
  };

  const positionOptions = Object.keys(POSITION_LABELS_AR) as Position[];

  const posLabel = (p: Position) => (isAr ? POSITION_LABELS_AR[p] : POSITION_LABELS_EN[p]);

  const filterButtons: {
    id: FilterMode;
    label: string;
    isCode?: boolean;
    title?: string;
  }[] = [
    { id: 'ALL', label: t('الكل', 'All') },
    { id: 'ST', label: 'ST / CF', isCode: true, title: t('مهاجم صريح / مهاجم ثاني', 'Striker / Center Forward') },
    { id: 'LW', label: 'LW / LM', isCode: true, title: t('جناح أيسر / وسط أيسر', 'Left Winger / Left Mid') },
    { id: 'RW', label: 'RW / RM', isCode: true, title: t('جناح أيمن / وسط أيمن', 'Right Winger / Right Mid') },
    { id: 'CAM', label: 'CAM', isCode: true, title: posLabel('CAM') },
    { id: 'CM', label: 'CM', isCode: true, title: posLabel('CM') },
    { id: 'CDM', label: 'CDM', isCode: true, title: posLabel('CDM') },
    { id: 'LB', label: 'LB', isCode: true, title: posLabel('LB') },
    { id: 'RB', label: 'RB', isCode: true, title: posLabel('RB') },
    { id: 'CB', label: 'CB', isCode: true, title: posLabel('CB') },
    { id: 'GK', label: 'GK', isCode: true, title: posLabel('GK') },
    { id: 'FAVORITES', label: t('الكروت المفضلة', 'Favorites') },
    {
      id: 'DUPLICATES',
      label: t('الكروت المكررة', 'Duplicates'),
      title: t(
        'الكروت المتشابهة في الاسم أو الصورة أو كلاهما',
        'Cards matching by name, image, or both'
      ),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header & Direct Upload Zone */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-7 flex flex-col justify-between bg-[#131B24] border border-white/10 rounded-2xl p-6">
          <div>
            <h1 className="text-2xl font-display font-bold text-white">
              {t('مكتبة الكروت', 'Card Library')}
            </h1>
            <p className="text-sm text-slate-400 mt-1.5 leading-relaxed">
              {t(
                'أضف صور كروت فيفا الجاهزة أو صور اللاعبين، عدّل تقييماتهم ومراكزهم، ثم وزّعهم في تشكيلاتك للمنافسة في المحاكاة.',
                'Add FIFA card images or player portraits, edit their ratings and positions, and build your squads for match simulation.'
              )}
            </p>
          </div>

          <div className="mt-5 pt-4 border-t border-white/10 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 tabular-nums">
                <span className="font-semibold text-slate-200">
                  {t('سعة المكتبة:', 'Library Capacity:')}{' '}
                  <span className="font-mono text-emerald-300">
                    {cards.length} / {MAX_CARD_LIBRARY_CAPACITY}
                  </span>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {t('متاح:', 'Available:')} <span className="font-mono">{remainingCapacity}</span>
                </span>
                <span aria-hidden="true">·</span>
                <span>{t('كروت مضافة:', 'Custom Cards:')} {customCount}</span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {cards.length > 0 && (
                  <button
                    type="button"
                    onClick={handleExportCardsBackup}
                    disabled={uploading || scanningAll}
                    title={t('تصدير نسخة احتياطية من الكروت', 'Export cards backup JSON')}
                    className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-[#0B1117] hover:bg-white/10 text-slate-200 border border-white/15 rounded-xl transition-colors whitespace-nowrap disabled:opacity-45 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-sky-400" />
                    <span>{t('نسخة احتياطية', 'Export Backup')}</span>
                  </button>
                )}

                {canManageCards && (
                  <>
                    <button
                      type="button"
                      onClick={() => backupImportRef.current?.click()}
                      disabled={uploading || scanningAll}
                      title={t('استيراد كروت من ملف نسخة احتياطية', 'Import cards from backup JSON')}
                      className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-[#0B1117] hover:bg-white/10 text-slate-200 border border-white/15 rounded-xl transition-colors whitespace-nowrap disabled:opacity-45 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5 text-emerald-400" />
                      <span>{t('استيراد نسخة', 'Import Backup')}</span>
                    </button>
                    <input
                      ref={backupImportRef}
                      type="file"
                      accept="application/json,.json"
                      className="hidden"
                      onChange={(e) => {
                        void handleImportCardsBackup(e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                  </>
                )}

                {canManageCards && cards.length > 0 && onBulkDeleteCards && (
                  !confirmDeleteAll ? (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteAll(true)}
                      disabled={bulkProcessing || uploading || scanningAll}
                      className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/35 rounded-xl transition-colors whitespace-nowrap disabled:opacity-45 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{t('مسح كل الكروت', 'Delete All Cards')}</span>
                    </button>
                  ) : (
                    <div className="flex items-center gap-1.5 bg-rose-500/15 border border-rose-500/40 rounded-xl p-1">
                      <button
                        type="button"
                        onClick={handleDeleteAllCards}
                        disabled={bulkProcessing}
                        className="flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white rounded-lg transition-colors whitespace-nowrap disabled:opacity-50 cursor-pointer"
                      >
                        {bulkProcessing ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {t(`تأكيد مسح الكل (${cards.length})`, `Confirm Clear All (${cards.length})`)}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteAll(false)}
                        disabled={bulkProcessing}
                        className="px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:text-white rounded-lg transition-colors cursor-pointer"
                      >
                        {t('إلغاء', 'Cancel')}
                      </button>
                    </div>
                  )
                )}

                {canManageCards && (
                  <button
                    type="button"
                    onClick={onOpenNewCard}
                    disabled={remainingCapacity === 0}
                    title={
                      remainingCapacity === 0
                        ? t(
                            `تم بلوغ الحد الأقصى (${MAX_CARD_LIBRARY_CAPACITY} كارت)`,
                            `Maximum capacity (${MAX_CARD_LIBRARY_CAPACITY} cards) reached`
                          )
                        : undefined
                    }
                    className="flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl transition-colors whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{t('إضافة وتعديل مفصل', 'Detailed Add / Edit')}</span>
                  </button>
                )}
              </div>
            </div>

            <div className="w-full h-1.5 bg-[#0B1117] rounded-full overflow-hidden border border-white/5">
              <div
                className={`h-full transition-all duration-300 ${
                  capacityRatio >= 100
                    ? 'bg-rose-500'
                    : capacityRatio >= 85
                    ? 'bg-amber-400'
                    : 'bg-emerald-500'
                }`}
                style={{ width: `${capacityRatio}%` }}
              />
            </div>
          </div>
        </div>

        {/* Instant Drag & Drop Box (Owner Only) */}
        {canManageCards ? (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              if (!uploading) setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              if (!uploading) handleQuickDrop(e.dataTransfer.files);
            }}
            onClick={() => {
              if (!uploading) dropInputRef.current?.click();
            }}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (!uploading && (e.key === 'Enter' || e.key === ' ')) {
                e.preventDefault();
                dropInputRef.current?.click();
              }
            }}
            className={`lg:col-span-5 flex flex-col items-center justify-center text-center border border-dashed rounded-2xl p-6 transition-colors ${
              uploading
                ? 'border-emerald-400/70 bg-emerald-500/10 cursor-default'
                : isDragging
                ? 'border-emerald-400 bg-emerald-500/10 cursor-pointer'
                : 'border-white/20 bg-[#131B24]/70 hover:border-emerald-400/60 hover:bg-[#131B24] cursor-pointer'
            }`}
          >
            <div className="w-11 h-11 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center mb-3">
              {uploading ? (
                <Loader2 className="w-5 h-5 text-emerald-400 animate-spin" />
              ) : (
                <Upload className="w-5 h-5 text-emerald-400" />
              )}
            </div>
            <p className="text-sm font-semibold text-white">
              {uploading && dropProgress
                ? t(
                    `جارٍ إضافة الكروت (${dropProgress.done}/${dropProgress.total})...`,
                    `Adding cards (${dropProgress.done}/${dropProgress.total})...`
                  )
                : t(
                    'اسحب صور كروت فيفا وأفلتها هنا مباشرة',
                    'Drag & drop FIFA card images directly here'
                  )}
            </p>
            <p className="text-xs text-slate-400 mt-1">
              {uploading
                ? t(
                    'يتم تجهيز الكروت لإضافتها إلى المكتبة دون قراءة الطاقات',
                    'Preparing cards for the library without scanning stats'
                  )
                : t(
                    'تُضاف الكروت مباشرة دون قراءة الطاقات (يمكنك التعديل لاحقاً)',
                    'Cards are added directly without scanning stats (editable anytime)'
                  )}
            </p>
            {uploading && (
              <button
                type="button"
                onClick={handleCancelQuickDrop}
                className="mt-3.5 inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white rounded-xl transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>{t('إلغاء عملية الإضافة', 'Cancel Adding')}</span>
              </button>
            )}
            <input
              ref={dropInputRef}
              type="file"
              accept="image/*"
              multiple
              disabled={uploading}
              className="hidden"
              onChange={(e) => {
                handleQuickDrop(e.target.files);
                e.target.value = '';
              }}
            />
          </div>
        ) : (
          <div className="lg:col-span-5 flex flex-col items-center justify-center text-center border border-white/10 rounded-2xl p-6 bg-[#131B24]/70">
            <div className="w-11 h-11 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center mb-3">
              <Lock className="w-5 h-5 text-amber-400" />
            </div>
            <p className="text-sm font-semibold text-white">
              {t('إدارة الكروت لمالك النادي فقط', 'Card Management: Owner Only')}
            </p>
            <p className="text-xs text-slate-400 mt-1 leading-relaxed">
              {t(
                'إضافة أو تعديل أو حذف الكروت متاح لمالك النادي فقط. يمكنك تصفح اللاعبين واستخدامهم في التشكيلات والمحاكاة.',
                'Adding, editing, or deleting cards is restricted to the club owner. You can browse players and use them in squads and matches.'
              )}
            </p>
          </div>
        )}
      </div>

      {localOnlyCardCount > 0 && isSignedIn && onPushLocalCards && (
        <div className="bg-amber-500/15 border border-amber-500/35 rounded-xl px-4 py-3 text-xs text-amber-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CloudUpload className="w-4 h-4 text-amber-300 shrink-0" />
            <span>
              {t(
                `يوجد ${localOnlyCardCount} كارت محفوظ على هذا الجهاز ولم يُرفع إلى غرفة النادي (#${activeClubId}) بعد.`,
                `${localOnlyCardCount} card(s) are saved locally on this device and not yet synced to room #${activeClubId}.`
              )}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {localOnlyCards.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setConfirmDeleteAllLocal(false);
                  setLocalPreviewOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#0B1117]/80 hover:bg-[#0B1117] text-amber-100 border border-amber-400/40 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5 text-amber-300" />
                <span>{t('مشاهدة الكروت', 'View Cards')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onPushLocalCards}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <CloudUpload className="w-3.5 h-3.5" />
              <span>{t('رفعها للسحابة الآن', 'Upload to Cloud Now')}</span>
            </button>
          </div>
        </div>
      )}

      {uploadNotice && (
        <div className="bg-amber-500/15 border border-amber-500/30 rounded-xl px-4 py-3 text-xs text-amber-200 flex items-center justify-between gap-3">
          <span>{uploadNotice}</span>
          <button
            type="button"
            onClick={() => setUploadNotice(null)}
            className="text-amber-300 hover:text-white font-semibold whitespace-nowrap"
          >
            {t('إخفاء', 'Dismiss')}
          </button>
        </div>
      )}

      {/* Filter & Search Toolbar */}
      <div className="flex flex-col gap-3 bg-[#131B24] border border-white/10 rounded-2xl p-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#0B1117] rounded-xl">
            {filterButtons.map((btn) => (
              <button
                key={btn.id}
                type="button"
                title={btn.title}
                onClick={() => setFilter(btn.id)}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  filter === btn.id
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-400 hover:text-white hover:bg-white/[0.04]'
                }`}
              >
                {btn.id === 'FAVORITES' && (
                  <Star
                    className={`w-3.5 h-3.5 ${
                      filter === btn.id
                        ? 'text-amber-300 fill-amber-300'
                        : 'text-amber-400 fill-amber-400/80'
                    }`}
                  />
                )}
                {btn.id === 'DUPLICATES' && (
                  <Copy
                    className={`w-3.5 h-3.5 ${
                      filter === btn.id
                        ? 'text-rose-200'
                        : duplicateAnalysis.totalCount > 0
                        ? 'text-rose-400'
                        : 'text-slate-400'
                    }`}
                  />
                )}
                <span
                  dir={btn.isCode ? 'ltr' : undefined}
                  className={btn.isCode ? 'font-mono font-bold' : undefined}
                >
                  {btn.label}
                </span>
                <span
                  className={`px-1.5 py-0.5 text-[10px] font-mono tabular-nums rounded ${
                    filter === btn.id
                      ? 'bg-black/25 text-white'
                      : btn.id === 'DUPLICATES' && duplicateAnalysis.totalCount > 0
                      ? 'bg-rose-500/20 text-rose-200'
                      : 'bg-white/5 text-slate-300'
                  }`}
                >
                  {categoryCounts[btn.id]}
                </span>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 flex-1 sm:flex-initial justify-end">
            {canManageCards && cards.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={toggleSelectionMode}
                  disabled={scanningAll || uploading || bulkProcessing}
                  className={`flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border rounded-xl transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 ${
                    selectionMode
                      ? 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-500'
                      : 'bg-[#0B1117] hover:border-emerald-500/50 text-slate-200 border-white/15'
                  }`}
                >
                  {selectionMode ? (
                    <X className="w-3.5 h-3.5" />
                  ) : (
                    <CheckSquare className="w-3.5 h-3.5 text-emerald-400" />
                  )}
                  <span>
                    {selectionMode ? t('إلغاء التحديد', 'Cancel Selection') : t('تحديد الكروت', 'Select Cards')}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleScanAllCards}
                  disabled={scanningAll || uploading || bulkProcessing}
                  className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border border-amber-500/35 rounded-xl transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
                >
                  {scanningAll ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <ScanText className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {scanningAll && scanProgress
                      ? t(
                          `جارٍ قراءة الكروت (${scanProgress.done}/${scanProgress.total})...`,
                          `Scanning cards (${scanProgress.done}/${scanProgress.total})...`
                        )
                      : t('قراءة طاقات كل الكروت', 'Scan All Card Stats')}
                  </span>
                </button>
              </>
            )}

            <div className="relative flex-1 sm:w-60">
              <Search
                className={`w-4 h-4 text-slate-400 absolute ${
                  isAr ? 'right-3' : 'left-3'
                } top-1/2 -translate-y-1/2 pointer-events-none`}
              />
              <input
                type="text"
                value={search.replace(/[أإآ]/g, 'ا')}
                onChange={(e) => setSearch(e.target.value.replace(/[أإآ]/g, 'ا'))}
                placeholder={t(
                  'ابحث بالاسم او المركز او النادي او الجنسية...',
                  'Search by name, position, club, or nation...'
                )}
                className={`w-full ${
                  isAr
                    ? `pr-9 ${search ? 'pl-8' : 'pl-3'}`
                    : `pl-9 ${search ? 'pr-8' : 'pr-3'}`
                } py-2 text-xs bg-[#0B1117] border border-white/10 rounded-xl text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500`}
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  title={t('مسح البحث', 'Clear search')}
                  aria-label={t('مسح البحث', 'Clear search')}
                  className={`w-5 h-5 rounded-md flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 transition-colors absolute ${
                    isAr ? 'left-2' : 'right-2'
                  } top-1/2 -translate-y-1/2 cursor-pointer`}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'ovr' | 'name' | 'recent')}
              className="px-3 py-2 text-xs bg-[#0B1117] border border-white/10 rounded-xl text-slate-200 focus:outline-none focus:border-emerald-500"
            >
              <option value="ovr">{t('الأعلى تقييماً', 'Highest Rated')}</option>
              <option value="recent">{t('الأحدث إضافة', 'Recently Added')}</option>
              <option value="name">{t('ترتيب أبجدي', 'Alphabetical')}</option>
            </select>
          </div>
        </div>

        {/* Duplicate Sub-filter Strip */}
        {filter === 'DUPLICATES' && (
          <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: t('الكل', 'All'), count: duplicateAnalysis.totalCount },
                  {
                    id: 'both',
                    label: t('الاسم والصورة', 'Name & Image'),
                    count: duplicateAnalysis.bothCount,
                  },
                  {
                    id: 'name',
                    label: t('متشابه بالاسم', 'Same Name'),
                    count: duplicateAnalysis.nameCount,
                  },
                  {
                    id: 'image',
                    label: t('متشابه بالصورة', 'Same Image'),
                    count: duplicateAnalysis.imageCount,
                  },
                ] as { id: DuplicateSubFilter; label: string; count: number }[]
              ).map((sub) => (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => setDupSubFilter(sub.id)}
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                    dupSubFilter === sub.id
                      ? sub.id === 'both'
                        ? 'bg-rose-500/20 border-rose-500/50 text-rose-200'
                        : sub.id === 'name'
                        ? 'bg-amber-500/20 border-amber-500/50 text-amber-200'
                        : sub.id === 'image'
                        ? 'bg-sky-500/20 border-sky-500/50 text-sky-200'
                        : 'bg-emerald-600 border-emerald-500 text-white'
                      : 'bg-[#0B1117] border-white/10 text-slate-400 hover:text-white hover:border-white/25'
                  }`}
                >
                  <span>{sub.label}</span>
                  <span className="px-1.5 py-0.5 text-[10px] font-mono tabular-nums rounded bg-black/25">
                    {sub.count}
                  </span>
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {dismissedDupPairs.size > 0 && (
                <button
                  type="button"
                  onClick={handleRestoreDismissedDuplicates}
                  disabled={bulkProcessing || scanningAll || uploading}
                  title={t(
                    'إعادة عرض الكروت التي تم تأكيد أنها غير متشابهة',
                    'Restore cards previously marked as not duplicates'
                  )}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#0B1117] hover:bg-white/10 text-slate-300 hover:text-white border border-white/15 rounded-lg transition-colors whitespace-nowrap disabled:opacity-45 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-sky-400" />
                  <span>
                    {t(
                      `إعادة عرض المستبعدة (${dismissedDupPairs.size})`,
                      `Restore Dismissed (${dismissedDupPairs.size})`
                    )}
                  </span>
                </button>
              )}

              {canManageCards && duplicateAnalysis.extraCopyIds.size > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const visibleExtraIds = filteredCards
                      .filter((c) => duplicateAnalysis.extraCopyIds.has(c.id))
                      .map((c) => c.id);
                    if (visibleExtraIds.length === 0) return;
                    setSelectionMode(true);
                    setConfirmBulkDelete(false);
                    setSelectedCardIds(new Set(visibleExtraIds));
                  }}
                  disabled={bulkProcessing || scanningAll || uploading}
                  title={t(
                    'تحديد النسخ الزائدة تلقائياً مع الإبقاء على أعلى كارت تقييماً في كل مجموعة',
                    'Automatically select extra copies while keeping the highest-rated card in each group'
                  )}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 border border-rose-500/35 rounded-lg transition-colors whitespace-nowrap disabled:opacity-45 cursor-pointer"
                >
                  <CheckSquare className="w-3.5 h-3.5" />
                  <span>
                    {t(
                      `تحديد النسخ الزائدة (${filteredCards.filter((c) => duplicateAnalysis.extraCopyIds.has(c.id)).length})`,
                      `Select Extra Copies (${filteredCards.filter((c) => duplicateAnalysis.extraCopyIds.has(c.id)).length})`
                    )}
                  </span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Bulk Actions Bar when Selection Mode is Active */}
        {selectionMode && canManageCards && (
          <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-1.5 text-xs font-semibold bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 rounded-lg tabular-nums">
                {t('المحدد:', 'Selected:')} {selectedCards.length}
              </span>
              {filteredCards.length > 0 && (
                <button
                  type="button"
                  onClick={handleSelectAllFiltered}
                  disabled={bulkProcessing}
                  className="px-3 py-1.5 text-xs font-medium bg-[#0B1117] hover:border-white/30 text-slate-200 border border-white/15 rounded-lg transition-colors whitespace-nowrap"
                >
                  {t(`تحديد الكل (${filteredCards.length})`, `Select All (${filteredCards.length})`)}
                </button>
              )}
              {selectedCards.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearSelection}
                  disabled={bulkProcessing}
                  className="px-3 py-1.5 text-xs font-medium bg-[#0B1117] hover:border-white/30 text-slate-400 hover:text-white border border-white/10 rounded-lg transition-colors whitespace-nowrap"
                >
                  {t('تفريغ التحديد', 'Clear Selection')}
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {filter === 'DUPLICATES' && (
                <button
                  type="button"
                  onClick={handleMarkSelectedNotDuplicate}
                  disabled={selectedCards.length === 0 || bulkProcessing || scanningAll}
                  title={t(
                    'تأكيد أن الكروت المحددة غير متشابهة وإخراجها من الكروت المكررة',
                    'Confirm selected cards are not duplicates and remove them from Duplicates'
                  )}
                  className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-sky-500/15 hover:bg-sky-500/25 text-sky-200 border border-sky-500/35 rounded-xl transition-colors whitespace-nowrap disabled:opacity-45 cursor-pointer"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>{t('غير متشابهة (إخراج من المكررة)', 'Not Duplicate (Exclude)')}</span>
                </button>
              )}

              {/* Scan Selected Cards */}
              <button
                type="button"
                onClick={handleScanSelectedCards}
                disabled={selectedCards.length === 0 || scanningAll || uploading || bulkProcessing}
                className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border border-amber-500/35 rounded-xl transition-colors whitespace-nowrap disabled:opacity-45 cursor-pointer"
              >
                {scanningAll ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <ScanText className="w-3.5 h-3.5" />
                )}
                <span>
                  {scanningAll && scanProgress
                    ? t(
                        `جارٍ قراءة المحدد (${scanProgress.done}/${scanProgress.total})...`,
                        `Scanning selected (${scanProgress.done}/${scanProgress.total})...`
                      )
                    : t('قراءة طاقات الكروت المحددة', 'Scan Selected Card Stats')}
                </span>
              </button>

              {scanningAll && (
                <button
                  type="button"
                  onClick={() => {
                    cancelScanRef.current = true;
                  }}
                  className="flex items-center gap-1 px-3 py-2 text-xs font-semibold bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/35 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>{t('إيقاف القراءة', 'Stop Scan')}</span>
                </button>
              )}

              {/* Batch Assign to Position */}
              <div className="flex items-center gap-1.5 bg-[#0B1117] border border-white/15 rounded-xl p-1">
                <select
                  value={targetPosition}
                  onChange={(e) => setTargetPosition(e.target.value as Position)}
                  aria-label={t('اختيار المركز للإضافة الجماعية', 'Choose position for bulk assignment')}
                  className="px-2.5 py-1.5 text-xs bg-transparent text-slate-100 focus:outline-none"
                >
                  {positionOptions.map((pos) => (
                    <option key={pos} value={pos} className="bg-[#0B1117] text-slate-100">
                      {pos} — {posLabel(pos)}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleBulkAssignPosition}
                  disabled={selectedCards.length === 0 || bulkProcessing || scanningAll}
                  className="flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg transition-colors whitespace-nowrap disabled:opacity-45"
                >
                  {bulkProcessing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Check className="w-3.5 h-3.5" />
                  )}
                  <span>{t('إضافة للمركز', 'Assign Position')}</span>
                </button>
              </div>

              {/* Bulk Delete */}
              {!confirmBulkDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmBulkDelete(true)}
                  disabled={selectedCards.length === 0 || bulkProcessing || scanningAll}
                  className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/35 rounded-xl transition-colors whitespace-nowrap disabled:opacity-45"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{t('مسح المحدد', 'Delete Selected')}</span>
                </button>
              ) : (
                <div className="flex items-center gap-1.5 bg-rose-500/15 border border-rose-500/40 rounded-xl p-1">
                  <button
                    type="button"
                    onClick={handleBulkDelete}
                    disabled={bulkProcessing}
                    className="flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
                  >
                    {bulkProcessing ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {t(`تأكيد مسح (${selectedCards.length})`, `Confirm Delete (${selectedCards.length})`)}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmBulkDelete(false)}
                    disabled={bulkProcessing}
                    className="px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:text-white rounded-lg transition-colors"
                  >
                    {t('تراجع', 'Cancel')}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Cards Grid */}
      {filteredCards.length === 0 ? (
        <div className="bg-[#131B24] border border-white/10 rounded-2xl py-12 px-6 text-center space-y-4">
          <p className="text-base font-display font-semibold text-white">
            {cards.length === 0
              ? t('لا توجد كروت ظاهرة حالياً', 'No cards currently visible')
              : filter === 'FAVORITES' && favoriteCount === 0
              ? t('لا توجد كروت مفضلة بعد', 'No favorite cards yet')
              : filter === 'DUPLICATES' && duplicateAnalysis.totalCount === 0
              ? t('لا توجد كروت مكررة حالياً', 'No duplicate cards found')
              : t('لا توجد كروت مطابقة للبحث الحالي', 'No cards match your current search')}
          </p>
          <p className="text-sm text-slate-400 max-w-2xl mx-auto">
            {cards.length === 0
              ? isSignedIn
                ? t(
                    `الغرفة الحالية (#${activeClubId}) لا تحتوي على كروت محفوظة بعد، أو ربما رفعت الكروت بدون تسجيل الدخول من رابط/متصفح آخر.`,
                    `Room #${activeClubId} has no saved cards yet, or your cards were uploaded locally in another browser/URL without signing in.`
                  )
                : t(
                    'إذا كنت قد رفعت كروتك سابقاً باستخدام حساب جوجل أو من رابط مختلف، سجّل الدخول لاستعادتها فوراً. أما الكروت المرفوعة بدون تسجيل الدخول فتُحفظ في ذاكرة نفس المتصفح والرابط فقط.',
                    'If you previously uploaded cards with Google Sync or from another link, sign in to restore them. Cards added without signing in are stored only in that specific browser/URL.'
                  )
              : filter === 'FAVORITES' && favoriteCount === 0
              ? t(
                  'اضغط على زر النجمة الصغير الموجود على أي كارت لإضافته إلى قائمة المفضلة.',
                  'Click the star icon on any card to add it to your favorites.'
                )
              : filter === 'DUPLICATES' && duplicateAnalysis.totalCount === 0
              ? t(
                  'ممتاز! لا توجد كروت متشابهة في الاسم أو الصورة داخل مكتبتك.',
                  'Great! There are no cards with matching names or images in your library.'
                )
              : t('جرّب تغيير الفلتر أو البحث لعرض الكروت المتاحة.', 'Try changing the filter or search query.')}
          </p>

          {cards.length === 0 && (
            <div className="max-w-xl mx-auto pt-2 space-y-3">
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                {!isSignedIn && onSignIn && (
                  <button
                    type="button"
                    onClick={onSignIn}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl transition-colors cursor-pointer"
                  >
                    <LogIn className="w-4 h-4" />
                    <span>{t('تسجيل الدخول بحساب جوجل لاستعادة كروتك', 'Sign in with Google to Restore Cards')}</span>
                  </button>
                )}

                {isSignedIn && onRetryCloudSync && (
                  <button
                    type="button"
                    onClick={onRetryCloudSync}
                    disabled={isSyncingCloud}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-sky-600 hover:bg-sky-500 text-white rounded-xl transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw className={`w-4 h-4 ${isSyncingCloud ? 'animate-spin' : ''}`} />
                    <span>
                      {isSyncingCloud
                        ? t('جارٍ تحميل الكروت من السحابة...', 'Syncing cards from cloud...')
                        : t('إعادة فحص السحابة الآن', 'Refresh Cloud Cards')}
                    </span>
                  </button>
                )}

                {canManageCards && (
                  <button
                    type="button"
                    onClick={() => backupImportRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-[#0B1117] hover:bg-white/10 text-slate-200 border border-white/15 rounded-xl transition-colors cursor-pointer"
                  >
                    <Upload className="w-4 h-4 text-emerald-400" />
                    <span>{t('استيراد نسخة احتياطية (.json)', 'Import Backup (.json)')}</span>
                  </button>
                )}

                {canManageCards && (
                  <button
                    type="button"
                    onClick={onOpenNewCard}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-semibold bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-200 border border-emerald-500/35 rounded-xl transition-colors cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{t('إضافة كارت جديد', 'Add New Card')}</span>
                  </button>
                )}
              </div>

              {isSignedIn && onSwitchClub && ownedClubs.some((c) => c.id !== activeClubId) && (
                <div className="bg-[#0B1117] border border-white/10 rounded-xl p-3 space-y-2">
                  <div className="flex items-center justify-center gap-1.5 text-xs text-slate-300 font-medium">
                    <Cloud className="w-3.5 h-3.5 text-emerald-400" />
                    <span>{t('غرف أخرى تملكها قد تحتوي على كروتك:', 'Other club rooms you own:')}</span>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    {ownedClubs
                      .filter((c) => c.id !== activeClubId)
                      .map((clubItem) => (
                        <button
                          key={clubItem.id}
                          type="button"
                          onClick={() => onSwitchClub(clubItem.id)}
                          className="px-3 py-1.5 text-xs font-medium bg-[#16202C] hover:bg-emerald-600 text-slate-200 hover:text-white border border-white/10 rounded-lg transition-colors cursor-pointer"
                        >
                          {clubItem.name} <span className="font-mono opacity-80">(#{clubItem.id})</span>
                        </button>
                      ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-5">
            {visibleCards.map((card) => {
            const isFav = favoriteIdSet.has(card.id);
            const isSelected = selectionMode && selectedCardIds.has(card.id);
            return (
              <div key={card.id} className="group flex flex-col items-center">
                <div className="relative">
                  <FifaCardView
                    card={card}
                    size="md"
                    selected={isSelected}
                    onClick={
                      selectionMode
                        ? () => toggleCardSelection(card.id)
                        : canManageCards
                        ? () => onEditCard(card)
                        : undefined
                    }
                  />
                  {/* Selection Checkbox Overlay */}
                  {selectionMode && canManageCards && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleCardSelection(card.id);
                      }}
                      title={isSelected ? t('إلغاء تحديد الكارت', 'Deselect card') : t('تحديد الكارت', 'Select card')}
                      aria-label={isSelected ? t('إلغاء تحديد الكارت', 'Deselect card') : t('تحديد الكارت', 'Select card')}
                      aria-pressed={isSelected}
                      className={`absolute top-2 right-2 w-7 h-7 rounded-lg flex items-center justify-center border transition-all ${
                        isSelected
                          ? 'bg-emerald-600 border-emerald-400 text-white shadow-sm'
                          : 'bg-black/80 border-white/25 text-transparent hover:border-emerald-400/70'
                      }`}
                    >
                      <Check className="w-4 h-4" />
                    </button>
                  )}
                  {/* Favorite Star Toggle */}
                  {onToggleFavorite && !selectionMode && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleFavorite(card.id);
                      }}
                      title={isFav ? t('إزالة من المفضلة', 'Remove from favorites') : t('إضافة إلى المفضلة', 'Add to favorites')}
                      aria-label={isFav ? t('إزالة من المفضلة', 'Remove from favorites') : t('إضافة إلى المفضلة', 'Add to favorites')}
                      aria-pressed={isFav}
                      className={`absolute top-2 left-2 w-7 h-7 rounded-lg flex items-center justify-center border transition-all ${
                        isFav
                          ? 'bg-black/85 border-amber-400/60 text-amber-400 opacity-100 shadow-sm'
                          : 'bg-black/70 border-white/15 text-slate-300 hover:text-amber-300 hover:border-amber-400/40 opacity-85 sm:opacity-70 sm:group-hover:opacity-100 focus-visible:opacity-100'
                      }`}
                    >
                      <Star className={`w-3.5 h-3.5 ${isFav ? 'fill-amber-400' : ''}`} />
                    </button>
                  )}
                  {/* Hover/Focus Action Controls (Owner Only) */}
                  {canManageCards && !selectionMode && (
                    <div className="absolute top-2 right-2 flex items-center gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onEditCard(card);
                        }}
                        title={t('تعديل الكارت', 'Edit card')}
                        aria-label={t('تعديل الكارت', 'Edit card')}
                        className="w-7 h-7 rounded-lg bg-black/80 hover:bg-emerald-600 text-white flex items-center justify-center border border-white/15 transition-colors"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteCard(card.id);
                        }}
                        title={t('حذف الكارت', 'Delete card')}
                        aria-label={t('حذف الكارت', 'Delete card')}
                        className="w-7 h-7 rounded-lg bg-black/80 hover:bg-rose-600 text-white flex items-center justify-center border border-white/15 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Registered Name & Summary Below Each Card */}
                <div
                  onClick={
                    selectionMode ? () => toggleCardSelection(card.id) : undefined
                  }
                  role={selectionMode ? 'button' : undefined}
                  tabIndex={selectionMode ? 0 : undefined}
                  onKeyDown={
                    selectionMode
                      ? (e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            toggleCardSelection(card.id);
                          }
                        }
                      : undefined
                  }
                  className={`w-[164px] mt-2 px-2.5 py-2 bg-[#131B24] border rounded-xl text-center transition-colors ${
                    isSelected
                      ? 'border-emerald-400/70 bg-emerald-500/10'
                      : 'border-white/10'
                  } ${
                    selectionMode
                      ? 'hover:border-emerald-500/40 cursor-pointer'
                      : canManageCards
                      ? 'hover:border-emerald-500/35'
                      : ''
                  }`}
                >
                  {!selectionMode && editingNameCardId === card.id ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        saveInlineName(card);
                      }}
                      className="flex items-center gap-1"
                    >
                      <input
                        type="text"
                        autoFocus
                        maxLength={80}
                        value={editingNameValue}
                        onChange={(e) => setEditingNameValue(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') {
                            e.preventDefault();
                            cancelEditingName();
                          }
                        }}
                        aria-label={t('تعديل اسم الكارت', 'Edit card name')}
                        className="flex-1 min-w-0 px-1.5 py-1 text-xs font-display font-bold bg-[#0B1117] border border-emerald-500 rounded-lg text-white text-center focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={savingNameId === card.id}
                        title={t('حفظ الاسم', 'Save name')}
                        aria-label={t('حفظ الاسم', 'Save name')}
                        className="w-6 h-6 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white flex items-center justify-center shrink-0 transition-colors disabled:opacity-50"
                      >
                        {savingNameId === card.id ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Check className="w-3 h-3" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={cancelEditingName}
                        disabled={savingNameId === card.id}
                        title={t('إلغاء', 'Cancel')}
                        aria-label={t('إلغاء تعديل الاسم', 'Cancel name edit')}
                        className="w-6 h-6 rounded-lg bg-white/5 hover:bg-white/15 text-slate-300 flex items-center justify-center shrink-0 transition-colors"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </form>
                  ) : canManageCards && !selectionMode ? (
                    <button
                      type="button"
                      onClick={() => startEditingName(card)}
                      title={t('اضغط لتعديل الاسم', 'Click to edit name')}
                      className="group/name w-full flex items-center justify-center gap-1 text-xs font-display font-bold text-white hover:text-emerald-300 transition-colors cursor-pointer"
                    >
                      <span className="truncate">{card.cardLabel || card.name}</span>
                      <Pencil className="w-3 h-3 text-slate-400 group-hover/name:text-emerald-400 shrink-0 transition-colors" />
                    </button>
                  ) : (
                    <div
                      className="text-xs font-display font-bold text-white truncate"
                      title={card.cardLabel || card.name}
                    >
                      {card.cardLabel || card.name}
                    </div>
                  )}

                  {(() => {
                    const typeMeta = getPlayerTypeMeta(card.ovr);
                    return (
                      <div
                        className="mt-0.5 flex items-center justify-center flex-wrap gap-1 text-[10px] text-slate-400"
                        title={`${card.ovr} · ${card.position} · ${isAr ? typeMeta.wordAr : typeMeta.wordEn}`}
                      >
                        <span className="font-mono font-bold text-amber-300 tabular-nums">
                          {card.ovr}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono font-semibold text-slate-300">
                          {card.position}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className={`font-sans font-semibold ${typeMeta.colorClass}`}>
                          {isAr ? typeMeta.wordAr : typeMeta.wordEn}
                        </span>
                      </div>
                    );
                  })()}

                  {(card.nationality || card.club) && (() => {
                    const displayNationality = card.nationality
                      ? card.nationality.replace(/[أإآ]/g, 'ا')
                      : undefined;
                    const displayClub = card.club
                      ? card.club.replace(/[أإآ]/g, 'ا')
                      : undefined;
                    return (
                      <div
                        className="mt-1 pt-1 border-t border-white/5 flex items-center justify-center gap-1 text-[10px] leading-tight"
                        title={[displayNationality, displayClub].filter(Boolean).join(' · ')}
                      >
                        {displayNationality && (
                          <span
                            className="inline-flex items-center gap-1 min-w-0 text-slate-300"
                            title={displayNationality}
                          >
                            <NationFlag nation={displayNationality} size="xs" />
                            <span className="truncate">{displayNationality}</span>
                          </span>
                        )}
                        {displayNationality && displayClub && (
                          <span aria-hidden="true" className="text-slate-500 shrink-0">
                            ·
                          </span>
                        )}
                        {displayClub && (
                          <span
                            className="inline-flex items-center gap-1 min-w-0 text-emerald-300/90"
                            title={displayClub}
                          >
                            <ClubBadge club={displayClub} size="xs" />
                            <span className="truncate">{displayClub}</span>
                          </span>
                        )}
                      </div>
                    );
                  })()}

                  {filter === 'DUPLICATES' && (() => {
                    const matchType = duplicateAnalysis.matchTypeById.get(card.id);
                    if (!matchType) return null;
                    const label =
                      matchType === 'both'
                        ? t('تشابه: الاسم والصورة', 'Match: Name & Image')
                        : matchType === 'name'
                        ? t('تشابه: الاسم', 'Match: Name')
                        : t('تشابه: الصورة', 'Match: Image');
                    const colorClass =
                      matchType === 'both'
                        ? 'text-rose-300 border-rose-500/25 bg-rose-500/10'
                        : matchType === 'name'
                        ? 'text-amber-300 border-amber-500/25 bg-amber-500/10'
                        : 'text-sky-300 border-sky-500/25 bg-sky-500/10';
                    return (
                      <div
                        className={`mt-1.5 px-2 py-0.5 rounded-md border text-[10px] font-semibold truncate ${colorClass}`}
                        title={label}
                      >
                        {label}
                      </div>
                    );
                  })()}
                </div>
              </div>
            );
          })}
          </div>

          {filteredCards.length > visibleCount && (
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setVisibleCount((prev) => prev + CARDS_PAGE_SIZE)}
                className="px-5 py-2.5 text-xs font-bold bg-[#131B24] hover:bg-[#1B2633] border border-white/15 text-white rounded-xl transition-colors cursor-pointer"
              >
                {t(
                  `عرض المزيد (${Math.min(CARDS_PAGE_SIZE, filteredCards.length - visibleCount)} كارت)`,
                  `Show More (${Math.min(CARDS_PAGE_SIZE, filteredCards.length - visibleCount)} more)`
                )}
              </button>
              <button
                type="button"
                onClick={() => setVisibleCount(filteredCards.length)}
                className="px-4 py-2.5 text-xs font-semibold bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 hover:text-white rounded-xl transition-colors cursor-pointer"
              >
                {t(`عرض الكل (${filteredCards.length})`, `Show All (${filteredCards.length})`)}
              </button>
            </div>
          )}
        </>
      )}

      {/* Local Unsynced Cards Preview Modal */}
      {localPreviewOpen && localOnlyCards.length > 0 && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-label={t('معاينة الكروت المحفوظة محلياً', 'Preview Local Unsynced Cards')}
          onClick={() => {
            if (!localPreviewBusy) {
              setLocalPreviewOpen(false);
              setConfirmDeleteAllLocal(false);
            }
          }}
        >
          <div
            className="w-full max-w-4xl max-h-[85vh] bg-[#131B24] border border-white/15 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base sm:text-lg font-display font-bold text-white">
                  {t(
                    `الكروت المحفوظة محلياً (${localOnlyCards.length})`,
                    `Local Unsynced Cards (${localOnlyCards.length})`
                  )}
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  {t(
                    `راجع هذه الكروت قبل رفعها إلى غرفة النادي (#${activeClubId}) أو امسح ما لا تريده منها.`,
                    `Review these cards before uploading them to club room #${activeClubId}, or delete any you don't want.`
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setLocalPreviewOpen(false);
                  setConfirmDeleteAllLocal(false);
                }}
                disabled={localPreviewBusy}
                aria-label={t('إغلاق', 'Close')}
                className="w-8 h-8 rounded-lg bg-white/5 hover:bg-white/15 text-slate-300 hover:text-white flex items-center justify-center transition-colors disabled:opacity-40 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5">
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                {localOnlyCards.map((card) => (
                  <div
                    key={card.id}
                    className="bg-[#0B1117] border border-white/10 rounded-xl p-2.5 flex flex-col items-center gap-2"
                  >
                    <FifaCardView card={card} size="sm" />
                    <div className="w-full text-center">
                      <div
                        className="text-xs font-display font-bold text-white truncate"
                        title={card.cardLabel || card.name}
                      >
                        {card.cardLabel || card.name}
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono tabular-nums mt-0.5">
                        <span className="text-amber-300 font-bold">{card.ovr}</span> · {card.position}
                      </div>
                    </div>

                    {canManageCards && (
                      <div className="w-full flex items-center gap-1.5 pt-1">
                        <button
                          type="button"
                          disabled={localPreviewBusy}
                          onClick={async () => {
                            if (onPushSelectedLocalCards) {
                              setLocalPreviewBusy(true);
                              try {
                                await onPushSelectedLocalCards([card.id]);
                              } finally {
                                setLocalPreviewBusy(false);
                              }
                            } else if (onPushLocalCards) {
                              onPushLocalCards();
                            }
                          }}
                          className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-semibold bg-emerald-600/20 hover:bg-emerald-600 text-emerald-200 hover:text-white border border-emerald-500/35 rounded-lg transition-colors disabled:opacity-45 cursor-pointer"
                        >
                          <CloudUpload className="w-3 h-3" />
                          <span>{t('رفع', 'Upload')}</span>
                        </button>
                        <button
                          type="button"
                          disabled={localPreviewBusy}
                          onClick={async () => {
                            setLocalPreviewBusy(true);
                            try {
                              await Promise.resolve(onDeleteCard(card.id));
                            } finally {
                              setLocalPreviewBusy(false);
                            }
                          }}
                          title={t('مسح الكارت', 'Delete card')}
                          aria-label={t('مسح الكارت', 'Delete card')}
                          className="inline-flex items-center justify-center px-2 py-1.5 text-[11px] font-semibold bg-rose-500/15 hover:bg-rose-600 text-rose-300 hover:text-white border border-rose-500/35 rounded-lg transition-colors disabled:opacity-45 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-white/10 bg-[#0B1117]/60 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                {canManageCards && (
                  !confirmDeleteAllLocal ? (
                    <button
                      type="button"
                      disabled={localPreviewBusy}
                      onClick={() => setConfirmDeleteAllLocal(true)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/35 rounded-xl transition-colors disabled:opacity-45 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{t('مسح كل هذه الكروت', 'Delete All These Cards')}</span>
                    </button>
                  ) : (
                    <div className="flex items-center gap-1.5 bg-rose-500/15 border border-rose-500/40 rounded-xl p-1">
                      <button
                        type="button"
                        disabled={localPreviewBusy}
                        onClick={async () => {
                          setLocalPreviewBusy(true);
                          try {
                            const ids = localOnlyCards.map((c) => c.id);
                            if (onBulkDeleteCards) {
                              await onBulkDeleteCards(ids);
                            } else {
                              ids.forEach((id) => onDeleteCard(id));
                            }
                            setConfirmDeleteAllLocal(false);
                            setLocalPreviewOpen(false);
                          } finally {
                            setLocalPreviewBusy(false);
                          }
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white rounded-lg transition-colors disabled:opacity-50 cursor-pointer"
                      >
                        {localPreviewBusy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {t(
                            `تأكيد مسح (${localOnlyCards.length})`,
                            `Confirm Delete (${localOnlyCards.length})`
                          )}
                        </span>
                      </button>
                      <button
                        type="button"
                        disabled={localPreviewBusy}
                        onClick={() => setConfirmDeleteAllLocal(false)}
                        className="px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:text-white rounded-lg transition-colors cursor-pointer"
                      >
                        {t('إلغاء', 'Cancel')}
                      </button>
                    </div>
                  )
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={localPreviewBusy}
                  onClick={() => {
                    setLocalPreviewOpen(false);
                    setConfirmDeleteAllLocal(false);
                  }}
                  className="px-4 py-2 text-xs font-semibold bg-white/5 hover:bg-white/10 text-slate-200 border border-white/10 rounded-xl transition-colors disabled:opacity-45 cursor-pointer"
                >
                  {t('إغلاق', 'Close')}
                </button>
                {canManageCards && (
                  <button
                    type="button"
                    disabled={localPreviewBusy}
                    onClick={async () => {
                      setLocalPreviewBusy(true);
                      try {
                        if (onPushSelectedLocalCards) {
                          await onPushSelectedLocalCards(localOnlyCards.map((c) => c.id));
                        } else if (onPushLocalCards) {
                          onPushLocalCards();
                        }
                        setLocalPreviewOpen(false);
                      } finally {
                        setLocalPreviewBusy(false);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-xl transition-colors disabled:opacity-45 cursor-pointer"
                  >
                    {localPreviewBusy ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <CloudUpload className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {t(
                        `رفع الكل لغرفة النادي (${localOnlyCards.length})`,
                        `Upload All to Club Room (${localOnlyCards.length})`
                      )}
                    </span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
