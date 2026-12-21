import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  Eye,
  Globe,
  ImagePlus,
  Layers,
  Loader2,
  Pencil,
  RotateCcw,
  ScanText,
  Shield,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { CLUB_CATALOG, CLUB_SUGGESTIONS } from '../data/clubs';
import { getCardStatFields, POSITION_LABELS_AR } from '../data/formations';
import {
  NATIONALITY_CATALOG,
  NATIONALITY_SUGGESTIONS,
  NationRegion,
} from '../data/nationalities';
import {
  CardDisplayMode,
  CardStats,
  CardTier,
  PlayerCard,
  Position,
} from '../types/fifa';
import { CardVisionError, extractCardDetailsFromImage } from '../utils/cardVision';
import {
  generateDefaultStatsForPosition,
  parseCardFilenameHint,
} from '../utils/chemistry';
import {
  POSITION_LABELS_EN,
  STAT_LABELS_EN,
  useLanguage,
} from '../utils/i18n';
import {
  getCardTierForOvr,
  getPlayerTypeFromOvr,
  PLAYER_TYPE_OPTIONS,
  PlayerTypeKey,
} from '../utils/playerType';
import { enhanceCardImage, processUploadedImage } from '../utils/storage';
import { ClubBadge } from './ClubBadge';
import { FifaCardView } from './FifaCardView';
import { NationFlag } from './NationFlag';

interface CardModalProps {
  initialCard?: PlayerCard | null;
  onClose: () => void;
  onSaveCards: (cards: PlayerCard[]) => void;
}

const POSITIONS: Position[] = [
  'GK',
  'CB',
  'LB',
  'RB',
  'CDM',
  'CM',
  'CAM',
  'LM',
  'RM',
  'LW',
  'RW',
  'CF',
  'ST',
];

function normalizeEditableTier(tier?: CardTier): CardTier {
  if (tier === 'icon' || tier === 'silver' || tier === 'bronze' || tier === 'gold') {
    return tier;
  }
  return 'gold';
}

function normalizeArabicAlif(value: string): string {
  return value.replace(/[أإآ]/g, 'ا');
}

interface DraftBatchItem {
  tempId: string;
  name: string;
  nationality: string;
  club: string;
  ovr: number;
  position: Position;
  tier: CardTier;
  displayMode: CardDisplayMode;
  imageUrl: string;
  stats: CardStats;
  isExtracting?: boolean;
  statsSource?: 'card' | 'manual';
  extractError?: string;
}

export const CardModal: React.FC<CardModalProps> = ({
  initialCard,
  onClose,
  onSaveCards,
}) => {
  const { isAr, t } = useLanguage();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isExtracting, setIsExtracting] = useState(false);
  const [statsSource, setStatsSource] = useState<'card' | 'manual' | null>(
    null
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Single edit/create state
  const [name, setName] = useState(initialCard?.name ?? '');
  const [cardLabel, setCardLabel] = useState(
    initialCard?.cardLabel ?? initialCard?.name ?? ''
  );
  const [ovr, setOvr] = useState(initialCard?.ovr ?? 86);
  const [position, setPosition] = useState<Position>(
    initialCard?.position ?? 'ST'
  );
  const [tier, setTier] = useState<CardTier>(normalizeEditableTier(initialCard?.tier));
  const [displayMode, setDisplayMode] = useState<CardDisplayMode>(
    initialCard?.displayMode ?? 'full-card'
  );
  const [club, setClub] = useState(initialCard?.club ?? '');
  const [nationality, setNationality] = useState(
    normalizeArabicAlif(initialCard?.nationality ?? '')
  );
  const [imageUrl, setImageUrl] = useState<string>(
    initialCard?.imageUrl ?? ''
  );
  const [isEnhancing, setIsEnhancing] = useState(false);
  const [enhanceBeforeUrl, setEnhanceBeforeUrl] = useState<string | null>(null);
  const [enhanceLevel, setEnhanceLevel] = useState(0);
  const [showOriginalPreview, setShowOriginalPreview] = useState(false);
  const [enhanceNotice, setEnhanceNotice] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [stats, setStats] = useState<CardStats>(
    initialCard?.stats ?? generateDefaultStatsForPosition('ST', 86)
  );

  // Multi-upload batch queue (when user drops >1 image)
  const [batchQueue, setBatchQueue] = useState<DraftBatchItem[]>([]);
  const [clubDropdownOpen, setClubDropdownOpen] = useState(false);
  const clubPickerRef = useRef<HTMLDivElement | null>(null);

  const [nationDropdownOpen, setNationDropdownOpen] = useState(false);
  const [nationRegionFilter, setNationRegionFilter] = useState<'all' | NationRegion>('all');
  const nationPickerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!clubDropdownOpen && !nationDropdownOpen) return;
    const handleOutsideClick = (event: MouseEvent) => {
      const target = event.target as Node;
      if (clubDropdownOpen && clubPickerRef.current && !clubPickerRef.current.contains(target)) {
        setClubDropdownOpen(false);
      }
      if (nationDropdownOpen && nationPickerRef.current && !nationPickerRef.current.contains(target)) {
        setNationDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [clubDropdownOpen, nationDropdownOpen]);

  const filteredClubOptions = useMemo(() => {
    const q = club.trim().toLowerCase().replace(/[أإآ]/g, 'ا');
    if (!q) return CLUB_CATALOG;
    return CLUB_CATALOG.filter(
      (entry) =>
        entry.name.toLowerCase().includes(q) ||
        entry.league.toLowerCase().includes(q) ||
        entry.code.toLowerCase().includes(q)
    );
  }, [club]);

  const filteredNationOptions = useMemo(() => {
    const q = nationality.trim().toLowerCase().replace(/[أإآ]/g, 'ا');
    return NATIONALITY_CATALOG.filter((entry) => {
      if (nationRegionFilter !== 'all' && entry.region !== nationRegionFilter) {
        return false;
      }
      if (!q) return true;
      return (
        entry.name.toLowerCase().includes(q) ||
        entry.nameEn.toLowerCase().includes(q) ||
        entry.code.toLowerCase().includes(q)
      );
    });
  }, [nationality, nationRegionFilter]);

  const runSingleCardExtraction = async (
    dataUrl: string,
    updateIdentity: boolean
  ) => {
    setIsExtracting(true);
    setErrorMsg(null);
    try {
      const extracted = await extractCardDetailsFromImage(dataUrl);
      setStats(extracted.stats);
      setStatsSource('card');
      if (updateIdentity) {
        const cleanExtractedName = extracted.name?.trim();
        if (
          cleanExtractedName &&
          !/^(unknown|player|n\/a|none|غير معروف|لاعب)$/i.test(cleanExtractedName)
        ) {
          setName(cleanExtractedName);
          if (!cardLabel.trim() || cardLabel.trim() === name.trim()) {
            setCardLabel(cleanExtractedName);
          }
        }
        if (extracted.nationality) {
          setNationality(normalizeArabicAlif(extracted.nationality));
        }
        if (extracted.club) setClub(extracted.club);
        setOvr(extracted.ovr);
        setPosition(extracted.position);
        setTier(getCardTierForOvr(extracted.ovr));
      }
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : t('تعذر قراءة الطاقات من صورة الكارت.', 'Could not scan stats from the card image.')
      );
    } finally {
      setIsExtracting(false);
    }
  };

  const handleFilesSelected = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setErrorMsg(null);

    try {
      const imageFiles = Array.from(files).filter((f) =>
        f.type.startsWith('image/')
      );
      if (imageFiles.length === 0) {
        setErrorMsg(
          t(
            'يرجى اختيار ملفات صور صالحة (PNG, JPG, WebP).',
            'Please choose valid image files (PNG, JPG, WebP).'
          )
        );
        return;
      }

      if (imageFiles.length === 1 && batchQueue.length === 0) {
        const file = imageFiles[0];
        const dataUrl = await processUploadedImage(file);
        const hint = parseCardFilenameHint(file.name);
        setImageUrl(dataUrl);
        setEnhanceBeforeUrl(null);
        setEnhanceLevel(0);
        setShowOriginalPreview(false);
        setEnhanceNotice(null);
        setDisplayMode('full-card');
        if (!initialCard && !name.trim() && hint.name !== 'لاعب جديد') {
          setName(hint.name);
        }
        await runSingleCardExtraction(dataUrl, !initialCard);
        return;
      } else {
        const items: DraftBatchItem[] = [];
        for (const file of imageFiles) {
          const dataUrl = await processUploadedImage(file);
          const hint = parseCardFilenameHint(file.name);
          const nextPos = hint.position ?? 'CM';
          const nextOvr = hint.ovr ?? 85;
          items.push({
            tempId: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            name: hint.name,
            nationality: '',
            club: '',
            ovr: nextOvr,
            position: nextPos,
            tier: 'gold',
            displayMode: 'full-card',
            imageUrl: dataUrl,
            stats: generateDefaultStatsForPosition(nextPos, nextOvr),
            isExtracting: true,
          });
        }
        setBatchQueue((prev) => [...prev, ...items]);

        // Extract printed stats sequentially and stop early on quota limit
        let quotaErrorMsg: string | null = null;
        for (const item of items) {
          if (quotaErrorMsg) {
            setBatchQueue((q) =>
              q.map((x) =>
                x.tempId === item.tempId
                  ? { ...x, isExtracting: false, extractError: quotaErrorMsg! }
                  : x
              )
            );
            continue;
          }
          try {
            const extracted = await extractCardDetailsFromImage(item.imageUrl);
            setBatchQueue((q) =>
              q.map((x) =>
                x.tempId === item.tempId
                  ? {
                      ...x,
                      name:
                        extracted.name &&
                        !/^(unknown|player|n\/a|none|غير معروف|لاعب)$/i.test(
                          extracted.name.trim()
                        )
                          ? extracted.name.trim()
                          : x.name,
                      nationality: extracted.nationality ?? x.nationality,
                      club: extracted.club ?? x.club,
                      ovr: extracted.ovr,
                      position: extracted.position,
                      tier: extracted.tier,
                      stats: extracted.stats,
                      statsSource: 'card',
                      isExtracting: false,
                      extractError: undefined,
                    }
                  : x
              )
            );
          } catch (err: unknown) {
            const msg =
              err instanceof Error
                ? err.message
                : t('تعذر قراءة الطاقات من الصورة', 'Failed to scan card stats');
            if (err instanceof CardVisionError && err.code === 'QUOTA_EXCEEDED') {
              quotaErrorMsg = msg;
              setErrorMsg(msg);
            }
            setBatchQueue((q) =>
              q.map((x) =>
                x.tempId === item.tempId
                  ? {
                      ...x,
                      isExtracting: false,
                      extractError: msg,
                    }
                  : x
              )
            );
          }
        }
        return;
      }
    } catch {
      setErrorMsg(
        t(
          'حدث خطا اثناء معالجة احدى الصور. حاول مرة اخرى.',
          'An error occurred while processing an image. Please try again.'
        )
      );
    }
  };

  const handleAutoStats = () => {
    setStats(generateDefaultStatsForPosition(position, ovr));
    setStatsSource('manual');
  };

  const handleSubmitSingle = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName =
      name.trim() || cardLabel.trim() || t('لاعب مخصص', 'Custom Player');
    const cleanLabel = cardLabel.trim();
    const card: PlayerCard = {
      id:
        initialCard?.id ??
        `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName,
      cardLabel: cleanLabel && cleanLabel !== cleanName ? cleanLabel : undefined,
      ovr: Math.max(40, Math.min(99, ovr)),
      position,
      tier,
      displayMode: imageUrl ? displayMode : 'portrait',
      imageUrl: imageUrl || undefined,
      club: club.trim() || undefined,
      nationality: normalizeArabicAlif(nationality).trim() || undefined,
      stats,
      isCustom: true,
      createdAt: initialCard?.createdAt ?? Date.now(),
    };
    onSaveCards([card]);
  };

  const handleSubmitBatch = () => {
    const cards: PlayerCard[] = batchQueue.map((item, idx) => ({
      id: `custom-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      name: item.name.trim() || t(`لاعب ${idx + 1}`, `Player ${idx + 1}`),
      ovr: Math.max(40, Math.min(99, item.ovr)),
      position: item.position,
      tier: item.tier,
      displayMode: item.displayMode,
      imageUrl: item.imageUrl,
      club: item.club.trim() || undefined,
      nationality: item.nationality.trim() || undefined,
      stats: item.stats,
      isCustom: true,
      createdAt: Date.now() + idx,
    }));
    onSaveCards(cards);
  };

  const handleEnhanceCard = async () => {
    if (!imageUrl || isEnhancing) return;
    setIsEnhancing(true);
    setEnhanceNotice(null);
    const originalSnapshot = enhanceBeforeUrl ?? imageUrl;
    try {
      const enhanced = await enhanceCardImage(imageUrl, {
        isSecondPass: enhanceLevel > 0,
      });
      if (!enhanceBeforeUrl) {
        setEnhanceBeforeUrl(originalSnapshot);
      }
      setImageUrl(enhanced);
      setEnhanceLevel((lvl) => lvl + 1);
      setShowOriginalPreview(false);
      setEnhanceNotice({
        type: 'ok',
        text: t(
          'تم تحسين جودة ووضوح الكارت — اضغط حفظ التعديلات للتطبيق.',
          'Card clarity enhanced — click Save Changes to keep it.'
        ),
      });
    } catch (err: unknown) {
      setEnhanceNotice({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : t('تعذر تحسين جودة الكارت.', 'Could not enhance card image.'),
      });
    } finally {
      setIsEnhancing(false);
    }
  };

  const handleRevertEnhancement = () => {
    if (!enhanceBeforeUrl) return;
    setImageUrl(enhanceBeforeUrl);
    setEnhanceBeforeUrl(null);
    setEnhanceLevel(0);
    setShowOriginalPreview(false);
    setEnhanceNotice(null);
  };

  const previewImageUrl =
    showOriginalPreview && enhanceBeforeUrl ? enhanceBeforeUrl : imageUrl;

  const previewCard: PlayerCard = {
    id: 'preview',
    name: name.trim() || t('اسم اللاعب', 'Player Name'),
    ovr,
    position,
    tier,
    displayMode: previewImageUrl ? displayMode : 'portrait',
    imageUrl: previewImageUrl || undefined,
    club: club.trim() || undefined,
    nationality: nationality.trim() || undefined,
    stats,
    isCustom: true,
    createdAt: Date.now(),
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-2 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-6xl max-h-[95vh] flex flex-col bg-[#131B24] border border-white/10 rounded-2xl overflow-hidden shadow-2xl">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <div className="flex items-center gap-3">
            <ImagePlus className="w-5 h-5 text-emerald-400" />
            <h2 className="text-lg font-display font-bold text-white">
              {batchQueue.length > 0
                ? t(`اضافة مجموعة كروت (${batchQueue.length} صور)`, `Batch Add Cards (${batchQueue.length} Images)`)
                : initialCard
                ? t('تعديل بيانات الكارت', 'Edit Card Details')
                : t('اضافة كارت فيفا جديد', 'Add New FIFA Card')}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('اغلاق', 'Close')}
            className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {batchQueue.length > 0 ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 bg-[#0B1117] border border-white/10 rounded-xl p-3.5">
                <div className="flex items-center gap-2 text-sm text-slate-300">
                  <Layers className="w-4 h-4 text-emerald-400" />
                  <span>
                    {t(
                      'تُقرا الطاقات والاسم والتقييم تلقائيا من صورة كل كارت، ويمكنك تعديل اي رقم قبل الحفظ.',
                      'Stats, name, and OVR are automatically read from each card image and can be adjusted before saving.'
                    )}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3 py-1.5 text-xs font-medium bg-white/10 hover:bg-white/15 text-white rounded-lg transition-colors whitespace-nowrap"
                >
                  {t('+ اضافة صور اخرى', '+ Add More Images')}
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {batchQueue.map((item, idx) => (
                  <div
                    key={item.tempId}
                    className="flex flex-col gap-2.5 p-3 bg-[#0B1117] border border-white/10 rounded-xl"
                  >
                    <div className="flex items-center gap-3">
                      <img
                        src={item.imageUrl}
                        alt={item.name}
                        className="w-16 h-22 object-contain rounded-lg bg-slate-900 shrink-0"
                      />
                      <div className="flex-1 min-w-0 space-y-2">
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={item.name}
                            onChange={(e) => {
                              const val = e.target.value;
                              setBatchQueue((q) =>
                                q.map((x, i) =>
                                  i === idx ? { ...x, name: val } : x
                                )
                              );
                            }}
                            placeholder={t('اسم اللاعب', 'Player Name')}
                            className="flex-1 min-w-0 px-2.5 py-1.5 text-sm bg-[#16202C] border border-white/10 rounded-lg text-white focus:outline-none focus:border-emerald-500"
                          />
                          {item.isExtracting && (
                            <Loader2 className="w-4 h-4 text-emerald-400 animate-spin shrink-0" />
                          )}
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                          <select
                            value={item.position}
                            onChange={(e) => {
                              const pos = e.target.value as Position;
                              setBatchQueue((q) =>
                                q.map((x, i) =>
                                  i === idx ? { ...x, position: pos } : x
                                )
                              );
                            }}
                            className="px-2 py-1.5 text-xs font-mono bg-[#16202C] border border-white/10 rounded-lg text-white focus:outline-none focus:border-emerald-500"
                          >
                            {POSITIONS.map((p) => (
                              <option key={p} value={p}>
                                {p}
                              </option>
                            ))}
                          </select>
                          <input
                            type="number"
                            min={40}
                            max={99}
                            value={item.ovr}
                            onChange={(e) => {
                              const val = Number(e.target.value);
                              setBatchQueue((q) =>
                                q.map((x, i) =>
                                  i === idx ? { ...x, ovr: val } : x
                                )
                              );
                            }}
                            className="px-2 py-1.5 text-xs font-mono tabular-nums bg-[#16202C] border border-white/10 rounded-lg text-amber-300 font-bold focus:outline-none focus:border-emerald-500"
                          />
                          <div className="flex items-center gap-1.5 px-2 py-1 bg-[#16202C] border border-white/10 focus-within:border-emerald-500 rounded-lg">
                            {item.nationality.trim() ? (
                              <NationFlag nation={item.nationality} size="xs" />
                            ) : (
                              <Globe className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                            )}
                            <input
                              type="text"
                              list="nationality-suggestions"
                              value={item.nationality}
                              onChange={(e) => {
                                const val = e.target.value;
                                setBatchQueue((q) =>
                                  q.map((x, i) =>
                                    i === idx ? { ...x, nationality: val } : x
                                  )
                                );
                              }}
                              placeholder={t('الجنسية', 'Nation')}
                              className="w-full min-w-0 bg-transparent text-xs text-white placeholder:text-slate-500 focus:outline-none"
                            />
                          </div>
                          <div className="flex items-center gap-1.5 px-2 py-1 bg-[#16202C] border border-white/10 focus-within:border-emerald-500 rounded-lg">
                            {item.club.trim() ? (
                              <ClubBadge club={item.club} size="xs" />
                            ) : (
                              <Shield className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                            )}
                            <input
                              type="text"
                              list="club-suggestions"
                              value={item.club}
                              onChange={(e) => {
                                const val = e.target.value;
                                setBatchQueue((q) =>
                                  q.map((x, i) =>
                                    i === idx ? { ...x, club: val } : x
                                  )
                                );
                              }}
                              placeholder={t('النادي', 'Club')}
                              className="w-full min-w-0 bg-transparent text-xs text-white placeholder:text-slate-500 focus:outline-none"
                            />
                          </div>
                          <select
                            value={item.displayMode}
                            onChange={(e) => {
                              const mode = e.target.value as CardDisplayMode;
                              setBatchQueue((q) =>
                                q.map((x, i) =>
                                  i === idx ? { ...x, displayMode: mode } : x
                                )
                              );
                            }}
                            className="px-2 py-1.5 text-xs bg-[#16202C] border border-white/10 rounded-lg text-slate-200 focus:outline-none focus:border-emerald-500"
                          >
                            <option value="full-card">{t('كارت كامل', 'Full Card')}</option>
                            <option value="portrait">{t('بورتريه', 'Portrait')}</option>
                          </select>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setBatchQueue((q) => q.filter((_, i) => i !== idx))
                        }
                        aria-label={t('ازالة', 'Remove')}
                        className="p-2 text-slate-400 hover:text-rose-400 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    {/* 6 Extracted Stats Row */}
                    <div
                      dir="ltr"
                      className="grid grid-cols-6 gap-1.5 pt-2 border-t border-white/10"
                    >
                      {getCardStatFields(item.position).map(({ key: statKey, short: label }) => (
                        <div key={statKey} className="flex flex-col items-center">
                          <span className="text-[10px] font-mono text-slate-400">
                            {label}
                          </span>
                          <input
                            type="number"
                            min={1}
                            max={99}
                            value={item.stats[statKey]}
                            onChange={(e) => {
                              const val = Number(e.target.value);
                              setBatchQueue((q) =>
                                q.map((x, i) =>
                                  i === idx
                                    ? {
                                        ...x,
                                        statsSource: 'manual',
                                        stats: { ...x.stats, [statKey]: val },
                                      }
                                    : x
                                )
                              );
                            }}
                            className="w-full mt-0.5 px-1 py-1 text-center text-xs font-mono font-bold tabular-nums bg-[#16202C] border border-white/10 rounded text-white focus:outline-none focus:border-emerald-500"
                          />
                        </div>
                      ))}
                    </div>

                    {item.extractError && (
                      <p className="text-[11px] text-rose-300">
                        {item.extractError}
                      </p>
                    )}
                    {item.statsSource === 'card' && !item.isExtracting && (
                      <p className="text-[11px] text-emerald-400">
                        {t('تمت قراءة الطاقات المكتوبة على الكارت', 'Printed card stats extracted')}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <form
              id="card-editor-form"
              onSubmit={handleSubmitSingle}
              className="grid grid-cols-1 lg:grid-cols-12 gap-6"
            >
              {/* Preview Column */}
              <div className="lg:col-span-4 xl:col-span-3 flex flex-col items-center gap-4 bg-[#0B1117] border border-white/10 rounded-xl p-5">
                <div className="flex flex-col items-center">
                  <div className="relative">
                    <FifaCardView card={previewCard} size="lg" />
                    {enhanceBeforeUrl && (
                      <span
                        className={`pointer-events-none absolute top-2 start-2 px-2 py-0.5 rounded text-[11px] font-bold shadow ${
                          showOriginalPreview
                            ? 'bg-slate-900/90 text-slate-200 border border-white/15'
                            : 'bg-emerald-600/90 text-white border border-emerald-300/40'
                        }`}
                      >
                        {showOriginalPreview
                          ? t('الأصل', 'Original')
                          : t('محسّن', 'Enhanced')}
                      </span>
                    )}
                  </div>
                  <div
                    className="w-[208px] mt-2 flex items-center gap-1.5 px-2.5 py-1.5 bg-[#131B24] border border-white/15 focus-within:border-emerald-500 rounded-xl transition-colors"
                    title={t('تعديل الاسم الظاهر اسفل الكارت', 'Edit card label')}
                  >
                    <input
                      type="text"
                      value={cardLabel}
                      maxLength={80}
                      onChange={(e) => setCardLabel(e.target.value)}
                      placeholder={t('الاسم اسفل الكارت', 'Card Label')}
                      aria-label={t('الاسم اسفل الكارت', 'Card Label')}
                      className="w-full bg-transparent text-center text-sm font-display font-bold text-white placeholder:text-slate-500 focus:outline-none"
                    />
                    <Pencil className="w-3.5 h-3.5 text-slate-400 shrink-0 pointer-events-none" />
                  </div>
                </div>

                {imageUrl && (
                  <div className="w-full space-y-2.5">
                    <div className="space-y-2">
                      <label className="block text-xs text-slate-400">
                        {t('طريقة عرض الصورة', 'Image Display Mode')}
                      </label>
                      <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#16202C] rounded-lg">
                        <button
                          type="button"
                          onClick={() => setDisplayMode('full-card')}
                          className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                            displayMode === 'full-card'
                              ? 'bg-emerald-600 text-white'
                              : 'text-slate-300 hover:text-white'
                          }`}
                        >
                          {t('كارت فيفا كامل', 'Full FIFA Card')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setDisplayMode('portrait')}
                          className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                            displayMode === 'portrait'
                              ? 'bg-emerald-600 text-white'
                              : 'text-slate-300 hover:text-white'
                          }`}
                        >
                          {t('صورة داخل اطار', 'Framed Portrait')}
                        </button>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-white/10 space-y-2">
                      <button
                        type="button"
                        disabled={isEnhancing || isExtracting || enhanceLevel >= 2}
                        onClick={handleEnhanceCard}
                        className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-amber-200 transition-colors disabled:opacity-55 disabled:cursor-not-allowed"
                      >
                        {isEnhancing ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {isEnhancing
                            ? t('جارٍ توضيح الكارت...', 'Enhancing card...')
                            : enhanceLevel === 0
                            ? t('تحسين جودة ووضوح الكارت', 'Enhance Card Clarity')
                            : enhanceLevel === 1
                            ? t('تحسين إضافي للوضوح', 'Enhance Further')
                            : t('تم الوصول لأعلى وضوح', 'Max Clarity Applied')}
                        </span>
                      </button>

                      {enhanceBeforeUrl && (
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={() => setShowOriginalPreview((v) => !v)}
                            className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-medium border transition-colors ${
                              showOriginalPreview
                                ? 'bg-slate-700/80 border-white/25 text-white'
                                : 'bg-[#16202C] hover:bg-[#1E2A38] border-white/10 text-slate-300'
                            }`}
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>
                              {showOriginalPreview
                                ? t('عرض المحسّن', 'Show Enhanced')
                                : t('عرض الأصل', 'Show Original')}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={handleRevertEnhancement}
                            className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-medium bg-[#16202C] hover:bg-rose-500/15 border border-white/10 hover:border-rose-400/35 text-slate-300 hover:text-rose-200 transition-colors"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>{t('تراجع للأصل', 'Revert')}</span>
                          </button>
                        </div>
                      )}

                      {enhanceNotice && (
                        <p
                          className={`text-[11px] leading-relaxed text-center px-2 py-1.5 rounded-lg border ${
                            enhanceNotice.type === 'ok'
                              ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-200'
                              : 'bg-rose-500/10 border-rose-500/25 text-rose-200'
                          }`}
                        >
                          {enhanceNotice.text}
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Fields Column */}
              <div className="lg:col-span-8 xl:col-span-9 space-y-5">
                {errorMsg && (
                  <div className="p-3 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-200 text-sm">
                    {errorMsg}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      {t('اسم اللاعب', 'Player Name')}
                    </label>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder={t('مثال: كيليان مبابي', 'e.g. Kylian Mbappe')}
                      className="w-full px-3.5 py-2.5 text-sm bg-[#0B1117] border border-white/10 rounded-xl text-white focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div ref={nationPickerRef} className="relative">
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      {t('الجنسية', 'Nationality')}
                    </label>
                    <div className="flex items-center gap-2 px-3 py-2 bg-[#0B1117] border border-white/10 focus-within:border-emerald-500 rounded-xl transition-colors">
                      {nationality.trim() ? (
                        <NationFlag nation={nationality} size="sm" />
                      ) : (
                        <Globe className="w-4 h-4 text-slate-500 shrink-0" />
                      )}
                      <input
                        type="text"
                        value={normalizeArabicAlif(nationality)}
                        onFocus={() => setNationDropdownOpen(true)}
                        onChange={(e) => {
                          setNationality(normalizeArabicAlif(e.target.value));
                          setNationDropdownOpen(true);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') {
                            setNationDropdownOpen(false);
                          }
                        }}
                        placeholder={t('مثال: مصر / فرنسا', 'e.g. Egypt / France')}
                        className="w-full min-w-0 bg-transparent text-sm text-white placeholder:text-slate-500 focus:outline-none"
                      />
                      {nationality.trim() && (
                        <button
                          type="button"
                          onClick={() => {
                            setNationality('');
                            setNationDropdownOpen(true);
                          }}
                          aria-label={t('مسح الجنسية', 'Clear nationality')}
                          className="text-slate-400 hover:text-white transition-colors shrink-0"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setNationDropdownOpen((o) => !o)}
                        aria-label={t('عرض قائمة الجنسيات', 'Toggle nationalities list')}
                        className="text-slate-400 hover:text-white transition-colors shrink-0"
                      >
                        <ChevronDown
                          className={`w-4 h-4 transition-transform ${
                            nationDropdownOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </button>
                    </div>

                    {nationDropdownOpen && (
                      <div className="absolute z-40 mt-1.5 inset-x-0 min-w-[290px] bg-[#0F1722] border border-white/15 rounded-xl shadow-2xl overflow-hidden">
                        <div className="grid grid-cols-5 gap-1 p-1.5 bg-[#090E15] border-b border-white/10">
                          {(
                            [
                              { id: 'all', label: t('الكل', 'All') },
                              { id: 'arab-africa', label: t('عرب/افريقيا', 'Arab/AF') },
                              { id: 'europe', label: t('اوروبا', 'Europe') },
                              { id: 'americas', label: t('امريكا', 'Americas') },
                              { id: 'asia-oceania', label: t('اسيا', 'Asia') },
                            ] as const
                          ).map((tab) => (
                            <button
                              key={tab.id}
                              type="button"
                              onClick={() => setNationRegionFilter(tab.id)}
                              className={`py-1 px-1 text-[10px] font-semibold rounded-lg transition-colors whitespace-nowrap ${
                                nationRegionFilter === tab.id
                                  ? 'bg-emerald-600 text-white'
                                  : 'text-slate-400 hover:text-white hover:bg-white/5'
                              }`}
                            >
                              {tab.label}
                            </button>
                          ))}
                        </div>

                        <div className="max-h-64 overflow-y-auto divide-y divide-white/5">
                          {filteredNationOptions.length === 0 ? (
                            <div className="px-3 py-4 text-center text-xs text-slate-400">
                              {t(
                                'لا توجد جنسية مطابقة، يمكنك كتابة الجنسية مباشرة.',
                                'No matching nationality found; you can type any custom name.'
                              )}
                            </div>
                          ) : (
                            filteredNationOptions.map((entry) => (
                              <button
                                key={entry.code}
                                type="button"
                                onClick={() => {
                                  setNationality(entry.name);
                                  setNationDropdownOpen(false);
                                }}
                                className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-start hover:bg-emerald-500/15 transition-colors ${
                                  nationality.trim() === entry.name
                                    ? 'bg-emerald-500/10'
                                    : ''
                                }`}
                              >
                                <span className="flex items-center gap-2 min-w-0">
                                  <NationFlag nation={entry.name} size="sm" />
                                  <span className="text-xs font-medium text-white truncate">
                                    {isAr ? entry.name : entry.nameEn}
                                  </span>
                                </span>
                                <span className="text-[10px] font-mono text-slate-400 shrink-0">
                                  {entry.code}
                                </span>
                              </button>
                            ))
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                  <div ref={clubPickerRef} className="relative">
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      {t('النادي', 'Club')}
                    </label>
                    <div className="flex items-center gap-2 px-3 py-2 bg-[#0B1117] border border-white/10 focus-within:border-emerald-500 rounded-xl transition-colors">
                      {club.trim() ? (
                        <ClubBadge club={club} size="sm" />
                      ) : (
                        <Shield className="w-4 h-4 text-slate-500 shrink-0" />
                      )}
                      <input
                        type="text"
                        value={club}
                        onFocus={() => setClubDropdownOpen(true)}
                        onChange={(e) => {
                          setClub(e.target.value);
                          setClubDropdownOpen(true);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') {
                            setClubDropdownOpen(false);
                          }
                        }}
                        placeholder={t('مثال: ريال مدريد', 'e.g. Real Madrid')}
                        className="w-full min-w-0 bg-transparent text-sm text-white placeholder:text-slate-500 focus:outline-none"
                      />
                      {club.trim() && (
                        <button
                          type="button"
                          onClick={() => {
                            setClub('');
                            setClubDropdownOpen(true);
                          }}
                          aria-label={t('مسح النادي', 'Clear club')}
                          className="text-slate-400 hover:text-white transition-colors shrink-0"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setClubDropdownOpen((o) => !o)}
                        aria-label={t('عرض قائمة الاندية', 'Toggle club list')}
                        className="text-slate-400 hover:text-white transition-colors shrink-0"
                      >
                        <ChevronDown
                          className={`w-4 h-4 transition-transform ${
                            clubDropdownOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </button>
                    </div>

                    {clubDropdownOpen && (
                      <div className="absolute z-40 mt-1.5 inset-x-0 min-w-[310px] bg-[#0F1722] border border-white/15 rounded-xl shadow-2xl overflow-hidden">
                        <div className="max-h-72 overflow-y-auto divide-y divide-white/5">
                          {filteredClubOptions.length === 0 ? (
                            <div className="px-3 py-4 text-center text-xs text-slate-400">
                              {t(
                                'لا يوجد نادٍ مطابق، يمكنك كتابة اسم النادي مباشرة.',
                                'No matching club found; you can type any custom name.'
                              )}
                            </div>
                          ) : (
                            filteredClubOptions.map((entry) => (
                              <button
                                key={`${entry.name}-${entry.league}`}
                                type="button"
                                onClick={() => {
                                  setClub(entry.name);
                                  setClubDropdownOpen(false);
                                }}
                                className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-start hover:bg-emerald-500/15 transition-colors ${
                                  club.trim() === entry.name
                                    ? 'bg-emerald-500/10'
                                    : ''
                                }`}
                              >
                                <span className="flex items-center gap-2 min-w-0">
                                  <ClubBadge club={entry.name} size="sm" />
                                  <span className="text-xs font-medium text-white truncate">
                                    {entry.name}
                                  </span>
                                </span>
                                <span className="text-[10px] text-slate-400 shrink-0 truncate max-w-[115px]">
                                  {entry.league}
                                </span>
                              </button>
                            ))
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      {t('المركز الاساسي', 'Primary Position')}
                    </label>
                    <select
                      value={position}
                      onChange={(e) => {
                        const nextPos = e.target.value as Position;
                        setPosition(nextPos);
                        if (!initialCard && statsSource !== 'card') {
                          setStats(
                            generateDefaultStatsForPosition(nextPos, ovr)
                          );
                        }
                      }}
                      className="w-full px-3.5 py-2.5 text-sm bg-[#0B1117] border border-white/10 rounded-xl text-white focus:outline-none focus:border-emerald-500"
                    >
                      {POSITIONS.map((p) => (
                        <option key={p} value={p}>
                          {p} — {isAr ? POSITION_LABELS_AR[p].replace(/[أإآ]/g, 'ا') : POSITION_LABELS_EN[p]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      {t('التقييم العام (OVR)', 'Overall Rating (OVR)')}
                    </label>
                    <input
                      type="number"
                      min={40}
                      max={99}
                      value={ovr}
                      onChange={(e) => {
                        const nextOvr = Number(e.target.value);
                        setOvr(nextOvr);
                        if (!Number.isNaN(nextOvr) && nextOvr >= 40) {
                          setTier(getCardTierForOvr(nextOvr));
                          if (!initialCard && statsSource !== 'card') {
                            setStats(
                              generateDefaultStatsForPosition(position, nextOvr)
                            );
                          }
                        }
                      }}
                      className="w-full px-3.5 py-2.5 text-sm font-mono font-bold tabular-nums bg-[#0B1117] border border-white/10 rounded-xl text-amber-300 focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      {t('نوع اللاعب', 'Player Type')}
                    </label>
                    <select
                      value={getPlayerTypeFromOvr(ovr)}
                      onChange={(e) => {
                        const selectedType = PLAYER_TYPE_OPTIONS.find(
                          (opt) => opt.value === (e.target.value as PlayerTypeKey)
                        );
                        if (!selectedType) return;
                        setOvr(selectedType.defaultOvr);
                        setTier(selectedType.cardTier);
                        if (!initialCard && statsSource !== 'card') {
                          setStats(
                            generateDefaultStatsForPosition(
                              position,
                              selectedType.defaultOvr
                            )
                          );
                        }
                      }}
                      className="w-full px-3.5 py-2.5 text-sm bg-[#0B1117] border border-white/10 rounded-xl text-white focus:outline-none focus:border-emerald-500"
                    >
                      {PLAYER_TYPE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {isAr ? opt.labelAr : opt.labelEn}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* 6 Core Attributes — Focused Element */}
                <div className="bg-[#0B1117] border border-white/10 rounded-xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-white">
                        {t('الطاقات الستة للكارت', '6 Core Attributes')}
                      </span>
                      {statsSource === 'card' && (
                        <span className="text-[11px] text-emerald-400">
                          {t('· مقروءة من صورة الكارت', '· Scanned from card')}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {imageUrl && (
                        <button
                          type="button"
                          disabled={isExtracting}
                          onClick={() =>
                            runSingleCardExtraction(imageUrl, true)
                          }
                          className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:text-white bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
                        >
                          {isExtracting ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <ScanText className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {isExtracting
                              ? t('جارٍ قراءة الطاقات...', 'Scanning stats...')
                              : t('قراءة الطاقات من الكارت', 'Scan Card Stats')}
                          </span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleAutoStats}
                        className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-300 hover:text-emerald-200 bg-emerald-500/10 hover:bg-emerald-500/20 rounded-lg transition-colors whitespace-nowrap"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>{t('توليد تلقائي حسب المركز', 'Auto-Fill by Position')}</span>
                      </button>
                    </div>
                  </div>

                  <div dir="ltr" className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {getCardStatFields(position).map(({ key, short, labelAr }) => (
                      <div key={key} className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="text-slate-300 font-mono">
                            {isAr ? labelAr.replace(/[أإآ]/g, 'ا') : STAT_LABELS_EN[short] ?? short}
                          </span>
                          <input
                            type="number"
                            min={1}
                            max={99}
                            value={stats[key]}
                            onChange={(e) => {
                              setStatsSource('manual');
                              setStats((s) => ({
                                ...s,
                                [key]: Number(e.target.value),
                              }));
                            }}
                            className="w-12 px-1.5 py-0.5 text-center font-mono font-bold tabular-nums text-white bg-[#16202C] border border-white/10 rounded focus:outline-none focus:border-emerald-500"
                          />
                        </div>
                        <input
                          type="range"
                          min={1}
                          max={99}
                          value={stats[key]}
                          onChange={(e) => {
                            setStatsSource('manual');
                            setStats((s) => ({
                              ...s,
                              [key]: Number(e.target.value),
                            }));
                          }}
                          className="w-full accent-emerald-500 cursor-pointer"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </form>
          )}
        </div>

        <datalist id="nationality-suggestions">
          {NATIONALITY_SUGGESTIONS.map((country) => (
            <option key={country} value={country} />
          ))}
        </datalist>

        <datalist id="club-suggestions">
          {CLUB_SUGGESTIONS.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => {
            handleFilesSelected(e.target.files);
            e.target.value = '';
          }}
        />

        {/* Modal Footer */}
        <div className="flex items-center justify-between gap-3 px-6 py-4 border-t border-white/10 bg-[#0F161E]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-300 hover:text-white rounded-lg hover:bg-white/5 transition-colors whitespace-nowrap"
          >
            {t('الغاء', 'Cancel')}
          </button>

          {batchQueue.length > 0 ? (
            <button
              type="button"
              disabled={batchQueue.some((i) => i.isExtracting)}
              onClick={handleSubmitBatch}
              className="px-5 py-2 text-sm font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl transition-colors whitespace-nowrap disabled:opacity-60"
            >
              {batchQueue.some((i) => i.isExtracting)
                ? t('جارٍ قراءة طاقات الكروت...', 'Scanning card stats...')
                : t(`حفظ ${batchQueue.length} كروت في المكتبة`, `Save ${batchQueue.length} Cards to Library`)}
            </button>
          ) : (
            <button
              type="submit"
              form="card-editor-form"
              disabled={isExtracting || isEnhancing}
              className="px-5 py-2 text-sm font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl transition-colors whitespace-nowrap disabled:opacity-60"
            >
              {initialCard ? t('حفظ التعديلات', 'Save Changes') : t('اضافة الكارت', 'Add Card')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
