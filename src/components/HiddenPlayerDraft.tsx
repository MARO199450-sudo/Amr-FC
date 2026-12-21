import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  FastForward,
  HelpCircle,
  Play,
  RotateCcw,
  Shield,
  Sparkles,
  Swords,
  Users,
} from 'lucide-react';
import {
  FORMATION_LIST,
  getFormationDef,
  POSITION_GROUPS,
  POSITION_LABELS_AR,
  TACTICAL_STYLE_INFO,
} from '../data/formations';
import { STADIUM_PITCH_IMAGE } from '../data/starterData';
import {
  FormationId,
  PlayerCard,
  Position,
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
  POSITION_LABELS_EN,
  TACTICAL_STYLE_EN,
  useLanguage,
} from '../utils/i18n';
import {
  HiddenDraftTeamConfig,
  loadHiddenDraftState,
  saveHiddenDraftState,
  StoredHiddenDraftResolution,
  StoredHiddenDraftRound,
} from '../utils/storage';
import { FifaCardView } from './FifaCardView';

interface HiddenPlayerDraftProps {
  cards: PlayerCard[];
  onStartMatch: (options: {
    squadA: Squad;
    squadB: Squad;
    mode: 'setup' | 'live' | 'instant';
  }) => void;
}

interface DraftRoundPair {
  slotIndex: number;
  role: Position;
  slotLabel: string;
  visibleCard: PlayerCard;
  hiddenCard: PlayerCard;
  visibleOnFirstSide: boolean;
}

interface RoundResolution {
  pickerSide: 'A' | 'B';
  pickedChoice: 'visible' | 'hidden';
  cardForA: PlayerCard;
  cardForB: PlayerCard;
}

type TurnMode = 'alternate' | 'always-a';

function shuffleItems<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function pickTwoForPosition(
  pool: PlayerCard[],
  takenIds: Set<string>,
  role: Position
): [PlayerCard, PlayerCard] | null {
  const remaining = pool.filter((c) => !takenIds.has(c.id));
  if (remaining.length < 2) return null;

  const exact = remaining.filter((c) => c.position === role);
  const close = remaining.filter(
    (c) => c.position !== role && getPositionFit(c.position, role) === 'close'
  );
  const sameGroup = remaining.filter(
    (c) =>
      c.position !== role &&
      getPositionFit(c.position, role) === 'out' &&
      POSITION_GROUPS[c.position] === POSITION_GROUPS[role]
  );
  const isGk = role === 'GK';
  const restPreferred = remaining.filter(
    (c) =>
      c.position !== role &&
      getPositionFit(c.position, role) === 'out' &&
      POSITION_GROUPS[c.position] !== POSITION_GROUPS[role] &&
      (isGk ? c.position === 'GK' : c.position !== 'GK')
  );
  const fallbackAny = remaining.filter(
    (c) =>
      !exact.includes(c) &&
      !close.includes(c) &&
      !sameGroup.includes(c) &&
      !restPreferred.includes(c)
  );

  const ordered = [
    ...shuffleItems(exact),
    ...shuffleItems(close),
    ...shuffleItems(sameGroup),
    ...shuffleItems(restPreferred),
    ...shuffleItems(fallbackAny),
  ];

  const first = ordered[0];
  const second = ordered[1];
  if (!first || !second) return null;
  takenIds.add(first.id);
  takenIds.add(second.id);
  return [first, second];
}

function buildDraftRounds(cards: PlayerCard[], formationId: FormationId): DraftRoundPair[] {
  const formation = getFormationDef(formationId);
  const takenIds = new Set<string>();
  const pairs: DraftRoundPair[] = [];

  // Process scarce roles (GK & specific positions) first so late rounds keep accurate position matches,
  // then sort back into pitch slot order (0..10) for gameplay progression.
  const indexedSlots = formation.slots.map((slot, idx) => {
    const exactCount = cards.filter((c) => c.position === slot.role).length;
    return { slot, idx, exactCount };
  });

  const sortedByScarcity = [...indexedSlots].sort((a, b) => a.exactCount - b.exactCount);
  const slotMap = new Map<number, DraftRoundPair>();

  for (const { slot, idx } of sortedByScarcity) {
    const picked = pickTwoForPosition(cards, takenIds, slot.role);
    if (!picked) continue;
    const [card1, card2] = picked;
    // Randomly decide which of the two selected cards is visible vs hidden
    const firstIsVisible = Math.random() >= 0.5;
    slotMap.set(idx, {
      slotIndex: idx,
      role: slot.role,
      slotLabel: slot.label,
      visibleCard: firstIsVisible ? card1 : card2,
      hiddenCard: firstIsVisible ? card2 : card1,
      visibleOnFirstSide: Math.random() >= 0.5,
    });
  }

  for (let i = 0; i < formation.slots.length; i++) {
    const entry = slotMap.get(i);
    if (entry) pairs.push(entry);
  }
  return pairs;
}

function restoreRoundsFromStorage(
  storedRounds: StoredHiddenDraftRound[] | undefined,
  cardsMap: Map<string, PlayerCard>,
  formationId: FormationId
): DraftRoundPair[] | null {
  if (!Array.isArray(storedRounds) || storedRounds.length === 0) return null;
  const formation = getFormationDef(formationId);
  const restored: DraftRoundPair[] = [];
  for (const r of storedRounds) {
    const visibleCard = cardsMap.get(r.visibleCardId);
    const hiddenCard = cardsMap.get(r.hiddenCardId);
    const slot = formation.slots[r.slotIndex];
    if (!visibleCard || !hiddenCard || !slot || slot.role !== r.role) {
      return null;
    }
    restored.push({
      slotIndex: r.slotIndex,
      role: r.role,
      slotLabel: r.slotLabel,
      visibleCard,
      hiddenCard,
      visibleOnFirstSide: Boolean(r.visibleOnFirstSide),
    });
  }
  return restored;
}

function restoreResolutionsFromStorage(
  storedRes: Record<number, StoredHiddenDraftResolution> | undefined,
  cardsMap: Map<string, PlayerCard>,
  validSlotIndices: Set<number>
): Record<number, RoundResolution> {
  if (!storedRes || typeof storedRes !== 'object') return {};
  const result: Record<number, RoundResolution> = {};
  Object.entries(storedRes).forEach(([slotKey, item]) => {
    const slotIdx = Number(slotKey);
    if (!validSlotIndices.has(slotIdx) || !item) return;
    const cardForA = cardsMap.get(item.cardForAId);
    const cardForB = cardsMap.get(item.cardForBId);
    if (!cardForA || !cardForB) return;
    result[slotIdx] = {
      pickerSide: item.pickerSide === 'B' ? 'B' : 'A',
      pickedChoice: item.pickedChoice === 'hidden' ? 'hidden' : 'visible',
      cardForA,
      cardForB,
    };
  });
  return result;
}

export const HiddenPlayerDraft: React.FC<HiddenPlayerDraftProps> = ({
  cards,
  onStartMatch,
}) => {
  const { isAr, dir, t } = useLanguage();

  const cardsById = useMemo(() => {
    const map = new Map<string, PlayerCard>();
    cards.forEach((c) => map.set(c.id, c));
    return map;
  }, [cards]);

  const [initialSaved] = useState(() => loadHiddenDraftState());

  const [teamA, setTeamA] = useState<HiddenDraftTeamConfig>(() => ({
    id: 'hidden-draft-team-1',
    name: initialSaved?.teamA?.name || (isAr ? 'فريق الخفي 1' : 'Draft Team 1'),
    accentColor: initialSaved?.teamA?.accentColor || '#10B981',
    tacticalStyle: initialSaved?.teamA?.tacticalStyle || 'balanced',
  }));
  const [teamB, setTeamB] = useState<HiddenDraftTeamConfig>(() => ({
    id: 'hidden-draft-team-2',
    name: initialSaved?.teamB?.name || (isAr ? 'فريق الخفي 2' : 'Draft Team 2'),
    accentColor: initialSaved?.teamB?.accentColor || '#3B82F6',
    tacticalStyle: initialSaved?.teamB?.tacticalStyle || 'balanced',
  }));
  const [draftFormation, setDraftFormation] = useState<FormationId>(
    () => initialSaved?.formation ?? '4-3-3'
  );
  const [turnMode, setTurnMode] = useState<TurnMode>(
    () => initialSaved?.turnMode ?? 'alternate'
  );
  const [rounds, setRounds] = useState<DraftRoundPair[]>(() => {
    const initForm = initialSaved?.formation ?? '4-3-3';
    const initialMap = new Map<string, PlayerCard>();
    cards.forEach((c) => initialMap.set(c.id, c));
    const restored = restoreRoundsFromStorage(initialSaved?.rounds, initialMap, initForm);
    return restored ?? buildDraftRounds(cards, initForm);
  });
  const [currentRoundIdx, setCurrentRoundIdx] = useState<number>(() => {
    const savedIdx = initialSaved?.currentRoundIdx ?? 0;
    return Number.isFinite(savedIdx) && savedIdx >= 0 ? savedIdx : 0;
  });
  const [resolutions, setResolutions] = useState<Record<number, RoundResolution>>(() => {
    const initialMap = new Map<string, PlayerCard>();
    cards.forEach((c) => initialMap.set(c.id, c));
    const initForm = initialSaved?.formation ?? '4-3-3';
    const restoredRounds = restoreRoundsFromStorage(initialSaved?.rounds, initialMap, initForm);
    if (!restoredRounds) return {};
    const validSlots = new Set(restoredRounds.map((r) => r.slotIndex));
    return restoreResolutionsFromStorage(initialSaved?.resolutions, initialMap, validSlots);
  });

  const squadA = teamA;
  const squadB = teamB;
  const formationDef = getFormationDef(draftFormation);

  const startNewDraft = (targetFormation: FormationId = draftFormation) => {
    setRounds(buildDraftRounds(cards, targetFormation));
    setCurrentRoundIdx(0);
    setResolutions({});
  };

  // Restore or rebuild draft rounds when card library hydrates asynchronously
  useEffect(() => {
    if (rounds.length === 0 && cards.length >= 2) {
      const saved = loadHiddenDraftState();
      const restored = restoreRoundsFromStorage(saved?.rounds, cardsById, draftFormation);
      if (restored && restored.length > 0) {
        const validSlots = new Set(restored.map((r) => r.slotIndex));
        setRounds(restored);
        setResolutions(restoreResolutionsFromStorage(saved?.resolutions, cardsById, validSlots));
        setCurrentRoundIdx(
          Math.min(Math.max(0, saved?.currentRoundIdx ?? 0), restored.length - 1)
        );
      } else {
        startNewDraft(draftFormation);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cards.length]);

  // Keep currentRoundIdx within bounds
  useEffect(() => {
    if (rounds.length > 0 && currentRoundIdx >= rounds.length) {
      setCurrentRoundIdx(rounds.length - 1);
    }
  }, [rounds.length, currentRoundIdx]);

  const totalRounds = rounds.length;
  const isCompleted = totalRounds > 0 && Object.keys(resolutions).length >= totalRounds;
  const activeRound = rounds[currentRoundIdx];
  const activeResolution = activeRound ? resolutions[activeRound.slotIndex] : undefined;

  const getPickerForRound = (roundOrderIdx: number): 'A' | 'B' => {
    if (turnMode === 'always-a') return 'A';
    return roundOrderIdx % 2 === 0 ? 'A' : 'B';
  };

  const currentPickerSide = getPickerForRound(currentRoundIdx);

  const handlePickChoice = (choice: 'visible' | 'hidden') => {
    if (!activeRound || activeResolution) return;
    const picker = currentPickerSide;
    const chosenCard = choice === 'visible' ? activeRound.visibleCard : activeRound.hiddenCard;
    const otherCard = choice === 'visible' ? activeRound.hiddenCard : activeRound.visibleCard;

    const cardForA = picker === 'A' ? chosenCard : otherCard;
    const cardForB = picker === 'B' ? chosenCard : otherCard;

    setResolutions((prev) => ({
      ...prev,
      [activeRound.slotIndex]: {
        pickerSide: picker,
        pickedChoice: choice,
        cardForA,
        cardForB,
      },
    }));
  };

  const handleNextRound = () => {
    if (currentRoundIdx + 1 < totalRounds) {
      setCurrentRoundIdx((prev) => prev + 1);
    }
  };

  const handleAutoCompleteRemaining = () => {
    if (totalRounds === 0) return;
    const nextRes: Record<number, RoundResolution> = { ...resolutions };
    rounds.forEach((round, rIdx) => {
      if (nextRes[round.slotIndex]) return;
      const picker = getPickerForRound(rIdx);
      const choice: 'visible' | 'hidden' = Math.random() >= 0.5 ? 'visible' : 'hidden';
      const chosenCard = choice === 'visible' ? round.visibleCard : round.hiddenCard;
      const otherCard = choice === 'visible' ? round.hiddenCard : round.visibleCard;
      nextRes[round.slotIndex] = {
        pickerSide: picker,
        pickedChoice: choice,
        cardForA: picker === 'A' ? chosenCard : otherCard,
        cardForB: picker === 'B' ? chosenCard : otherCard,
      };
    });
    setResolutions(nextRes);
    setCurrentRoundIdx(totalRounds - 1);
  };

  // Construct independent Hidden Draft Squad A & Squad B previews (completely separate from Squad Builder)
  const draftedSquadA: Squad = useMemo(() => {
    const starters = Array<string | null>(11).fill(null);
    Object.entries(resolutions).forEach(([slotIdxStr, res]) => {
      const idx = Number(slotIdxStr);
      if (idx >= 0 && idx < 11) {
        starters[idx] = res.cardForA.id;
      }
    });
    return {
      id: teamA.id,
      name: teamA.name.trim() || (isAr ? 'فريق الخفي 1' : 'Draft Team 1'),
      accentColor: teamA.accentColor,
      formation: draftFormation,
      tacticalStyle: teamA.tacticalStyle,
      starters,
      bench: Array<string | null>(7).fill(null),
      updatedAt: Date.now(),
    };
  }, [teamA, draftFormation, resolutions, isAr]);

  const draftedSquadB: Squad = useMemo(() => {
    const starters = Array<string | null>(11).fill(null);
    Object.entries(resolutions).forEach(([slotIdxStr, res]) => {
      const idx = Number(slotIdxStr);
      if (idx >= 0 && idx < 11) {
        starters[idx] = res.cardForB.id;
      }
    });
    return {
      id: teamB.id,
      name: teamB.name.trim() || (isAr ? 'فريق الخفي 2' : 'Draft Team 2'),
      accentColor: teamB.accentColor,
      formation: draftFormation,
      tacticalStyle: teamB.tacticalStyle,
      starters,
      bench: Array<string | null>(7).fill(null),
      updatedAt: Date.now(),
    };
  }, [teamB, draftFormation, resolutions, isAr]);

  // Persist Hidden Player Draft state independently from Squad Builder
  useEffect(() => {
    const serializedRounds: StoredHiddenDraftRound[] = rounds.map((r) => ({
      slotIndex: r.slotIndex,
      role: r.role,
      slotLabel: r.slotLabel,
      visibleCardId: r.visibleCard.id,
      hiddenCardId: r.hiddenCard.id,
      visibleOnFirstSide: r.visibleOnFirstSide,
    }));
    const serializedRes: Record<number, StoredHiddenDraftResolution> = {};
    Object.entries(resolutions).forEach(([slotKey, res]) => {
      serializedRes[Number(slotKey)] = {
        pickerSide: res.pickerSide,
        pickedChoice: res.pickedChoice,
        cardForAId: res.cardForA.id,
        cardForBId: res.cardForB.id,
      };
    });
    saveHiddenDraftState({
      teamA,
      teamB,
      formation: draftFormation,
      turnMode,
      currentRoundIdx,
      rounds: serializedRounds,
      resolutions: serializedRes,
      squadsSnapshot: [draftedSquadA, draftedSquadB],
    });
  }, [
    teamA,
    teamB,
    draftFormation,
    turnMode,
    currentRoundIdx,
    rounds,
    resolutions,
    draftedSquadA,
    draftedSquadB,
  ]);

  const metricsA = useMemo(
    () => calculateSquadMetrics(draftedSquadA, cardsById),
    [draftedSquadA, cardsById]
  );
  const metricsB = useMemo(
    () => calculateSquadMetrics(draftedSquadB, cardsById),
    [draftedSquadB, cardsById]
  );

  const canSimulateDraft = Boolean(
    metricsA.filledCount >= 5 && metricsB.filledCount >= 5
  );

  const handlePlayDraftMatch = (mode: 'setup' | 'live' | 'instant') => {
    if (!canSimulateDraft) return;
    onStartMatch({
      squadA: draftedSquadA,
      squadB: draftedSquadB,
      mode,
    });
  };

  const renderSlotCardNode = (
    slotKind: 'visible' | 'hidden',
    round: DraftRoundPair,
    resolution: RoundResolution | undefined
  ) => {
    const isVisibleSlot = slotKind === 'visible';
    const card = isVisibleSlot ? round.visibleCard : round.hiddenCard;
    const revealed = Boolean(resolution);
    const fit = getPositionFit(card.position, round.role);
    const effOvr = getEffectiveOvr(card, round.role);

    const assignedToSide: 'A' | 'B' | null = resolution
      ? resolution.cardForA.id === card.id
        ? 'A'
        : 'B'
      : null;

    const assignedSquad =
      assignedToSide === 'A' ? squadA : assignedToSide === 'B' ? squadB : null;

    const pickerSquad = currentPickerSide === 'A' ? squadA : squadB;

    return (
      <div
        key={slotKind}
        className={`relative rounded-2xl border p-4 sm:p-5 flex flex-col items-center gap-4 transition-all ${
          revealed
            ? assignedToSide === 'A'
              ? 'bg-emerald-500/10 border-emerald-500/45 shadow-lg shadow-emerald-950/30'
              : 'bg-sky-500/10 border-sky-500/45 shadow-lg shadow-sky-950/30'
            : isVisibleSlot
            ? 'bg-[#131B24] border-white/15 hover:border-emerald-400/55'
            : 'bg-gradient-to-b from-[#1A1628] via-[#131B24] to-[#0D131C] border-amber-400/35 hover:border-amber-400/75'
        }`}
      >
        {/* Top Tag Row */}
        <div className="w-full flex items-center justify-between gap-2">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold ${
              isVisibleSlot
                ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                : revealed
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                : 'bg-purple-500/20 text-purple-200 border border-purple-400/35'
            }`}
          >
            {isVisibleSlot ? (
              <>
                <Eye className="w-3.5 h-3.5" />
                <span>{t('الكارت الظاهر', 'Visible Card')}</span>
              </>
            ) : revealed ? (
              <>
                <Sparkles className="w-3.5 h-3.5" />
                <span>{t('تم كشف الخفي!', 'Mystery Revealed!')}</span>
              </>
            ) : (
              <>
                <EyeOff className="w-3.5 h-3.5" />
                <span>{t('الكارت الخفي', 'Hidden Card')}</span>
              </>
            )}
          </span>

          <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-black/40 text-slate-200 border border-white/10">
            {round.slotLabel}
          </span>
        </div>

        {/* Card Display: Visible or Revealed vs Mystery Hidden Back */}
        {isVisibleSlot || revealed ? (
          <div className="flex flex-col items-center gap-2.5">
            <div
              onClick={() => !revealed && handlePickChoice(slotKind)}
              className={!revealed ? 'cursor-pointer transition-transform hover:scale-[1.03]' : ''}
            >
              <FifaCardView
                card={card}
                size="lg"
                effectiveOvr={effOvr}
                fitStatus={fit}
              />
            </div>

            <div className="text-center space-y-1">
              <div className="text-base font-display font-bold text-white">
                {card.name}
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-slate-300">
                <span className="font-mono font-bold text-amber-300">
                  OVR {card.ovr}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono">{card.position}</span>
                <span
                  className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                    fit === 'exact'
                      ? 'bg-emerald-500/15 text-emerald-300'
                      : fit === 'close'
                      ? 'bg-amber-500/15 text-amber-300'
                      : 'bg-rose-500/15 text-rose-300'
                  }`}
                >
                  {fit === 'exact'
                    ? t('مطابق تماماً', 'Exact Fit')
                    : fit === 'close'
                    ? t('مركز قريب', 'Close Fit')
                    : t('خارج المركز', 'Out of Pos')}
                </span>
              </div>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => handlePickChoice('hidden')}
            className="group flex flex-col items-center gap-3 focus:outline-none cursor-pointer"
          >
            <div className="fifa-card-shield w-44 h-60 rounded-2xl border-2 border-amber-400/55 bg-gradient-to-b from-[#2A1B47] via-[#17122B] to-[#0B0F19] shadow-2xl relative overflow-hidden flex flex-col items-center justify-center gap-3 transition-transform group-hover:scale-[1.04]">
              <div
                className="absolute inset-0 opacity-25 pointer-events-none"
                style={{
                  backgroundImage:
                    'radial-gradient(circle at 50% 35%, rgba(251, 191, 36, 0.45), transparent 65%)',
                }}
              />
              <div className="w-16 h-16 rounded-2xl bg-amber-400/15 border border-amber-400/45 flex items-center justify-center text-amber-300 shadow-inner">
                <HelpCircle className="w-9 h-9" />
              </div>
              <div className="text-center px-3 relative z-10">
                <div className="font-mono text-2xl font-extrabold text-amber-300 tracking-wider">
                  ???
                </div>
                <div className="text-xs font-bold text-purple-100 mt-1">
                  {t('لاعب خفي', 'Mystery Player')}
                </div>
                <div className="mt-2 inline-block px-2.5 py-0.5 rounded-full bg-black/50 border border-white/15 font-mono text-[11px] font-bold text-slate-200">
                  {round.slotLabel}
                </div>
              </div>
            </div>
            <div className="text-center space-y-1">
              <div className="text-base font-display font-bold text-slate-200">
                {t('هوية اللاعب مخفية', 'Identity Hidden')}
              </div>
              <div className="text-xs text-slate-400">
                {t(
                  `مركز ${isAr ? POSITION_LABELS_AR[round.role] : POSITION_LABELS_EN[round.role]}`,
                  `${POSITION_LABELS_EN[round.role]} slot`
                )}
              </div>
            </div>
          </button>
        )}

        {/* Pick Button or Assignment Result */}
        {!revealed ? (
          <button
            type="button"
            onClick={() => handlePickChoice(slotKind)}
            className={`w-full py-2.5 px-4 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
              isVisibleSlot
                ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                : 'bg-amber-600 hover:bg-amber-500 text-white'
            }`}
          >
            {isVisibleSlot ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
            <span>
              {t(
                `اختيار لـ ${pickerSquad?.name || (currentPickerSide === 'A' ? 'الفريق الأول' : 'الفريق الثاني')}`,
                `Pick for ${pickerSquad?.name || (currentPickerSide === 'A' ? 'Squad 1' : 'Squad 2')}`
              )}
            </span>
          </button>
        ) : (
          <div
            className={`w-full py-2.5 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 ${
              assignedToSide === 'A'
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                : 'bg-sky-500/15 border-sky-500/40 text-sky-300'
            }`}
          >
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{
                backgroundColor:
                  assignedSquad?.accentColor ||
                  (assignedToSide === 'A' ? '#10B981' : '#3B82F6'),
              }}
            />
            <span>
              {t(
                `انضم إلى: ${assignedSquad?.name || (assignedToSide === 'A' ? 'التشكيلة الأولى' : 'التشكيلة الثانية')}`,
                `Assigned to: ${assignedSquad?.name || (assignedToSide === 'A' ? 'Squad 1' : 'Squad 2')}`
              )}
            </span>
            {resolution?.pickedChoice === slotKind && (
              <span className="px-1.5 py-0.5 rounded bg-black/35 text-[10px] font-semibold">
                {t('تم اختياره', 'Picked')}
              </span>
            )}
          </div>
        )}
      </div>
    );
  };

  const renderSquadDraftBoard = (
    side: 'A' | 'B',
    drafted: Squad | null,
    metrics: ReturnType<typeof calculateSquadMetrics> | null
  ) => {
    if (!drafted || !metrics) return null;
    const isPickingNow = !isCompleted && currentPickerSide === side;
    const accent = drafted.accentColor || (side === 'A' ? '#10B981' : '#3B82F6');

    return (
      <div
        className={`bg-[#131B24] border rounded-2xl p-4 space-y-3 transition-all ${
          isPickingNow ? 'border-emerald-500/60 ring-1 ring-emerald-500/30' : 'border-white/10'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-white/10">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="w-3 h-3 rounded-full shrink-0"
              style={{ backgroundColor: accent }}
            />
            <h3 className="text-sm font-display font-bold text-white truncate">
              {drafted.name || (side === 'A' ? t('فريق الخفي 1', 'Draft Team 1') : t('فريق الخفي 2', 'Draft Team 2'))}
            </h3>
            <span className="px-2 py-0.5 rounded bg-white/5 border border-white/10 font-mono text-[11px] font-bold text-slate-300 shrink-0">
              {drafted.formation}
            </span>
            {isPickingNow && (
              <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-500/40 text-[11px] font-bold text-emerald-300">
                {t('دور الاختيار', 'Picking')}
              </span>
            )}
          </div>

          <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
            <span className="text-amber-300 font-bold">OVR {metrics.ovr}</span>
            <span className="text-emerald-300 font-bold">CHEM {metrics.chemistry}%</span>
            <span className="text-slate-300">
              {metrics.filledCount}/11
            </span>
          </div>
        </div>

        {/* Green Pitch Container (Horizontal Landscape 16:10, matching SquadBuilder) */}
        <div
          dir="ltr"
          className="pitch-surface relative w-full aspect-[16/10] rounded-2xl overflow-hidden border border-white/15 bg-[#0B2E1E] select-none"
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
          {formationDef.slots.map((slot, idx) => {
            const cardId = drafted.starters[idx];
            const card = cardId ? cardsById.get(cardId) : undefined;
            const isCurrentSlot = !isCompleted && activeRound?.slotIndex === idx;
            const fit = card ? getPositionFit(card.position, slot.role) : undefined;
            const effOvr = card ? getEffectiveOvr(card, slot.role) : undefined;
            const roundIdxForSlot = rounds.findIndex((r) => r.slotIndex === idx);

            const horizX = 100 - slot.y;
            const horizY = slot.x;

            const handleSlotClick = () => {
              if (roundIdxForSlot >= 0) {
                setCurrentRoundIdx(roundIdxForSlot);
              }
            };

            return (
              <div
                key={`${formationDef.id}-${side}-${slot.slotIndex}`}
                style={{
                  left: `${horizX}%`,
                  top: `${horizY}%`,
                  transform: 'translate(-50%, -50%)',
                }}
                className="absolute z-10 flex flex-col items-center scale-[0.52] sm:scale-[0.76] lg:scale-[0.86] xl:scale-[0.66] 2xl:scale-[0.76]"
              >
                {card ? (
                  <div className="relative flex flex-col items-center">
                    <FifaCardView
                      card={card}
                      size="xs"
                      effectiveOvr={effOvr}
                      fitStatus={fit}
                      selected={isCurrentSlot}
                      onClick={roundIdxForSlot >= 0 ? handleSlotClick : undefined}
                    />
                    <div className="mt-0.5 text-center">
                      <span className="px-1.5 py-0.5 rounded bg-black/75 text-[10px] font-mono font-bold text-slate-200">
                        {slot.label}
                      </span>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={handleSlotClick}
                    className={`w-[68px] h-[92px] rounded-xl border-2 border-dashed flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${
                      isCurrentSlot
                        ? 'border-emerald-400 bg-emerald-500/30 text-white scale-105 shadow-lg shadow-emerald-950/50'
                        : 'border-white/30 bg-black/45 hover:border-emerald-400/80 text-slate-300'
                    }`}
                  >
                    <Shield className="w-4 h-4 opacity-80" />
                    <span className="font-mono text-xs font-bold">{slot.label}</span>
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const canDraftFull = cards.length >= 22;
  const canDraftAny = cards.length >= 2;

  return (
    <div dir={dir} className="space-y-5">
      {/* Header & Configuration Bar */}
      <div className="bg-[#131B24] border border-white/10 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center text-amber-300 shrink-0">
              <EyeOff className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-display font-bold text-white">
                {t('تحدي اللاعب الخفي', 'Hidden Player Draft')}
              </h2>
              <p className="text-xs text-slate-400">
                {t(
                  'لكل مركز من الـ 11 مركزاً يظهر كارت مكشوف وكارت مخفي، وتُوزَّع البطاقات على فريقي اللاعب الخفي المستقلين عن صانع التشكيلات.',
                  'Each of the 11 pitch positions reveals 1 visible card and 1 hidden card, distributed between two independent Hidden Draft teams without affecting Squad Builder.'
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {totalRounds > 0 && !isCompleted && (
              <button
                type="button"
                onClick={handleAutoCompleteRemaining}
                className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-amber-200 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 rounded-xl transition-colors cursor-pointer"
              >
                <FastForward className="w-3.5 h-3.5" />
                <span>{t('إكمال تلقائي', 'Auto-Finish')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => startNewDraft(draftFormation)}
              disabled={!canDraftAny}
              className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-white/5 hover:bg-white/10 text-white border border-white/10 rounded-xl transition-colors disabled:opacity-45 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{t('سحب جديد', 'New Draft')}</span>
            </button>
          </div>
        </div>

        {/* Independent Draft Team A / Team B / Formation / Turn Order Selectors */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-white/10">
          <div>
            <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-400 mb-1">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: teamA.accentColor }}
              />
              <span>{t('الفريق الأول (اللاعب الخفي)', 'Draft Team 1')}</span>
            </label>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                maxLength={40}
                value={teamA.name}
                onChange={(e) =>
                  setTeamA((prev) => ({ ...prev, name: e.target.value }))
                }
                placeholder={t('فريق الخفي 1', 'Draft Team 1')}
                className="min-w-0 flex-1 px-3 py-2 text-xs font-semibold bg-[#0B1117] border border-white/10 rounded-xl text-white focus:outline-none focus:border-emerald-500"
              />
              <select
                aria-label={t('أسلوب الفريق الأول', 'Team 1 Style')}
                value={teamA.tacticalStyle}
                onChange={(e) =>
                  setTeamA((prev) => ({
                    ...prev,
                    tacticalStyle: e.target.value as TacticalStyle,
                  }))
                }
                className="w-24 shrink-0 px-2 py-2 text-[11px] font-semibold bg-[#0B1117] border border-white/10 rounded-xl text-slate-200 focus:outline-none focus:border-emerald-500"
              >
                {(Object.keys(TACTICAL_STYLE_INFO) as TacticalStyle[]).map((st) => (
                  <option key={st} value={st}>
                    {isAr
                      ? TACTICAL_STYLE_INFO[st].labelAr
                      : TACTICAL_STYLE_EN[st].labelEn}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-400 mb-1">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: teamB.accentColor }}
              />
              <span>{t('الفريق الثاني (اللاعب الخفي)', 'Draft Team 2')}</span>
            </label>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                maxLength={40}
                value={teamB.name}
                onChange={(e) =>
                  setTeamB((prev) => ({ ...prev, name: e.target.value }))
                }
                placeholder={t('فريق الخفي 2', 'Draft Team 2')}
                className="min-w-0 flex-1 px-3 py-2 text-xs font-semibold bg-[#0B1117] border border-white/10 rounded-xl text-white focus:outline-none focus:border-sky-500"
              />
              <select
                aria-label={t('أسلوب الفريق الثاني', 'Team 2 Style')}
                value={teamB.tacticalStyle}
                onChange={(e) =>
                  setTeamB((prev) => ({
                    ...prev,
                    tacticalStyle: e.target.value as TacticalStyle,
                  }))
                }
                className="w-24 shrink-0 px-2 py-2 text-[11px] font-semibold bg-[#0B1117] border border-white/10 rounded-xl text-slate-200 focus:outline-none focus:border-sky-500"
              >
                {(Object.keys(TACTICAL_STYLE_INFO) as TacticalStyle[]).map((st) => (
                  <option key={st} value={st}>
                    {isAr
                      ? TACTICAL_STYLE_INFO[st].labelAr
                      : TACTICAL_STYLE_EN[st].labelEn}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-400 mb-1">
              {t('خطة اللعب (11 مركزاً)', 'Pitch Formation (11 Slots)')}
            </label>
            <select
              value={draftFormation}
              onChange={(e) => {
                const nextForm = e.target.value as FormationId;
                setDraftFormation(nextForm);
                startNewDraft(nextForm);
              }}
              className="w-full px-3 py-2 text-xs font-semibold bg-[#0B1117] border border-white/10 rounded-xl text-white focus:outline-none focus:border-emerald-500"
            >
              {FORMATION_LIST.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.id} — {isAr ? f.nameAr : FORMATION_EN[f.id].nameEn}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-400 mb-1">
              {t('نظام الدور في الجولات', 'Round Turn Order')}
            </label>
            <button
              type="button"
              onClick={() =>
                setTurnMode((prev) => (prev === 'alternate' ? 'always-a' : 'alternate'))
              }
              className="w-full px-3 py-2 text-xs font-semibold bg-[#0B1117] border border-white/10 hover:border-white/25 rounded-xl text-white flex items-center justify-between gap-2 transition-colors cursor-pointer"
            >
              <span className="truncate">
                {turnMode === 'alternate'
                  ? t('تبادل كل جولة (عادل)', 'Alternating Turns')
                  : t('الأول يختار دائماً', 'First Squad Always')}
              </span>
              <ArrowLeftRight className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            </button>
          </div>
        </div>

        {/* Low card count advisory */}
        {!canDraftFull && (
          <div className="px-3.5 py-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 flex items-center gap-2">
            <Users className="w-4 h-4 shrink-0 text-amber-300" />
            <span>
              {cards.length < 2
                ? t(
                    'أضف كارتين على الأقل في مكتبة الكروت (ويُفضّل 22 كارتاً) للبدء بتحدي اللاعب الخفي.',
                    'Add at least 2 cards (22 recommended for full 11v11) in the Card Library to start the Hidden Player draft.'
                  )
                : t(
                    `لديك حالياً ${cards.length} كارتاً — سيكفي السحب لـ ${totalRounds} جولات من أصل 11. أضف ${22 - cards.length} كارتاً إضافياً لاكتمال التشكيلتين بالكامل.`,
                    `You currently have ${cards.length} cards — enough for ${totalRounds} of 11 rounds. Add ${22 - cards.length} more cards to fill both full squads.`
                  )}
            </span>
          </div>
        )}
      </div>

      {/* 11-Position Round Progress Bar */}
      {totalRounds > 0 && (
        <div className="bg-[#131B24] border border-white/10 rounded-2xl p-3 overflow-x-auto">
          <div className="flex items-center gap-1.5 min-w-max">
            {rounds.map((r, rIdx) => {
              const done = Boolean(resolutions[r.slotIndex]);
              const isCurrent = !isCompleted && rIdx === currentRoundIdx;
              return (
                <button
                  key={r.slotIndex}
                  type="button"
                  onClick={() => setCurrentRoundIdx(rIdx)}
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-mono font-bold border transition-colors cursor-pointer ${
                    isCurrent
                      ? 'bg-emerald-600 border-emerald-500 text-white'
                      : done
                      ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                      : 'bg-[#0B1117] border-white/10 text-slate-400 hover:text-white'
                  }`}
                >
                  {done && <Check className="w-3 h-3" />}
                  <span>{rIdx + 1}.</span>
                  <span>{r.slotLabel}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Completion Banner */}
      {isCompleted && (
        <div className="bg-gradient-to-r from-emerald-950/70 via-[#131B24] to-sky-950/70 border border-emerald-500/35 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-300 shrink-0">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base sm:text-lg font-display font-bold text-white">
                  {t('اكتمل توزيع تشكيلتي اللاعب الخفي بنجاح!', 'Both Hidden Draft Squads Completed!')}
                </h3>
                <p className="text-xs text-slate-300">
                  {t(
                    `${draftedSquadA.name} (OVR ${metricsA.ovr}) ضد ${draftedSquadB.name} (OVR ${metricsB.ovr}) — التشكيلتان محفوظتان بشكل مستقل عن صانع التشكيلات ويمكنك محاكاة المباراة بينهما مباشرة.`,
                    `${draftedSquadA.name} (OVR ${metricsA.ovr}) vs ${draftedSquadB.name} (OVR ${metricsB.ovr}) — saved independently from Squad Builder; simulate their match now.`
                  )}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handlePlayDraftMatch('setup')}
                disabled={!canSimulateDraft}
                className="flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-bold bg-white/10 hover:bg-white/15 border border-white/15 text-slate-100 rounded-xl transition-colors cursor-pointer disabled:opacity-45"
              >
                <Swords className="w-4 h-4 text-amber-300" />
                <span>{t('مقارنة وإعداد المباراة', 'Match Setup')}</span>
              </button>

              <button
                type="button"
                onClick={() => handlePlayDraftMatch('instant')}
                disabled={!canSimulateDraft}
                className="flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-bold bg-sky-600 hover:bg-sky-500 text-white rounded-xl transition-colors cursor-pointer disabled:opacity-45"
              >
                <FastForward className="w-4 h-4" />
                <span>{t('محاكاة فورية للنتيجة', 'Instant Result')}</span>
              </button>

              <button
                type="button"
                onClick={() => handlePlayDraftMatch('live')}
                disabled={!canSimulateDraft}
                className="flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl transition-colors cursor-pointer disabled:opacity-45"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>{t('ابدأ المحاكاة المباشرة!', 'Start Live Match!')}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Active Round Draft Arena */}
      {activeRound && (
        <div className="bg-[#131B24] border border-white/10 rounded-2xl p-4 sm:p-6 space-y-5">
          {/* Round Header */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/10">
            <div className="flex items-center gap-3">
              <div className="px-3 py-1.5 rounded-xl bg-white/5 border border-white/10 font-mono text-xs font-bold text-amber-300">
                {t(`الجولة ${currentRoundIdx + 1} / ${totalRounds}`, `Round ${currentRoundIdx + 1} / ${totalRounds}`)}
              </div>
              <div>
                <div className="text-sm font-display font-bold text-white flex items-center gap-2">
                  <span>
                    {t(
                      `مركز ${POSITION_LABELS_AR[activeRound.role]}`,
                      `${POSITION_LABELS_EN[activeRound.role]}`
                    )}
                  </span>
                  <span className="font-mono text-xs px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                    {activeRound.slotLabel}
                  </span>
                </div>
                <p className="text-xs text-slate-400">
                  {activeResolution
                    ? t(
                        'تم توزيع اللاعبين على التشكيلتين لهذه الجولة.',
                        'Both players have been distributed for this round.'
                      )
                    : t(
                        'اختر الكارت الظاهر أو غامر بالكارت الخفي — واللاعب الآخر سيذهب تلقائياً للتشكيلة الثانية.',
                        'Pick either the visible card or risk the hidden card — the other automatically goes to the second squad.'
                      )}
                </p>
              </div>
            </div>

            {!activeResolution ? (
              <div className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#0B1117] border border-emerald-500/35">
                <Shield className="w-4 h-4 text-emerald-400" />
                <span className="text-xs font-semibold text-slate-300">
                  {t('دور الاختيار:', 'Picking Now:')}
                </span>
                <span className="text-xs font-bold text-white">
                  {currentPickerSide === 'A'
                    ? squadA?.name || t('التشكيلة الأولى', 'Squad 1')
                    : squadB?.name || t('التشكيلة الثانية', 'Squad 2')}
                </span>
              </div>
            ) : currentRoundIdx + 1 < totalRounds ? (
              <button
                type="button"
                onClick={handleNextRound}
                className="flex items-center gap-2 px-4 py-2 text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl transition-colors cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                <span>{t('الجولة التالية', 'Next Round')}</span>
              </button>
            ) : null}
          </div>

          {/* 2 Cards Side-by-Side (1 Visible + 1 Hidden) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6 max-w-3xl mx-auto">
            {activeRound.visibleOnFirstSide ? (
              <>
                {renderSlotCardNode('visible', activeRound, activeResolution)}
                {renderSlotCardNode('hidden', activeRound, activeResolution)}
              </>
            ) : (
              <>
                {renderSlotCardNode('hidden', activeRound, activeResolution)}
                {renderSlotCardNode('visible', activeRound, activeResolution)}
              </>
            )}
          </div>
        </div>
      )}

      {/* Quick Simulate Bar while drafting once 5+ players are selected */}
      {!isCompleted && canSimulateDraft && draftedSquadA && draftedSquadB && (
        <div className="bg-[#131B24] border border-emerald-500/30 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-slate-200">
            <Swords className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>
              {t(
                `التشكيلتان جاهزتان للمحاكاة (${draftedSquadA.name} ضد ${draftedSquadB.name}) — أو أكمل باقي الجولات أولاً.`,
                `Both squads are ready to simulate (${draftedSquadA.name} vs ${draftedSquadB.name}) — or finish remaining rounds first.`
              )}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handlePlayDraftMatch('instant')}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-sky-600 hover:bg-sky-500 text-white rounded-xl transition-colors cursor-pointer"
            >
              <FastForward className="w-3.5 h-3.5" />
              <span>{t('محاكاة فورية', 'Instant Match')}</span>
            </button>
            <button
              type="button"
              onClick={() => handlePlayDraftMatch('live')}
              className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl transition-colors cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>{t('محاكاة مباشرة', 'Live Match')}</span>
            </button>
          </div>
        </div>
      )}

      {/* Live Dual Squad Boards */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {renderSquadDraftBoard('A', draftedSquadA, metricsA)}
        {renderSquadDraftBoard('B', draftedSquadB, metricsB)}
      </div>
    </div>
  );
};
