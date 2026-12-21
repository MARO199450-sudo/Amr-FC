import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  ChevronDown,
  Copy,
  Dices,
  Download,
  Eraser,
  Image as ImageIcon,
  Loader2,
  Lock,
  Plus,
  Save,
  Search,
  Shield,
  Swords,
  Trash2,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import {
  CLUB_CATALOG,
  findExactClubInfo,
  getClubInfo,
} from '../data/clubs';
import {
  FORMATION_FAMILIES,
  FORMATION_LIST,
  getFormationDef,
  POSITION_GROUPS,
  POSITION_LABELS_AR,
  TACTICAL_STYLE_INFO,
} from '../data/formations';
import { STADIUM_PITCH_IMAGE } from '../data/starterData';
import { ClubBadge } from './ClubBadge';
import { NationFlag } from './NationFlag';
import {
  FormationFamily,
  FormationId,
  PlayerCard,
  PositionGroup,
  Squad,
  TacticalStyle,
} from '../types/fifa';
import {
  calculateSquadMetrics,
  getEffectiveOvr,
  getPositionFit,
} from '../utils/chemistry';
import {
  FORMATION_EN,
  FORMATION_FAMILY_EN,
  POSITION_LABELS_EN,
  TACTICAL_STYLE_EN,
  useLanguage,
} from '../utils/i18n';
import { FifaCardView } from './FifaCardView';
import {
  deriveClubMonogram,
  loadSquadBranding,
  renderSquadToImageDataUrl,
  saveSquadBranding,
  SquadClubBranding,
  SquadExportTheme,
} from '../utils/squadImageExport';

interface SquadBuilderProps {
  cards: PlayerCard[];
  squads: Squad[];
  activeSquadId: string;
  clubBrandName?: string;
  onSelectSquad: (squadId: string) => void;
  onUpdateSquad: (squad: Squad) => void;
  onCreateSquad: (customName?: string) => void;
  onDuplicateSquad: (squad: Squad) => void;
  onDeleteSquad: (squadId: string) => void;
  onOpenNewCard: () => void;
  canManageCards?: boolean;
  onSaveChanges: () => void;
  saveStatus: 'idle' | 'dirty' | 'saving' | 'saved';
  onSimulateSquadMatch?: (squadId: string) => void;
}

const TEAM_COLORS = [
  '#10B981',
  '#3B82F6',
  '#EF4444',
  '#F59E0B',
  '#8B5CF6',
  '#EC4899',
];

type ActiveTarget =
  | { type: 'starter'; slotIndex: number }
  | { type: 'bench'; benchIndex: number }
  | null;

export const SquadBuilder: React.FC<SquadBuilderProps> = ({
  cards,
  squads,
  activeSquadId,
  clubBrandName,
  onSelectSquad,
  onUpdateSquad,
  onCreateSquad,
  onDuplicateSquad,
  onDeleteSquad,
  onSaveChanges,
  saveStatus,
  onSimulateSquadMatch,
}) => {
  const { lang, isAr, dir, t } = useLanguage();
  const activeSquad =
    squads.find((s) => s.id === activeSquadId) ?? squads[0];
  const resolvedBrandFallback = clubBrandName?.trim() || 'Amr Stadium';

  const [creatingTeam, setCreatingTeam] = useState(false);
  const [newTeamName, setNewTeamName] = useState('');
  const [selectedTarget, setSelectedTarget] = useState<ActiveTarget>({
    type: 'starter',
    slotIndex: 9,
  });
  const [assignmentNotice, setAssignmentNotice] = useState<string | null>(null);
  const [slotPickerIndex, setSlotPickerIndex] = useState<number | null>(null);
  const [slotPickerSearch, setSlotPickerSearch] = useState('');
  const [slotPickerScope, setSlotPickerScope] = useState<'exact' | 'all'>('exact');
  const [benchPickerIndex, setBenchPickerIndex] = useState<number | null>(null);
  const [benchPickerSearch, setBenchPickerSearch] = useState('');
  const [benchPickerGroup, setBenchPickerGroup] = useState<'ALL' | PositionGroup>('ALL');
  const [formationFamilyFilter, setFormationFamilyFilter] = useState<'ALL' | FormationFamily>('ALL');
  const [dragPayload, setDragPayload] = useState<
    | { source: 'library'; cardId: string }
    | { source: 'starter'; slotIndex: number; cardId: string }
    | { source: 'bench'; benchIndex: number; cardId: string }
    | null
  >(null);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [exportIncludeBench, setExportIncludeBench] = useState(true);
  const [exportShowPlayerBadges, setExportShowPlayerBadges] = useState(true);
  const [exportBranding, setExportBranding] = useState<SquadClubBranding>(() =>
    loadSquadBranding(activeSquad.id, resolvedBrandFallback)
  );
  const [clubPickerOpen, setClubPickerOpen] = useState(false);
  const [clubSearch, setClubSearch] = useState('');
  const [exportDimensions, setExportDimensions] = useState({ width: 1600, height: 1568 });
  const [exportDataUrl, setExportDataUrl] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [isDownloadingJpg, setIsDownloadingJpg] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportCopied, setExportCopied] = useState(false);
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const exportRenderSeqRef = useRef(0);

  useEffect(() => {
    setExportBranding(loadSquadBranding(activeSquad.id, resolvedBrandFallback));
  }, [activeSquad.id, resolvedBrandFallback]);

  useEffect(() => {
    if (!exportModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (clubPickerOpen) {
          setClubPickerOpen(false);
        } else {
          setExportModalOpen(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [exportModalOpen, clubPickerOpen]);

  const cardsById = useMemo(() => {
    const map = new Map<string, PlayerCard>();
    cards.forEach((c) => map.set(c.id, c));
    return map;
  }, [cards]);

  const metrics = useMemo(
    () => calculateSquadMetrics(activeSquad, cardsById),
    [activeSquad, cardsById]
  );

  const formation = getFormationDef(activeSquad.formation);

  const visibleQuickFormations = useMemo(() => {
    if (formationFamilyFilter === 'ALL') return FORMATION_LIST;
    return FORMATION_LIST.filter((f) => f.family === formationFamilyFilter);
  }, [formationFamilyFilter]);

  const usedCardIds = useMemo(() => {
    const set = new Set<string>();
    activeSquad.starters.forEach((id) => id && set.add(id));
    activeSquad.bench.forEach((id) => id && set.add(id));
    return set;
  }, [activeSquad]);

  const usedInOtherSquads = useMemo(() => {
    const map = new Map<string, Squad>();
    for (const sq of squads) {
      if (sq.id === activeSquad.id) continue;
      for (const id of sq.starters) {
        if (id && !map.has(id)) map.set(id, sq);
      }
      for (const id of sq.bench) {
        if (id && !map.has(id)) map.set(id, sq);
      }
    }
    return map;
  }, [squads, activeSquad.id]);

  const assignCardToTarget = (cardId: string, target: ActiveTarget) => {
    if (!target) return;
    const otherSquad = usedInOtherSquads.get(cardId);
    if (otherSquad) {
      const cardName = cardsById.get(cardId)?.name ?? t('هذا اللاعب', 'This player');
      setAssignmentNotice(
        t(
          `اللاعب «${cardName}» مضاف بالفعل في تشكيلة «${otherSquad.name}» ولا يمكن تكراره.`,
          `"${cardName}" is already assigned to "${otherSquad.name}" and cannot be duplicated.`
        )
      );
      return;
    }
    setAssignmentNotice(null);

    const nextStarters = Array.from(
      { length: 11 },
      (_, idx) => activeSquad.starters?.[idx] ?? null
    );
    const nextBench = Array.from(
      { length: 7 },
      (_, idx) => activeSquad.bench?.[idx] ?? null
    );

    // If card is already in starters/bench, vacate its old slot (swap if target occupied)
    const oldStarterIdx = nextStarters.indexOf(cardId);
    const oldBenchIdx = nextBench.indexOf(cardId);

    const displacedCardId =
      target.type === 'starter'
        ? nextStarters[target.slotIndex]
        : nextBench[target.benchIndex];

    if (oldStarterIdx !== -1) {
      nextStarters[oldStarterIdx] = displacedCardId ?? null;
    } else if (oldBenchIdx !== -1) {
      nextBench[oldBenchIdx] = displacedCardId ?? null;
    }

    if (target.type === 'starter') {
      nextStarters[target.slotIndex] = cardId;
    } else {
      nextBench[target.benchIndex] = cardId;
    }

    onUpdateSquad({
      ...activeSquad,
      starters: nextStarters,
      bench: nextBench,
      updatedAt: Date.now(),
    });
  };

  const handleDropOnStarter = (targetSlotIdx: number) => {
    if (!dragPayload) return;
    if (dragPayload.source === 'starter' && dragPayload.slotIndex === targetSlotIdx) {
      setDragPayload(null);
      return;
    }
    assignCardToTarget(dragPayload.cardId, {
      type: 'starter',
      slotIndex: targetSlotIdx,
    });
    setSelectedTarget({ type: 'starter', slotIndex: targetSlotIdx });
    setDragPayload(null);
  };

  const handleDropOnBench = (targetBenchIdx: number) => {
    if (!dragPayload) return;
    assignCardToTarget(dragPayload.cardId, {
      type: 'bench',
      benchIndex: targetBenchIdx,
    });
    setSelectedTarget({ type: 'bench', benchIndex: targetBenchIdx });
    setDragPayload(null);
  };

  const handleClearSlot = (target: NonNullable<ActiveTarget>) => {
    if (target.type === 'starter') {
      const next = [...activeSquad.starters];
      next[target.slotIndex] = null;
      onUpdateSquad({ ...activeSquad, starters: next, updatedAt: Date.now() });
    } else {
      const next = [...activeSquad.bench];
      next[target.benchIndex] = null;
      onUpdateSquad({ ...activeSquad, bench: next, updatedAt: Date.now() });
    }
  };

  const shuffleArray = <T,>(items: T[]): T[] => {
    const arr = [...items];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  };

  const handleLuckyFillSquad = () => {
    const available = shuffleArray(
      cards.filter((c) => !usedInOtherSquads.has(c.id))
    );
    if (available.length === 0) {
      setAssignmentNotice(
        t(
          'جميع اللاعبين مضافون بالفعل في تشكيلات أخرى.',
          'All players are already assigned to other squads.'
        )
      );
      return;
    }
    setAssignmentNotice(null);

    const taken = new Set<string>();
    const nextStarters: (string | null)[] = Array(11).fill(null);
    const slotOrder = shuffleArray(formation.slots.map((slot, idx) => ({ slot, idx })));

    // Pass 1: random exact position match for each slot
    for (const { slot, idx } of slotOrder) {
      const exactMatch = available.find(
        (c) => !taken.has(c.id) && c.position === slot.role
      );
      if (exactMatch) {
        nextStarters[idx] = exactMatch.id;
        taken.add(exactMatch.id);
      }
    }

    // Pass 2: random close-fit position match for remaining empty slots
    for (const { slot, idx } of slotOrder) {
      if (nextStarters[idx]) continue;
      const closeMatch = available.find(
        (c) => !taken.has(c.id) && getPositionFit(c.position, slot.role) === 'close'
      );
      if (closeMatch) {
        nextStarters[idx] = closeMatch.id;
        taken.add(closeMatch.id);
      }
    }

    // Pass 3: any remaining available player (prefer non-GK for outfield slots)
    for (const { slot, idx } of slotOrder) {
      if (nextStarters[idx]) continue;
      const fallback =
        available.find(
          (c) =>
            !taken.has(c.id) &&
            (slot.role === 'GK' ? c.position === 'GK' : c.position !== 'GK')
        ) ?? available.find((c) => !taken.has(c.id));
      if (fallback) {
        nextStarters[idx] = fallback.id;
        taken.add(fallback.id);
      }
    }

    // Bench (7 slots): balanced random picks by group (GK, DEF, MID, ATT), then remaining
    const benchRoles: PositionGroup[] = ['GK', 'DEF', 'DEF', 'MID', 'MID', 'ATT', 'ATT'];
    const nextBench: (string | null)[] = Array(7).fill(null);

    benchRoles.forEach((group, bIdx) => {
      const match = available.find(
        (c) => !taken.has(c.id) && POSITION_GROUPS[c.position] === group
      );
      if (match) {
        nextBench[bIdx] = match.id;
        taken.add(match.id);
      }
    });

    for (let bIdx = 0; bIdx < 7; bIdx++) {
      if (nextBench[bIdx]) continue;
      const fallback = available.find((c) => !taken.has(c.id));
      if (!fallback) break;
      nextBench[bIdx] = fallback.id;
      taken.add(fallback.id);
    }

    onUpdateSquad({
      ...activeSquad,
      starters: nextStarters,
      bench: nextBench,
      updatedAt: Date.now(),
    });
  };

  const handleClearSquad = () => {
    setAssignmentNotice(null);
    onUpdateSquad({
      ...activeSquad,
      starters: Array(11).fill(null),
      bench: Array(7).fill(null),
      updatedAt: Date.now(),
    });
  };

  const openSlotPicker = (slotIdx: number) => {
    setSelectedTarget({ type: 'starter', slotIndex: slotIdx });
    setSlotPickerIndex(slotIdx);
    setSlotPickerSearch('');
    setSlotPickerScope('exact');
  };

  const slotPickerSlot =
    slotPickerIndex !== null ? formation.slots[slotPickerIndex] : undefined;
  const slotPickerCurrentCardId =
    slotPickerIndex !== null ? activeSquad.starters[slotPickerIndex] : null;
  const slotPickerCurrentCard = slotPickerCurrentCardId
    ? cardsById.get(slotPickerCurrentCardId)
    : undefined;

  const slotPickerExactCount = useMemo(() => {
    if (!slotPickerSlot) return 0;
    return cards.filter((c) => c.position === slotPickerSlot.role).length;
  }, [cards, slotPickerSlot]);

  const slotPickerCards = useMemo(() => {
    if (!slotPickerSlot) return [];
    const q = slotPickerSearch.trim().toLowerCase();
    return cards
      .filter((c) => {
        if (slotPickerScope === 'exact' && c.position !== slotPickerSlot.role) {
          return false;
        }
        if (!q) return true;
        return (
          c.name.toLowerCase().includes(q) ||
          c.position.toLowerCase().includes(q) ||
          (c.club && c.club.toLowerCase().includes(q)) ||
          (c.nationality && c.nationality.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => {
        const aLocked = usedInOtherSquads.has(a.id) ? 1 : 0;
        const bLocked = usedInOtherSquads.has(b.id) ? 1 : 0;
        if (aLocked !== bLocked) return aLocked - bLocked;

        const aExact = a.position === slotPickerSlot.role ? 1 : 0;
        const bExact = b.position === slotPickerSlot.role ? 1 : 0;
        if (aExact !== bExact) return bExact - aExact;

        return (
          getEffectiveOvr(b, slotPickerSlot.role) -
          getEffectiveOvr(a, slotPickerSlot.role)
        );
      });
  }, [cards, slotPickerSlot, slotPickerSearch, slotPickerScope, usedInOtherSquads]);

  const slotLuckyPool = useMemo(() => {
    if (!slotPickerSlot) return [];
    const exactAvailable = cards.filter(
      (c) =>
        c.position === slotPickerSlot.role &&
        !usedInOtherSquads.has(c.id) &&
        c.id !== slotPickerCurrentCardId
    );
    const unplaced = exactAvailable.filter((c) => !usedCardIds.has(c.id));
    return unplaced.length > 0 ? unplaced : exactAvailable;
  }, [cards, slotPickerSlot, usedInOtherSquads, usedCardIds, slotPickerCurrentCardId]);

  const handleLuckyPickForSlot = () => {
    if (slotPickerIndex === null || !slotPickerSlot || slotLuckyPool.length === 0) {
      return;
    }
    const randomCard =
      slotLuckyPool[Math.floor(Math.random() * slotLuckyPool.length)];
    assignCardToTarget(randomCard.id, {
      type: 'starter',
      slotIndex: slotPickerIndex,
    });
    setSlotPickerIndex(null);
  };

  const openBenchPicker = (benchIdx: number) => {
    setSelectedTarget({ type: 'bench', benchIndex: benchIdx });
    setBenchPickerIndex(benchIdx);
    setBenchPickerSearch('');
    setBenchPickerGroup('ALL');
  };

  const benchPickerCurrentCardId =
    benchPickerIndex !== null ? activeSquad.bench?.[benchPickerIndex] ?? null : null;
  const benchPickerCurrentCard = benchPickerCurrentCardId
    ? cardsById.get(benchPickerCurrentCardId)
    : undefined;

  const benchPickerGroupCounts = useMemo(() => {
    const counts: Record<'ALL' | PositionGroup, number> = {
      ALL: cards.length,
      ATT: 0,
      MID: 0,
      DEF: 0,
      GK: 0,
    };
    for (const c of cards) {
      counts[POSITION_GROUPS[c.position]] += 1;
    }
    return counts;
  }, [cards]);

  const benchPickerCards = useMemo(() => {
    if (benchPickerIndex === null) return [];
    const q = benchPickerSearch.trim().toLowerCase();
    return cards
      .filter((c) => {
        if (benchPickerGroup !== 'ALL' && POSITION_GROUPS[c.position] !== benchPickerGroup) {
          return false;
        }
        if (!q) return true;
        return (
          c.name.toLowerCase().includes(q) ||
          c.position.toLowerCase().includes(q) ||
          (c.club && c.club.toLowerCase().includes(q)) ||
          (c.nationality && c.nationality.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => {
        const aLocked = usedInOtherSquads.has(a.id) ? 1 : 0;
        const bLocked = usedInOtherSquads.has(b.id) ? 1 : 0;
        if (aLocked !== bLocked) return aLocked - bLocked;
        return b.ovr - a.ovr;
      });
  }, [cards, benchPickerIndex, benchPickerSearch, benchPickerGroup, usedInOtherSquads]);

  const canCopyImage =
    typeof ClipboardItem !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    Boolean(navigator.clipboard?.write);

  const filteredExportClubs = useMemo(() => {
    const q = clubSearch.trim().toLowerCase();
    if (!q) return CLUB_CATALOG.slice(0, 60);
    return CLUB_CATALOG.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.league.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q)
    ).slice(0, 80);
  }, [clubSearch]);

  const activeClubBadgeName = useMemo(() => {
    if (exportBranding.clubName?.trim()) return exportBranding.clubName.trim();
    return findExactClubInfo(activeSquad.name)?.name ?? '';
  }, [exportBranding.clubName, activeSquad.name]);

  const activeClubPreviewInfo = useMemo(() => {
    if (exportBranding.clubName?.trim()) return getClubInfo(exportBranding.clubName);
    return findExactClubInfo(activeSquad.name);
  }, [exportBranding.clubName, activeSquad.name]);

  const runExportRender = async (
    includeBenchFlag: boolean,
    showBadgesFlag: boolean,
    brandingState: SquadClubBranding
  ) => {
    const seq = ++exportRenderSeqRef.current;
    setIsExporting(true);
    setExportError(null);
    setExportCopied(false);
    try {
      const result = await renderSquadToImageDataUrl({
        squad: activeSquad,
        cardsById,
        lang,
        includeBench: includeBenchFlag,
        showPlayerBadges: showBadgesFlag,
        branding: brandingState,
        format: 'png',
      });
      if (seq !== exportRenderSeqRef.current) return;
      setExportDataUrl(result.dataUrl);
      setExportDimensions({ width: result.width, height: result.height });
    } catch {
      if (seq !== exportRenderSeqRef.current) return;
      setExportError(
        t(
          'تعذر إنشاء صورة التشكيلة. يرجى المحاولة مرة أخرى.',
          'Could not generate the squad image card. Please try again.'
        )
      );
    } finally {
      if (seq === exportRenderSeqRef.current) {
        setIsExporting(false);
      }
    }
  };

  useEffect(() => {
    if (!exportModalOpen) return;
    const timer = window.setTimeout(() => {
      void runExportRender(
        exportIncludeBench,
        exportShowPlayerBadges,
        exportBranding
      );
    }, 120);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exportModalOpen, exportIncludeBench, exportShowPlayerBadges, exportBranding, activeSquad, lang]);

  const updateExportBranding = (patch: Partial<SquadClubBranding>) => {
    setExportBranding((prev) => {
      const next = { ...prev, ...patch };
      saveSquadBranding(activeSquad.id, next);
      return next;
    });
  };

  const handleOpenExportModal = () => {
    setClubPickerOpen(false);
    setClubSearch('');
    setExportDataUrl(null);
    setExportModalOpen(true);
  };

  const handleUploadCustomLogo = (file: File) => {
    if (!file.type.startsWith('image/')) {
      setExportError(
        t('يرجى اختيار ملف صورة صالح للشعار.', 'Please select a valid image file for the club logo.')
      );
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const rawUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!rawUrl) return;
      if (file.type === 'image/svg+xml') {
        updateExportBranding({ customLogoDataUrl: rawUrl });
        return;
      }
      const img = new Image();
      img.onload = () => {
        const maxSide = 256;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const targetW = Math.max(1, Math.round(img.width * scale));
        const targetH = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const c = canvas.getContext('2d');
        if (c) {
          c.drawImage(img, 0, 0, targetW, targetH);
          updateExportBranding({ customLogoDataUrl: canvas.toDataURL('image/png') });
        } else {
          updateExportBranding({ customLogoDataUrl: rawUrl });
        }
      };
      img.onerror = () => updateExportBranding({ customLogoDataUrl: rawUrl });
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  };

  const buildDownloadBaseName = () => {
    const rawName = (activeSquad.name || 'amr-stadium-squad').trim();
    const safeName = rawName.replace(/[^\w\u0600-\u06FF-]+/g, '_') || 'squad';
    return `${safeName}-${activeSquad.formation}`;
  };

  const triggerFileDownload = (dataUrl: string, filename: string) => {
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleDownloadExportedPng = () => {
    if (!exportDataUrl) return;
    triggerFileDownload(exportDataUrl, `${buildDownloadBaseName()}.png`);
  };

  const handleDownloadExportedJpg = async () => {
    setIsDownloadingJpg(true);
    setExportError(null);
    try {
      const result = await renderSquadToImageDataUrl({
        squad: activeSquad,
        cardsById,
        lang,
        includeBench: exportIncludeBench,
        showPlayerBadges: exportShowPlayerBadges,
        branding: exportBranding,
        format: 'jpeg',
      });
      triggerFileDownload(result.dataUrl, `${buildDownloadBaseName()}.jpg`);
    } catch {
      setExportError(
        t(
          'تعذر إنشاء ملف JPG. يرجى المحاولة مرة أخرى.',
          'Could not generate JPG file. Please try again.'
        )
      );
    } finally {
      setIsDownloadingJpg(false);
    }
  };

  const handleCopyExportedImage = async () => {
    if (!exportDataUrl || !canCopyImage) return;
    try {
      const response = await fetch(exportDataUrl);
      const blob = await response.blob();
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      setExportCopied(true);
      window.setTimeout(() => setExportCopied(false), 2000);
    } catch {
      setExportError(
        t(
          'المتصفح لا يسمح بنسخ الصورة مباشرة. يمكنك تحميلها بصيغة PNG.',
          'Direct image copy is blocked in this browser. Use Download PNG instead.'
        )
      );
    }
  };

  return (
    <div className="space-y-5">
      {/* Squad Selection & Actions Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-[#131B24] border border-white/10 rounded-2xl p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          {squads.map((sq) => {
            const active = sq.id === activeSquad.id;
            return (
              <button
                key={sq.id}
                type="button"
                onClick={() => onSelectSquad(sq.id)}
                className={`flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-xl border transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-emerald-600 border-emerald-500 text-white'
                    : 'bg-[#0B1117] border-white/10 text-slate-300 hover:text-white hover:border-white/20'
                }`}
              >
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: sq.accentColor || '#10B981' }}
                />
                <span>{sq.name || t('فريق بدون اسم', 'Unnamed Team')}</span>
                <span className="font-mono text-[10px] opacity-80">({sq.formation})</span>
              </button>
            );
          })}

          {creatingTeam ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onCreateSquad(newTeamName);
                setNewTeamName('');
                setCreatingTeam(false);
              }}
              className="flex items-center gap-1.5"
            >
              <input
                type="text"
                autoFocus
                value={newTeamName}
                onChange={(e) => setNewTeamName(e.target.value)}
                placeholder={t('اكتب اسم الفريق...', 'Enter team name...')}
                className="w-40 px-3 py-1.5 text-xs bg-[#0B1117] border border-emerald-500 rounded-xl text-white focus:outline-none"
              />
              <button
                type="submit"
                className="px-3 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl transition-colors whitespace-nowrap"
              >
                {t('إنشاء', 'Create')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setCreatingTeam(false);
                  setNewTeamName('');
                }}
                className="px-2.5 py-1.5 text-xs text-slate-400 hover:text-white rounded-xl"
              >
                {t('إلغاء', 'Cancel')}
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setCreatingTeam(true)}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-emerald-300 hover:text-emerald-200 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/25 rounded-xl transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t('فريق جديد', 'New Team')}</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onSaveChanges}
            disabled={saveStatus === 'saving'}
            className={`flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl border transition-colors whitespace-nowrap ${
              saveStatus === 'saved'
                ? 'bg-emerald-600 border-emerald-500 text-white'
                : saveStatus === 'dirty'
                ? 'bg-emerald-600 hover:bg-emerald-500 border-emerald-500 text-white'
                : 'bg-white/5 hover:bg-white/10 border-white/10 text-slate-200'
            }`}
          >
            {saveStatus === 'saved' ? (
              <>
                <Check className="w-3.5 h-3.5" />
                <span>{t('تم الحفظ', 'Saved')}</span>
              </>
            ) : (
              <>
                <Save className="w-3.5 h-3.5" />
                <span>{t('حفظ التشكيلة', 'Save Squad')}</span>
              </>
            )}
          </button>
          {onSimulateSquadMatch && squads.length >= 2 && (
            <button
              type="button"
              onClick={() => onSimulateSquadMatch(activeSquad.id)}
              title={t(
                'إجراء محاكاة مباراة بين هذه التشكيلة وتشكيلة أخرى',
                'Simulate a match between this squad and another squad'
              )}
              className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/35 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
            >
              <Swords className="w-3.5 h-3.5" />
              <span>{t('محاكاة مباراة', 'Simulate Match')}</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleLuckyFillSquad}
            disabled={cards.length === 0}
            title={t(
              'ضربة حظ: اختيار كامل الفريق والاحتياط عشوائياً بما يوافق كل مركز',
              'Lucky Pick: randomly fill starters and bench matching each position'
            )}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 rounded-xl transition-colors whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
          >
            <Dices className="w-3.5 h-3.5" />
            <span>{t('ضربة حظ', 'Lucky Pick')}</span>
          </button>
          <button
            type="button"
            onClick={handleClearSquad}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-300 hover:text-white bg-white/5 hover:bg-white/10 rounded-xl transition-colors whitespace-nowrap"
          >
            <Eraser className="w-3.5 h-3.5" />
            <span>{t('إفراغ', 'Clear')}</span>
          </button>
          <button
            type="button"
            onClick={() => onDuplicateSquad(activeSquad)}
            title={t('نسخ التشكيلة', 'Duplicate Squad')}
            className="p-2 text-slate-300 hover:text-white bg-white/5 hover:bg-white/10 rounded-xl transition-colors"
          >
            <Copy className="w-4 h-4" />
          </button>
          {squads.length > 2 && (
            <button
              type="button"
              onClick={() => onDeleteSquad(activeSquad.id)}
              title={t('حذف التشكيلة', 'Delete Squad')}
              className="p-2 text-slate-400 hover:text-rose-400 bg-white/5 hover:bg-rose-500/15 rounded-xl transition-colors"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Tactical Pitch Workspace */}
      <div className="space-y-5">
        {/* Top Panel above Pitch: Squad Identity, Metrics & Formation Settings */}
        <div className="bg-[#131B24] border border-white/10 rounded-2xl p-5 space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-7 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    {t('اسم الفريق', 'Team Name')}
                  </label>
                  <input
                    type="text"
                    value={activeSquad.name}
                    onChange={(e) =>
                      onUpdateSquad({
                        ...activeSquad,
                        name: e.target.value,
                        updatedAt: Date.now(),
                      })
                    }
                    placeholder={t('اسم الفريق', 'Team Name')}
                    className="w-full px-3 py-2 text-sm font-semibold bg-[#0B1117] border border-white/10 rounded-xl text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    {t('اختيار التشكيلة (الخطة)', 'Select Formation')}
                  </label>
                  <select
                    value={activeSquad.formation}
                    onChange={(e) =>
                      onUpdateSquad({
                        ...activeSquad,
                        formation: e.target.value as FormationId,
                        updatedAt: Date.now(),
                      })
                    }
                    className="w-full px-3 py-2 text-sm font-semibold bg-[#0B1117] border border-white/10 rounded-xl text-white focus:outline-none focus:border-emerald-500"
                  >
                    {FORMATION_FAMILIES.map((fam) => (
                      <optgroup
                        key={fam.id}
                        label={isAr ? fam.labelAr : FORMATION_FAMILY_EN[fam.id].labelEn}
                      >
                        {FORMATION_LIST.filter((f) => f.family === fam.id).map((f) => (
                          <option key={f.id} value={f.id}>
                            {isAr ? f.nameAr : FORMATION_EN[f.id].nameEn}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                  <p className="text-[11px] text-slate-400 mt-1">
                    {isAr
                      ? formation.descriptionAr
                      : FORMATION_EN[formation.id].descriptionEn}
                  </p>
                </div>
              </div>

              {/* Tactical Mentality */}
              <div>
                <label className="block text-xs text-slate-400 mb-1.5">
                  {t('أسلوب اللعب في المباريات', 'Match Tactical Style')}
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 bg-[#0B1117] rounded-xl">
                  {(Object.keys(TACTICAL_STYLE_INFO) as TacticalStyle[]).map((style) => (
                    <button
                      key={style}
                      type="button"
                      onClick={() =>
                        onUpdateSquad({
                          ...activeSquad,
                          tacticalStyle: style,
                          updatedAt: Date.now(),
                        })
                      }
                      className={`py-1.5 px-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap truncate ${
                        activeSquad.tacticalStyle === style
                          ? 'bg-emerald-600 text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {isAr
                        ? TACTICAL_STYLE_INFO[style].labelAr
                        : TACTICAL_STYLE_EN[style].labelEn}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-slate-400 mt-1.5">
                  {isAr
                    ? TACTICAL_STYLE_INFO[activeSquad.tacticalStyle].summaryAr
                    : TACTICAL_STYLE_EN[activeSquad.tacticalStyle].summaryEn}
                </p>
              </div>
            </div>

            {/* Tabular Squad Ratings Bar */}
            <div className="lg:col-span-5 grid grid-cols-5 gap-2 pt-3 lg:pt-0 border-t lg:border-t-0 lg:border-s border-white/10 lg:ps-5 text-center">
              <div className="bg-[#0B1117] rounded-xl py-2.5 px-1">
                <div className="text-[10px] text-slate-400">{t('التقييم', 'OVR')}</div>
                <div className="text-lg font-mono font-bold tabular-nums text-amber-300">
                  {metrics.ovr}
                </div>
              </div>
              <div className="bg-[#0B1117] rounded-xl py-2.5 px-1">
                <div className="text-[10px] text-slate-400">{t('الهجوم', 'ATT')}</div>
                <div className="text-lg font-mono font-bold tabular-nums text-white">
                  {metrics.att}
                </div>
              </div>
              <div className="bg-[#0B1117] rounded-xl py-2.5 px-1">
                <div className="text-[10px] text-slate-400">{t('الوسط', 'MID')}</div>
                <div className="text-lg font-mono font-bold tabular-nums text-white">
                  {metrics.mid}
                </div>
              </div>
              <div className="bg-[#0B1117] rounded-xl py-2.5 px-1">
                <div className="text-[10px] text-slate-400">{t('الدفاع', 'DEF')}</div>
                <div className="text-lg font-mono font-bold tabular-nums text-white">
                  {metrics.def}
                </div>
              </div>
              <div className="bg-[#0B1117] rounded-xl py-2.5 px-1">
                <div className="text-[10px] text-slate-400">{t('التناغم', 'CHEM')}</div>
                <div className="text-lg font-mono font-bold tabular-nums text-emerald-400">
                  {metrics.chemistry}%
                </div>
              </div>
            </div>
          </div>

          {assignmentNotice && (
            <div className="bg-amber-500/15 border border-amber-500/30 rounded-xl px-3 py-2 text-xs text-amber-200 flex items-center justify-between gap-2">
              <span>{assignmentNotice}</span>
              <button
                type="button"
                onClick={() => setAssignmentNotice(null)}
                className="text-amber-300 hover:text-white font-semibold shrink-0"
              >
                {t('إخفاء', 'Dismiss')}
              </button>
            </div>
          )}
        </div>

        {/* 2D Tactical Pitch + Bench */}
        <div className="space-y-4">
          {/* Quick Team Name + Club Crest + Formation Bar above the pitch */}
          <div className="bg-[#131B24] border border-white/10 rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[200px]">
              {exportBranding.customLogoDataUrl ? (
                <img
                  src={exportBranding.customLogoDataUrl}
                  alt={activeSquad.name}
                  className="w-7 h-7 rounded-lg object-contain bg-[#0B1117] border border-white/15 p-0.5 shrink-0"
                />
              ) : activeClubBadgeName ? (
                <ClubBadge club={activeClubBadgeName} size="md" />
              ) : null}
              <input
                type="text"
                aria-label={t('اسم الفريق', 'Team Name')}
                value={activeSquad.name}
                onChange={(e) =>
                  onUpdateSquad({
                    ...activeSquad,
                    name: e.target.value,
                    updatedAt: Date.now(),
                  })
                }
                placeholder={t('اكتب اسم الفريق...', 'Enter team name...')}
                className="flex-1 min-w-[160px] px-3 py-1.5 text-sm font-display font-bold bg-[#0B1117] border border-white/10 rounded-xl text-white focus:outline-none focus:border-emerald-500"
              />
              <div className="flex items-center gap-1">
                {TEAM_COLORS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    aria-label={t(`اختيار لون الفريق ${color}`, `Select team color ${color}`)}
                    onClick={() =>
                      onUpdateSquad({
                        ...activeSquad,
                        accentColor: color,
                        updatedAt: Date.now(),
                      })
                    }
                    className={`w-5 h-5 rounded-full transition-transform ${
                      (activeSquad.accentColor || '#10B981') === color
                        ? 'ring-2 ring-white scale-110'
                        : 'opacity-65 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: color }}
                  />
                ))}
              </div>
              <button
                type="button"
                onClick={handleOpenExportModal}
                title={t(
                  'تصدير صورة التشكيلة التكتيكية مع شعار النادي كبطاقة قابلة للتحميل',
                  'Export tactical squad view as a club-branded image card'
                )}
                className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white border border-emerald-500/60 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5 shrink-0" />
                <span>{t('تصدير كصورة بشعار النادي', 'Export Club Card')}</span>
              </button>
            </div>

            <div className="w-full space-y-1.5 p-1.5 bg-[#0B1117] rounded-xl">
              <div className="flex items-center gap-1 overflow-x-auto pb-1 border-b border-white/10">
                <button
                  type="button"
                  onClick={() => setFormationFamilyFilter('ALL')}
                  className={`px-2 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    formationFamilyFilter === 'ALL'
                      ? 'bg-white/15 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {t(`الكل (${FORMATION_LIST.length})`, `All (${FORMATION_LIST.length})`)}
                </button>
                {FORMATION_FAMILIES.map((fam) => {
                  const active = formationFamilyFilter === fam.id;
                  return (
                    <button
                      key={fam.id}
                      type="button"
                      onClick={() => setFormationFamilyFilter(fam.id)}
                      className={`px-2 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-emerald-600/25 text-emerald-300 border border-emerald-500/40'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {isAr ? fam.shortLabelAr : FORMATION_FAMILY_EN[fam.id].shortLabelEn}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-1">
                {visibleQuickFormations.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    title={isAr ? f.nameAr : FORMATION_EN[f.id].nameEn}
                    onClick={() =>
                      onUpdateSquad({
                        ...activeSquad,
                        formation: f.id,
                        updatedAt: Date.now(),
                      })
                    }
                    className={`px-2 py-1 text-[11px] font-mono font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                      activeSquad.formation === f.id
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-400 hover:text-white hover:bg-white/5'
                    }`}
                  >
                    {f.id}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Pitch Container (Horizontal Landscape 16:10) */}
          <div
            dir="ltr"
            className="pitch-surface relative w-full max-w-[1120px] mx-auto aspect-[16/10] rounded-2xl overflow-hidden border border-white/15 bg-[#0B2E1E] select-none"
          >
            {/* Subtle grass texture without conflicting stadium lines */}
            <img
              src={STADIUM_PITCH_IMAGE}
              alt={t('أرضية الملعب', 'Pitch turf')}
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover opacity-30 scale-[1.55] pointer-events-none"
            />
            {/* Mowed horizontal turf stripes */}
            <div
              className="absolute inset-0 pointer-events-none opacity-35"
              style={{
                backgroundImage:
                  'repeating-linear-gradient(90deg, rgba(16,185,129,0.12) 0%, rgba(16,185,129,0.12) 10%, rgba(6,78,59,0.22) 10%, rgba(6,78,59,0.22) 20%)',
              }}
            />
            <div className="absolute inset-0 bg-radial from-transparent via-[#072015]/30 to-[#04140D]/75 pointer-events-none" />

            {/* Precision-Aligned Horizontal SVG Pitch Markings (16:10) */}
            <svg
              viewBox="0 0 160 100"
              preserveAspectRatio="none"
              className="absolute inset-0 w-full h-full pointer-events-none opacity-65"
              aria-hidden="true"
            >
              {/* Outer Touchline */}
              <rect
                x="5"
                y="5"
                width="150"
                height="90"
                fill="none"
                stroke="#F8FAFC"
                strokeWidth="0.55"
              />
              {/* Halfway Line & Center Circle */}
              <line x1="80" y1="5" x2="80" y2="95" stroke="#F8FAFC" strokeWidth="0.5" />
              <circle cx="80" cy="50" r="12" fill="none" stroke="#F8FAFC" strokeWidth="0.5" />
              <circle cx="80" cy="50" r="0.85" fill="#F8FAFC" />

              {/* Left Penalty Area (Home GK) */}
              <rect x="5" y="22" width="22" height="56" fill="none" stroke="#F8FAFC" strokeWidth="0.5" />
              <rect x="5" y="37" width="7.5" height="26" fill="none" stroke="#F8FAFC" strokeWidth="0.5" />
              <rect x="2.2" y="43" width="2.8" height="14" fill="none" stroke="#F8FAFC" strokeWidth="0.45" />
              <circle cx="20" cy="50" r="0.7" fill="#F8FAFC" />
              <path d="M 27 40.5 A 12 12 0 0 1 27 59.5" fill="none" stroke="#F8FAFC" strokeWidth="0.5" />

              {/* Right Penalty Area (Attack Direction) */}
              <rect x="133" y="22" width="22" height="56" fill="none" stroke="#F8FAFC" strokeWidth="0.5" />
              <rect x="147.5" y="37" width="7.5" height="26" fill="none" stroke="#F8FAFC" strokeWidth="0.5" />
              <rect x="155" y="43" width="2.8" height="14" fill="none" stroke="#F8FAFC" strokeWidth="0.45" />
              <circle cx="140" cy="50" r="0.7" fill="#F8FAFC" />
              <path d="M 133 40.5 A 12 12 0 0 0 133 59.5" fill="none" stroke="#F8FAFC" strokeWidth="0.5" />

              {/* Corner Arcs */}
              <path d="M 5 8 A 3 3 0 0 0 8 5" fill="none" stroke="#F8FAFC" strokeWidth="0.5" />
              <path d="M 152 5 A 3 3 0 0 0 155 8" fill="none" stroke="#F8FAFC" strokeWidth="0.5" />
              <path d="M 5 92 A 3 3 0 0 1 8 95" fill="none" stroke="#F8FAFC" strokeWidth="0.5" />
              <path d="M 152 95 A 3 3 0 0 1 155 92" fill="none" stroke="#F8FAFC" strokeWidth="0.5" />
            </svg>

            {/* 11 Formation Slots (Mapped Horizontally: Left GK -> Right ST) */}
            {formation.slots.map((slot, idx) => {
              const cardId = activeSquad.starters[idx];
              const card = cardId ? cardsById.get(cardId) : undefined;
              const isSelected =
                selectedTarget?.type === 'starter' &&
                selectedTarget.slotIndex === idx;
              const fit = card ? getPositionFit(card.position, slot.role) : undefined;
              const effOvr = card ? getEffectiveOvr(card, slot.role) : undefined;

              const horizX = 100 - slot.y;
              const horizY = slot.x;

              return (
                <div
                  key={`${formation.id}-${slot.slotIndex}`}
                  style={{
                    left: `${horizX}%`,
                    top: `${horizY}%`,
                    transform: 'translate(-50%, -50%)',
                  }}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    handleDropOnStarter(idx);
                  }}
                  className="absolute z-10 flex flex-col items-center scale-[0.7] sm:scale-[0.86] lg:scale-95"
                >
                  {card ? (
                    <div
                      draggable
                      onDragStart={() =>
                        setDragPayload({
                          source: 'starter',
                          slotIndex: idx,
                          cardId: card.id,
                        })
                      }
                      className="relative group"
                    >
                      <FifaCardView
                        card={card}
                        size="xs"
                        effectiveOvr={effOvr}
                        fitStatus={fit}
                        selected={isSelected}
                        onClick={() => openSlotPicker(idx)}
                      />
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleClearSlot({ type: 'starter', slotIndex: idx });
                        }}
                        title={t('إزالة من المركز', 'Remove from position')}
                        aria-label={t('إزالة من المركز', 'Remove from position')}
                        className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-rose-600 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity shadow"
                      >
                        <X className="w-3 h-3" />
                      </button>
                      <div className="mt-0.5 text-center">
                        <span className="px-1.5 py-0.5 rounded bg-black/75 text-[10px] font-mono font-bold text-slate-200">
                          {slot.label}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => openSlotPicker(idx)}
                      className={`w-[68px] h-[92px] rounded-xl border-2 border-dashed flex flex-col items-center justify-center gap-1 transition-all ${
                        isSelected
                          ? 'border-emerald-400 bg-emerald-500/25 text-white scale-105'
                          : 'border-white/30 bg-black/45 hover:border-emerald-400/80 text-slate-300'
                      }`}
                    >
                      <UserPlus className="w-4 h-4 opacity-80" />
                      <span className="font-mono text-xs font-bold">{slot.label}</span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Substitutes Bench (7 Slots) */}
          <div className="bg-[#131B24] border border-white/10 rounded-2xl p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-display font-bold text-white">
                {t('دكة البدلاء (7 لاعبين)', 'Substitutes Bench (7)')}
              </h3>
              <span className="text-xs text-slate-400">
                {t('اضغط على أي مقعد لاختيار أو استبدال لاعب', 'Click any slot to pick or swap a player')}
              </span>
            </div>

            <div className="grid grid-cols-4 sm:grid-cols-7 gap-2.5">
              {Array.from({ length: 7 }, (_, bIdx) => activeSquad.bench?.[bIdx] ?? null).map((cardId, bIdx) => {
                const card = cardId ? cardsById.get(cardId) : undefined;
                const isSelected =
                  selectedTarget?.type === 'bench' &&
                  selectedTarget.benchIndex === bIdx;

                return (
                  <div
                    key={bIdx}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      handleDropOnBench(bIdx);
                    }}
                    className="flex justify-center"
                  >
                    {card ? (
                      <div
                        draggable
                        onDragStart={() =>
                          setDragPayload({
                            source: 'bench',
                            benchIndex: bIdx,
                            cardId: card.id,
                          })
                        }
                        className="relative group"
                      >
                        <FifaCardView
                          card={card}
                          size="xs"
                          selected={isSelected}
                          onClick={() => openBenchPicker(bIdx)}
                        />
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleClearSlot({ type: 'bench', benchIndex: bIdx });
                          }}
                          aria-label={t('إزالة من الدكة', 'Remove from bench')}
                          className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-md bg-rose-600 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => openBenchPicker(bIdx)}
                        className={`w-[74px] h-[102px] rounded-xl border border-dashed flex flex-col items-center justify-center gap-1 transition-colors ${
                          isSelected
                            ? 'border-emerald-400 bg-emerald-500/20 text-white'
                            : 'border-white/15 bg-[#0B1117] hover:border-white/35 text-slate-500'
                        }`}
                      >
                        <Plus className="w-4 h-4" />
                        <span className="text-[10px]">{t(`بديل ${bIdx + 1}`, `Sub ${bIdx + 1}`)}</span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Position Slot Player Picker Modal */}
      {slotPickerIndex !== null && slotPickerSlot && (
        <div
          dir={dir}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSlotPickerIndex(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setSlotPickerIndex(null);
          }}
        >
          <div className="w-full max-w-lg max-h-[85vh] flex flex-col bg-[#131B24] border border-white/15 rounded-2xl overflow-hidden shadow-2xl">
            {/* Modal Header */}
            <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-white/10">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 text-xs font-mono font-bold bg-emerald-600 text-white rounded">
                    {slotPickerSlot.label}
                  </span>
                  <h3 className="text-base font-display font-bold text-white truncate">
                    {isAr
                      ? `اختيار لاعب لمركز ${POSITION_LABELS_AR[slotPickerSlot.role]}`
                      : `Pick ${POSITION_LABELS_EN[slotPickerSlot.role]}`}
                  </h3>
                </div>
                {slotPickerCurrentCard && (
                  <p className="text-xs text-slate-400 mt-1 truncate">
                    {t('اللاعب الحالي:', 'Current player:')}{' '}
                    <span className="text-slate-200 font-semibold">{slotPickerCurrentCard.name}</span>
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {slotPickerCurrentCard && (
                  <button
                    type="button"
                    onClick={() => {
                      handleClearSlot({ type: 'starter', slotIndex: slotPickerIndex });
                      setSlotPickerIndex(null);
                    }}
                    className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{t('إزالة', 'Remove')}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSlotPickerIndex(null)}
                  aria-label={t('إغلاق', 'Close')}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Search & Position Scope Controls */}
            <div className="p-4 border-b border-white/10 space-y-2.5 bg-[#0F161E]">
              <div className="flex items-center gap-2">
                <div className="relative flex-1 min-w-0">
                  <Search
                    className={`w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 pointer-events-none ${
                      isAr ? 'right-3' : 'left-3'
                    }`}
                  />
                  <input
                    type="text"
                    autoFocus
                    value={slotPickerSearch}
                    onChange={(e) => setSlotPickerSearch(e.target.value)}
                    placeholder={t(
                      'ابحث باسم اللاعب أو النادي أو الجنسية...',
                      'Search by player name, club, or nation...'
                    )}
                    className={`w-full py-2 text-xs sm:text-sm bg-[#0B1117] border border-white/15 rounded-xl text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500 ${
                      isAr ? 'pr-9 pl-3' : 'pl-9 pr-3'
                    }`}
                  />
                </div>
                <button
                  type="button"
                  onClick={handleLuckyPickForSlot}
                  disabled={slotLuckyPool.length === 0}
                  title={
                    slotLuckyPool.length === 0
                      ? t(
                          `لا يوجد لاعبون متاحون حالياً في مركز ${slotPickerSlot.role}`,
                          `No available players currently in ${slotPickerSlot.role}`
                        )
                      : t(
                          `ضربة حظ: اختيار لاعب عشوائي في مركز ${slotPickerSlot.role}`,
                          `Lucky Pick: select a random available ${slotPickerSlot.role}`
                        )
                  }
                  className="flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-semibold rounded-xl border transition-colors whitespace-nowrap shrink-0 bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border-amber-500/35 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                >
                  <Dices className="w-4 h-4 shrink-0" />
                  <span>{t('ضربة حظ', 'Lucky Pick')}</span>
                </button>
              </div>

              <div className="flex items-center gap-1.5 p-1 bg-[#0B1117] rounded-xl">
                <button
                  type="button"
                  onClick={() => setSlotPickerScope('exact')}
                  className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2 text-xs font-medium rounded-lg transition-colors ${
                    slotPickerScope === 'exact'
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <span>
                    {t(`لاعبي مركز ${slotPickerSlot.role}`, `${slotPickerSlot.role} Players`)}
                  </span>
                  <span
                    className={`px-1.5 py-0.5 text-[10px] font-mono tabular-nums rounded ${
                      slotPickerScope === 'exact'
                        ? 'bg-black/25 text-white'
                        : 'bg-white/5 text-slate-300'
                    }`}
                  >
                    {slotPickerExactCount}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setSlotPickerScope('all')}
                  className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2 text-xs font-medium rounded-lg transition-colors ${
                    slotPickerScope === 'all'
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <span>{t('جميع المراكز', 'All Positions')}</span>
                  <span
                    className={`px-1.5 py-0.5 text-[10px] font-mono tabular-nums rounded ${
                      slotPickerScope === 'all'
                        ? 'bg-black/25 text-white'
                        : 'bg-white/5 text-slate-300'
                    }`}
                  >
                    {cards.length}
                  </span>
                </button>
              </div>
            </div>

            {/* Players List */}
            <div className="flex-1 overflow-y-auto p-4 space-y-2">
              {slotPickerCards.length === 0 ? (
                <div className="py-10 px-4 text-center bg-[#0B1117] border border-dashed border-white/10 rounded-xl space-y-3">
                  <p className="text-xs sm:text-sm text-slate-300 font-medium">
                    {cards.length === 0
                      ? t('لا توجد كروت مضافة بعد.', 'No player cards added yet.')
                      : slotPickerScope === 'exact' && !slotPickerSearch.trim()
                      ? t(
                          `لا يوجد لاعبون مسجلون في مركز ${slotPickerSlot.role} حالياً.`,
                          `No players registered at ${slotPickerSlot.role} currently.`
                        )
                      : t('لا توجد نتائج مطابقة لبحثك.', 'No matching results found.')}
                  </p>
                  {slotPickerScope === 'exact' && cards.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSlotPickerScope('all')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg transition-colors"
                    >
                      <span>{t(`عرض جميع اللاعبين (${cards.length})`, `Show All Players (${cards.length})`)}</span>
                    </button>
                  )}
                </div>
              ) : (
                slotPickerCards.map((card) => {
                  const isCurrent = card.id === slotPickerCurrentCardId;
                  const inSquad = usedCardIds.has(card.id);
                  const otherSquad = usedInOtherSquads.get(card.id);
                  const eff = getEffectiveOvr(card, slotPickerSlot.role);
                  const fit = getPositionFit(card.position, slotPickerSlot.role);

                  return (
                    <button
                      key={card.id}
                      type="button"
                      disabled={Boolean(otherSquad)}
                      onClick={() => {
                        if (otherSquad) return;
                        assignCardToTarget(card.id, {
                          type: 'starter',
                          slotIndex: slotPickerIndex,
                        });
                        setSlotPickerIndex(null);
                      }}
                      className={`w-full flex items-center justify-between gap-3 p-2.5 rounded-xl border text-start transition-colors ${
                        otherSquad
                          ? 'bg-[#0B1117]/60 border-white/5 opacity-60 cursor-not-allowed'
                          : isCurrent
                          ? 'bg-emerald-500/15 border-emerald-500/50 cursor-pointer'
                          : inSquad
                          ? 'bg-emerald-500/10 border-emerald-500/30 hover:bg-emerald-500/15 cursor-pointer'
                          : 'bg-[#0B1117] border-white/10 hover:border-emerald-500/50 hover:bg-[#101923] cursor-pointer'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <FifaCardView
                          card={card}
                          size="xs"
                          className="w-[46px] h-[62px] shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-white truncate">
                            {card.name}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-400 tabular-nums mt-0.5">
                            <span className="font-mono font-bold text-amber-300">
                              {eff}
                            </span>
                            {eff !== card.ovr && (
                              <span className="font-mono text-[10px] text-slate-500">
                                ({card.ovr})
                              </span>
                            )}
                            <span aria-hidden="true">·</span>
                            <span
                              className={`font-mono ${
                                fit === 'exact'
                                  ? 'text-emerald-400 font-semibold'
                                  : fit === 'close'
                                  ? 'text-amber-300'
                                  : 'text-slate-400'
                              }`}
                            >
                              {card.position}
                            </span>
                            {(card.club || card.nationality) && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center gap-1 truncate max-w-[125px]">
                                  {card.club ? (
                                    <ClubBadge club={card.club} size="xs" />
                                  ) : (
                                    <NationFlag nation={card.nationality} size="xs" />
                                  )}
                                  <span className="truncate">{card.club || card.nationality}</span>
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      {otherSquad ? (
                        <span
                          title={t(`موجود في تشكيلة ${otherSquad.name}`, `In squad ${otherSquad.name}`)}
                          className="flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-amber-500/10 text-amber-300 border border-amber-500/20 rounded-lg shrink-0 max-w-[115px] truncate"
                        >
                          <Lock className="w-3 h-3 shrink-0" />
                          <span className="truncate">{otherSquad.name}</span>
                        </span>
                      ) : isCurrent ? (
                        <span className="px-2.5 py-1 text-[11px] font-semibold bg-emerald-600 text-white rounded-lg shrink-0">
                          {t('الحالي', 'Current')}
                        </span>
                      ) : (
                        <span className="px-2.5 py-1 text-[11px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 rounded-lg shrink-0">
                          {inSquad ? t('تبديل', 'Swap') : t('اختيار', 'Select')}
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Bench Slot Player Picker Modal */}
      {benchPickerIndex !== null && (
        <div
          dir={dir}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setBenchPickerIndex(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setBenchPickerIndex(null);
          }}
        >
          <div className="w-full max-w-lg max-h-[85vh] flex flex-col bg-[#131B24] border border-white/15 rounded-2xl overflow-hidden shadow-2xl">
            {/* Modal Header */}
            <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-white/10">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 text-xs font-mono font-bold bg-emerald-600 text-white rounded">
                    {t(`بديل #${benchPickerIndex + 1}`, `Sub #${benchPickerIndex + 1}`)}
                  </span>
                  <h3 className="text-base font-display font-bold text-white truncate">
                    {t('اختيار لاعب لدكة البدلاء', 'Pick Substitute Player')}
                  </h3>
                </div>
                {benchPickerCurrentCard && (
                  <p className="text-xs text-slate-400 mt-1 truncate">
                    {t('اللاعب الحالي:', 'Current player:')}{' '}
                    <span className="text-slate-200 font-semibold">
                      {benchPickerCurrentCard.name}
                    </span>
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {benchPickerCurrentCard && (
                  <button
                    type="button"
                    onClick={() => {
                      handleClearSlot({ type: 'bench', benchIndex: benchPickerIndex });
                      setBenchPickerIndex(null);
                    }}
                    className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{t('إزالة', 'Remove')}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setBenchPickerIndex(null)}
                  aria-label={t('إغلاق', 'Close')}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Search & Position Group Filters */}
            <div className="p-4 border-b border-white/10 space-y-2.5 bg-[#0F161E]">
              <div className="relative">
                <Search
                  className={`w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 pointer-events-none ${
                    isAr ? 'right-3' : 'left-3'
                  }`}
                />
                <input
                  type="text"
                  autoFocus
                  value={benchPickerSearch}
                  onChange={(e) => setBenchPickerSearch(e.target.value)}
                  placeholder={t(
                    'ابحث باسم اللاعب أو النادي أو الجنسية...',
                    'Search by player name, club, or nation...'
                  )}
                  className={`w-full py-2 text-xs sm:text-sm bg-[#0B1117] border border-white/15 rounded-xl text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500 ${
                    isAr ? 'pr-9 pl-3' : 'pl-9 pr-3'
                  }`}
                />
              </div>

              <div className="grid grid-cols-5 gap-1 p-1 bg-[#0B1117] rounded-xl">
                {(
                  [
                    { key: 'ALL', label: t('الكل', 'All') },
                    { key: 'ATT', label: t('هجوم', 'ATT') },
                    { key: 'MID', label: t('وسط', 'MID') },
                    { key: 'DEF', label: t('دفاع', 'DEF') },
                    { key: 'GK', label: t('حراسة', 'GK') },
                  ] as const
                ).map((tab) => {
                  const active = benchPickerGroup === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setBenchPickerGroup(tab.key)}
                      className={`flex items-center justify-center gap-1 py-1.5 px-1.5 text-[11px] sm:text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-emerald-600 text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      <span>{tab.label}</span>
                      <span
                        className={`px-1 py-0.5 text-[10px] font-mono tabular-nums rounded ${
                          active
                            ? 'bg-black/25 text-white'
                            : 'bg-white/5 text-slate-300'
                        }`}
                      >
                        {benchPickerGroupCounts[tab.key]}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Players List */}
            <div className="flex-1 overflow-y-auto p-4 space-y-2">
              {benchPickerCards.length === 0 ? (
                <div className="py-10 px-4 text-center bg-[#0B1117] border border-dashed border-white/10 rounded-xl space-y-3">
                  <p className="text-xs sm:text-sm text-slate-300 font-medium">
                    {cards.length === 0
                      ? t('لا توجد كروت مضافة بعد.', 'No player cards added yet.')
                      : t('لا توجد نتائج مطابقة لبحثك.', 'No matching results found.')}
                  </p>
                  {benchPickerGroup !== 'ALL' && cards.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setBenchPickerGroup('ALL')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg transition-colors"
                    >
                      <span>{t(`عرض جميع اللاعبين (${cards.length})`, `Show All Players (${cards.length})`)}</span>
                    </button>
                  )}
                </div>
              ) : (
                benchPickerCards.map((card) => {
                  const isCurrent = card.id === benchPickerCurrentCardId;
                  const inSquad = usedCardIds.has(card.id);
                  const otherSquad = usedInOtherSquads.get(card.id);

                  return (
                    <button
                      key={card.id}
                      type="button"
                      disabled={Boolean(otherSquad)}
                      onClick={() => {
                        if (otherSquad) return;
                        assignCardToTarget(card.id, {
                          type: 'bench',
                          benchIndex: benchPickerIndex,
                        });
                        setBenchPickerIndex(null);
                      }}
                      className={`w-full flex items-center justify-between gap-3 p-2.5 rounded-xl border text-start transition-colors ${
                        otherSquad
                          ? 'bg-[#0B1117]/60 border-white/5 opacity-60 cursor-not-allowed'
                          : isCurrent
                          ? 'bg-emerald-500/15 border-emerald-500/50 cursor-pointer'
                          : inSquad
                          ? 'bg-emerald-500/10 border-emerald-500/30 hover:bg-emerald-500/15 cursor-pointer'
                          : 'bg-[#0B1117] border-white/10 hover:border-emerald-500/50 hover:bg-[#101923] cursor-pointer'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <FifaCardView
                          card={card}
                          size="xs"
                          className="w-[46px] h-[62px] shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-white truncate">
                            {card.name}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-400 tabular-nums mt-0.5">
                            <span className="font-mono font-bold text-amber-300">
                              {card.ovr}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono text-slate-200">
                              {card.position}
                            </span>
                            {(card.club || card.nationality) && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center gap-1 truncate max-w-[125px]">
                                  {card.club ? (
                                    <ClubBadge club={card.club} size="xs" />
                                  ) : (
                                    <NationFlag nation={card.nationality} size="xs" />
                                  )}
                                  <span className="truncate">{card.club || card.nationality}</span>
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      {otherSquad ? (
                        <span
                          title={t(`موجود في تشكيلة ${otherSquad.name}`, `In squad ${otherSquad.name}`)}
                          className="flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-amber-500/10 text-amber-300 border border-amber-500/20 rounded-lg shrink-0 max-w-[115px] truncate"
                        >
                          <Lock className="w-3 h-3 shrink-0" />
                          <span className="truncate">{otherSquad.name}</span>
                        </span>
                      ) : isCurrent ? (
                        <span className="px-2.5 py-1 text-[11px] font-semibold bg-emerald-600 text-white rounded-lg shrink-0">
                          {t('الحالي', 'Current')}
                        </span>
                      ) : (
                        <span className="px-2.5 py-1 text-[11px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 rounded-lg shrink-0">
                          {inSquad ? t('تبديل', 'Swap') : t('اختيار', 'Select')}
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Club-Branded Squad Image Card Export Studio Modal */}
      {exportModalOpen && (
        <div
          dir={dir}
          onClick={() => setExportModalOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-5xl bg-[#131B24] border border-white/15 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[94vh]"
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-white/10 bg-[#0B1117]">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0 overflow-hidden">
                  {exportBranding.customLogoDataUrl ? (
                    <img
                      src={exportBranding.customLogoDataUrl}
                      alt=""
                      className="w-7 h-7 object-contain"
                    />
                  ) : activeClubBadgeName ? (
                    <ClubBadge club={activeClubBadgeName} size="md" />
                  ) : (
                    <Camera className="w-4 h-4" />
                  )}
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-display font-bold text-white truncate">
                    {t('تصدير بطاقة التشكيلة التكتيكية', 'Export Tactical Squad Card')}
                  </h3>
                  <p className="text-[11px] text-slate-400 truncate tabular-nums">
                    {activeSquad.name || t('فريق بدون اسم', 'Unnamed Team')} · {activeSquad.formation} ·{' '}
                    {exportDimensions.width} × {exportDimensions.height}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setExportModalOpen(false)}
                aria-label={t('إغلاق', 'Close')}
                className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-white/10 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Studio Content Split: Live Card Preview (7 cols) + Club Branding Panel (5 cols) */}
            <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12">
              {/* Left: High-Res Preview Stage */}
              <div className="lg:col-span-7 p-4 sm:p-5 bg-[#080C12] flex flex-col items-center justify-center min-h-[300px] border-b lg:border-b-0 lg:border-e border-white/10">
                {isExporting && !exportDataUrl ? (
                  <div className="flex flex-col items-center justify-center gap-3 py-16 text-slate-300">
                    <Loader2 className="w-8 h-8 animate-spin text-emerald-400" />
                    <span className="text-xs font-medium">
                      {t('جاري تجهيز بطاقة التشكيلة وشعار النادي...', 'Rendering branded tactical squad card...')}
                    </span>
                  </div>
                ) : exportError ? (
                  <div className="max-w-md text-center space-y-3 py-8">
                    <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-xl px-4 py-3">
                      {exportError}
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        void runExportRender(
                          exportIncludeBench,
                          exportShowPlayerBadges,
                          exportBranding
                        )
                      }
                      className="px-4 py-2 text-xs font-semibold bg-white/10 hover:bg-white/15 text-white rounded-xl transition-colors cursor-pointer"
                    >
                      {t('إعادة المحاولة', 'Retry')}
                    </button>
                  </div>
                ) : exportDataUrl ? (
                  <div className="relative w-full flex items-center justify-center">
                    <img
                      src={exportDataUrl}
                      alt={t('معاينة بطاقة التشكيلة', 'Squad formation card preview')}
                      className={`w-full h-auto max-h-[62vh] object-contain rounded-xl border border-white/10 shadow-2xl transition-opacity duration-150 ${
                        isExporting ? 'opacity-65' : 'opacity-100'
                      }`}
                    />
                    {isExporting && (
                      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                        <div className="px-3 py-2 rounded-xl bg-black/80 border border-white/15 flex items-center gap-2 text-xs text-white">
                          <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
                          <span>{t('تحديث المعاينة...', 'Updating preview...')}</span>
                        </div>
                      </div>
                    )}
                  </div>
                ) : null}
              </div>

              {/* Right: Club Branding & Export Settings */}
              <div className="lg:col-span-5 p-4 sm:p-5 bg-[#101720] space-y-4">
                <div>
                  <h4 className="text-xs font-display font-bold text-white mb-2.5 flex items-center gap-1.5">
                    <Shield className="w-3.5 h-3.5 text-emerald-400" />
                    <span>{t('هوية وشعار النادي', 'Club Branding & Crest')}</span>
                  </h4>

                  {/* Catalog Club Crest Picker */}
                  <div className="relative space-y-2">
                    <label className="block text-[11px] text-slate-400">
                      {t('شعار النادي على البطاقة', 'Club Crest on Card')}
                    </label>
                    <button
                      type="button"
                      onClick={() => setClubPickerOpen((v) => !v)}
                      className="w-full flex items-center justify-between gap-2 px-3 py-2 text-xs bg-[#0B1117] border border-white/15 hover:border-emerald-500/50 rounded-xl text-white transition-colors cursor-pointer"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        {exportBranding.clubName?.trim() ? (
                          <>
                            <ClubBadge club={exportBranding.clubName} size="sm" />
                            <span className="truncate font-semibold">{exportBranding.clubName}</span>
                          </>
                        ) : activeClubPreviewInfo ? (
                          <>
                            <ClubBadge club={activeClubPreviewInfo.name} size="sm" />
                            <span className="truncate text-slate-200">
                              {t(`تلقائي: ${activeClubPreviewInfo.name}`, `Auto: ${activeClubPreviewInfo.name}`)}
                            </span>
                          </>
                        ) : (
                          <>
                            <span
                              className="w-4 h-4 rounded-md border border-white/25 shrink-0"
                              style={{ backgroundColor: activeSquad.accentColor || '#10B981' }}
                            />
                            <span className="truncate text-slate-300">
                              {t('شعار الفريق المخصص (حروف/لون)', 'Custom Squad Crest (Monogram)')}
                            </span>
                          </>
                        )}
                      </span>
                      <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                    </button>

                    {clubPickerOpen && (
                      <div className="absolute z-30 mt-1 w-full bg-[#0B1117] border border-white/20 rounded-xl shadow-2xl overflow-hidden">
                        <div className="p-2 border-b border-white/10">
                          <div className="relative">
                            <Search
                              className={`w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 pointer-events-none ${
                                isAr ? 'right-2.5' : 'left-2.5'
                              }`}
                            />
                            <input
                              type="text"
                              autoFocus
                              value={clubSearch}
                              onChange={(e) => setClubSearch(e.target.value)}
                              placeholder={t('ابحث باسم النادي أو الدوري...', 'Search club or league...')}
                              className={`w-full py-1.5 text-xs bg-[#131B24] border border-white/10 rounded-lg text-white focus:outline-none focus:border-emerald-500 ${
                                isAr ? 'pr-8 pl-2.5' : 'pl-8 pr-2.5'
                              }`}
                            />
                          </div>
                        </div>
                        <div className="max-h-52 overflow-y-auto p-1.5 space-y-0.5">
                          <button
                            type="button"
                            onClick={() => {
                              updateExportBranding({ clubName: '' });
                              setClubPickerOpen(false);
                            }}
                            className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs rounded-lg text-start transition-colors cursor-pointer ${
                              !exportBranding.clubName?.trim()
                                ? 'bg-emerald-600/20 text-emerald-300'
                                : 'text-slate-300 hover:bg-white/5'
                            }`}
                          >
                            <span>{t('تلقائي / شعار الفريق المخصص', 'Auto / Custom Squad Crest')}</span>
                          </button>
                          {filteredExportClubs.map((club) => (
                            <button
                              key={`${club.name}-${club.league}`}
                              type="button"
                              onClick={() => {
                                updateExportBranding({ clubName: club.name });
                                setClubPickerOpen(false);
                              }}
                              className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs rounded-lg text-start transition-colors cursor-pointer ${
                                exportBranding.clubName === club.name
                                  ? 'bg-emerald-600/25 text-white'
                                  : 'text-slate-200 hover:bg-white/5'
                              }`}
                            >
                              <span className="flex items-center gap-2 min-w-0">
                                <ClubBadge club={club.name} size="sm" />
                                <span className="truncate font-medium">{club.name}</span>
                              </span>
                              <span className="text-[10px] text-slate-400 truncate max-w-[100px]">
                                {club.league}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Custom Club Logo Image Upload */}
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <input
                        ref={logoInputRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) handleUploadCustomLogo(file);
                          e.target.value = '';
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => logoInputRef.current?.click()}
                        className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white/5 hover:bg-white/10 text-slate-200 border border-white/15 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span>
                          {exportBranding.customLogoDataUrl
                            ? t('تغيير شعار مرفوع', 'Replace Logo Image')
                            : t('رفع صورة شعار النادي', 'Upload Club Logo')}
                        </span>
                      </button>
                      {exportBranding.customLogoDataUrl && (
                        <button
                          type="button"
                          onClick={() => updateExportBranding({ customLogoDataUrl: '' })}
                          className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-rose-300 hover:text-rose-200 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>{t('حذف الشعار', 'Clear Logo')}</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Brand Title, Monogram & Subtitle */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-white/10">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] text-slate-400 mb-1">
                      {t('اسم العلامة / النادي الأعلى', 'Club Brand Label')}
                    </label>
                    <input
                      type="text"
                      maxLength={40}
                      value={exportBranding.brandTitle ?? ''}
                      onChange={(e) => updateExportBranding({ brandTitle: e.target.value })}
                      placeholder={resolvedBrandFallback}
                      className="w-full px-3 py-1.5 text-xs bg-[#0B1117] border border-white/15 rounded-xl text-white focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      {t('رمز الشعار', 'Monogram')}
                    </label>
                    <input
                      type="text"
                      maxLength={4}
                      dir="ltr"
                      disabled={Boolean(exportBranding.customLogoDataUrl || activeClubPreviewInfo)}
                      value={
                        activeClubPreviewInfo?.code ??
                        (exportBranding.monogram ||
                          deriveClubMonogram(activeSquad.name || 'AFC'))
                      }
                      onChange={(e) =>
                        updateExportBranding({ monogram: e.target.value.toUpperCase() })
                      }
                      className="w-full px-3 py-1.5 text-xs font-mono font-bold text-center bg-[#0B1117] border border-white/15 rounded-xl text-white focus:outline-none focus:border-emerald-500 disabled:opacity-50"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="block text-[11px] text-slate-400 mb-1">
                      {t('وصف إضافي (اسم المدرب أو الملعب أو البطولة)', 'Subtitle (Coach, Stadium, or Matchday)')}
                    </label>
                    <input
                      type="text"
                      maxLength={60}
                      value={exportBranding.subtitle ?? ''}
                      onChange={(e) => updateExportBranding({ subtitle: e.target.value })}
                      placeholder={t('مثال: تشكيلة يوم المباراة · ستاد عمرو', 'e.g. Matchday XI · Home Stadium')}
                      className="w-full px-3 py-1.5 text-xs bg-[#0B1117] border border-white/15 rounded-xl text-white focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>

                {/* Broadcast Theme Selector */}
                <div className="pt-2 border-t border-white/10">
                  <label className="block text-[11px] text-slate-400 mb-1.5">
                    {t('تصميم وألوان البطاقة', 'Card Theme')}
                  </label>
                  <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#0B1117] rounded-xl">
                    {(
                      [
                        { id: 'club-colors', labelAr: 'ألوان النادي', labelEn: 'Club Colors' },
                        { id: 'stadium-night', labelAr: 'ليلة الملعب', labelEn: 'Stadium Night' },
                        { id: 'champions-gold', labelAr: 'الذهبي الملكي', labelEn: 'Champions Gold' },
                        { id: 'emerald-pitch', labelAr: 'أخضر الملعب', labelEn: 'Emerald Pitch' },
                      ] as { id: SquadExportTheme; labelAr: string; labelEn: string }[]
                    ).map((opt) => {
                      const active = (exportBranding.theme ?? 'club-colors') === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updateExportBranding({ theme: opt.id })}
                          className={`py-1.5 px-2.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap truncate cursor-pointer ${
                            active
                              ? 'bg-emerald-600 text-white'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          {isAr ? opt.labelAr : opt.labelEn}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Display Toggles */}
                <div className="space-y-2 pt-2 border-t border-white/10">
                  <label className="flex items-center gap-2 text-xs font-medium text-slate-200 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={exportIncludeBench}
                      onChange={(e) => setExportIncludeBench(e.target.checked)}
                      className="w-4 h-4 rounded border-white/20 bg-[#0B1117] text-emerald-500 focus:ring-emerald-500 focus:ring-offset-0 cursor-pointer"
                    />
                    <span>{t('تضمين دكة البدلاء (7 لاعبين)', 'Include Substitutes Bench (7)')}</span>
                  </label>

                  <label className="flex items-center gap-2 text-xs font-medium text-slate-200 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={exportShowPlayerBadges}
                      onChange={(e) => setExportShowPlayerBadges(e.target.checked)}
                      className="w-4 h-4 rounded border-white/20 bg-[#0B1117] text-emerald-500 focus:ring-emerald-500 focus:ring-offset-0 cursor-pointer"
                    />
                    <span>{t('إظهار شعار النادي والعلم على كروت اللاعبين', 'Show Player Club Crests & Flags')}</span>
                  </label>
                </div>
              </div>
            </div>

            {/* Modal Footer Actions */}
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-t border-white/10 bg-[#0B1117]">
              <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                {exportDimensions.width} × {exportDimensions.height} px · {t('جودة عالية', 'High-Res Export')}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {canCopyImage && (
                  <button
                    type="button"
                    onClick={() => void handleCopyExportedImage()}
                    disabled={isExporting || !exportDataUrl}
                    className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:text-white bg-white/5 hover:bg-white/10 border border-white/10 rounded-xl transition-colors whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                  >
                    {exportCopied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span className="text-emerald-300">{t('تم النسخ', 'Copied')}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 shrink-0" />
                        <span>{t('نسخ الصورة', 'Copy Image')}</span>
                      </>
                    )}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleDownloadExportedJpg()}
                  disabled={isExporting || isDownloadingJpg || !exportDataUrl}
                  className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:text-white bg-white/5 hover:bg-white/10 border border-white/15 rounded-xl transition-colors whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                >
                  {isDownloadingJpg ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  ) : (
                    <ImageIcon className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>{t('تحميل JPG', 'Download JPG')}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadExportedPng}
                  disabled={isExporting || !exportDataUrl}
                  className="flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl transition-colors whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 shrink-0" />
                  <span>{t('تحميل صورة PNG', 'Download PNG')}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
