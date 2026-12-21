import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  CheckCircle2,
  Eye,
  FastForward,
  Lock,
  PackageOpen,
  Play,
  RotateCcw,
  Shield,
  Swords,
  UserCheck,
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
import { stadiumAudio } from '../utils/sound';
import {
  loadSecretBoxState,
  saveSecretBoxState,
  SecretBoxTargetMode,
  SecretBoxTeamConfig,
  StoredSecretBoxTurn,
} from '../utils/storage';
import { FifaCardView } from './FifaCardView';

interface SecretBoxDraftProps {
  cards: PlayerCard[];
  onStartMatch: (options: {
    squadA: Squad;
    squadB: Squad;
    mode: 'setup' | 'live' | 'instant';
  }) => void;
}

const BOX_COUNT = 4;
const MAX_OPENS_PER_TURN = 2;

function shuffleItems<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function pickBoxesForRole(
  pool: PlayerCard[],
  usedIds: Set<string>,
  role: Position,
  boxCount = BOX_COUNT
): string[] {
  const remaining = pool.filter((c) => !usedIds.has(c.id));
  if (remaining.length === 0) return [];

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

  // Mix best-fit candidates while keeping variety inside the 4 mystery boxes
  const ordered = [
    ...shuffleItems(exact),
    ...shuffleItems(close),
    ...shuffleItems(sameGroup),
    ...shuffleItems(restPreferred),
    ...shuffleItems(fallbackAny),
  ];

  // Take a slightly wider candidate slice when available and shuffle the 4 boxes so box order is unpredictable
  const candidateSlice = ordered.slice(0, Math.min(ordered.length, Math.max(boxCount, 6)));
  return shuffleItems(candidateSlice)
    .slice(0, Math.min(boxCount, remaining.length))
    .map((c) => c.id);
}

function buildInitialTurns(
  pool: PlayerCard[],
  formationAId: FormationId,
  formationBId: FormationId,
  mode: SecretBoxTargetMode = 'opponent'
): StoredSecretBoxTurn[] {
  const formA = getFormationDef(formationAId);
  const formB = getFormationDef(formationBId);
  const usableSlots = Math.min(11, Math.floor(pool.length / 2));
  if (usableSlots === 0) return [];

  const turns: StoredSecretBoxTurn[] = [];
  let turnIndex = 0;

  for (let slotIdx = 0; slotIdx < usableSlots; slotIdx++) {
    if (mode === 'self') {
      const slotForA = formA.slots[slotIdx];
      // Turn 1 for this slot: Team A picks for Team A
      turns.push({
        turnIndex,
        slotIndex: slotForA.slotIndex,
        role: slotForA.role,
        slotLabel: slotForA.label,
        pickerSide: 'A',
        targetSide: 'A',
        boxCardIds:
          turnIndex === 0 ? pickBoxesForRole(pool, new Set<string>(), slotForA.role) : [],
        openedIndices: [],
      });
      turnIndex++;

      const slotForB = formB.slots[slotIdx];
      // Turn 2 for this slot: Team B picks for Team B
      turns.push({
        turnIndex,
        slotIndex: slotForB.slotIndex,
        role: slotForB.role,
        slotLabel: slotForB.label,
        pickerSide: 'B',
        targetSide: 'B',
        boxCardIds: [],
        openedIndices: [],
      });
      turnIndex++;
    } else {
      const slotForB = formB.slots[slotIdx];
      // Turn 1 for this slot: Team A picks for Opponent (Team B's formation slot)
      turns.push({
        turnIndex,
        slotIndex: slotForB.slotIndex,
        role: slotForB.role,
        slotLabel: slotForB.label,
        pickerSide: 'A',
        targetSide: 'B',
        boxCardIds:
          turnIndex === 0 ? pickBoxesForRole(pool, new Set<string>(), slotForB.role) : [],
        openedIndices: [],
      });
      turnIndex++;

      const slotForA = formA.slots[slotIdx];
      // Turn 2 for this slot: Team B picks for Opponent (Team A's formation slot)
      turns.push({
        turnIndex,
        slotIndex: slotForA.slotIndex,
        role: slotForA.role,
        slotLabel: slotForA.label,
        pickerSide: 'B',
        targetSide: 'A',
        boxCardIds: [],
        openedIndices: [],
      });
      turnIndex++;
    }
  }

  return turns;
}

function isStoredTurnsValid(
  turns: StoredSecretBoxTurn[] | undefined,
  cardsMap: Map<string, PlayerCard>,
  formationAId: FormationId,
  formationBId: FormationId
): boolean {
  if (!Array.isArray(turns) || turns.length === 0) return false;
  const formA = getFormationDef(formationAId);
  const formB = getFormationDef(formationBId);
  for (const turn of turns) {
    const form = turn.targetSide === 'A' ? formA : formB;
    const slot = form.slots[turn.slotIndex];
    if (!slot || slot.role !== turn.role) return false;
    if (turn.assignedCardId && !cardsMap.has(turn.assignedCardId)) return false;
    if (turn.boxCardIds.some((id) => !cardsMap.has(id))) return false;
  }
  return true;
}

export const SecretBoxDraft: React.FC<SecretBoxDraftProps> = ({
  cards,
  onStartMatch,
}) => {
  const { isAr, dir, t } = useLanguage();

  const cardsById = useMemo(() => {
    const map = new Map<string, PlayerCard>();
    cards.forEach((c) => map.set(c.id, c));
    return map;
  }, [cards]);

  const [initialSaved] = useState(() => loadSecretBoxState());

  const [teamA, setTeamA] = useState<SecretBoxTeamConfig>(() => ({
    id: 'secret-box-team-1',
    name: initialSaved?.teamA?.name || (isAr ? 'فريق الصندوق 1' : 'Box Team 1'),
    accentColor: initialSaved?.teamA?.accentColor || '#10B981',
    tacticalStyle: initialSaved?.teamA?.tacticalStyle || 'balanced',
    formation: initialSaved?.teamA?.formation ?? initialSaved?.formation ?? '4-3-3',
  }));
  const [teamB, setTeamB] = useState<SecretBoxTeamConfig>(() => ({
    id: 'secret-box-team-2',
    name: initialSaved?.teamB?.name || (isAr ? 'فريق الصندوق 2' : 'Box Team 2'),
    accentColor: initialSaved?.teamB?.accentColor || '#3B82F6',
    tacticalStyle: initialSaved?.teamB?.tacticalStyle || 'balanced',
    formation: initialSaved?.teamB?.formation ?? initialSaved?.formation ?? '4-3-3',
  }));

  const formationA: FormationId = teamA.formation ?? '4-3-3';
  const formationB: FormationId = teamB.formation ?? '4-3-3';
  const [targetMode, setTargetMode] = useState<SecretBoxTargetMode>(
    () => initialSaved?.targetMode ?? 'opponent'
  );

  const [turns, setTurns] = useState<StoredSecretBoxTurn[]>(() => {
    const initFormA = initialSaved?.teamA?.formation ?? initialSaved?.formation ?? '4-3-3';
    const initFormB = initialSaved?.teamB?.formation ?? initialSaved?.formation ?? '4-3-3';
    const initMode: SecretBoxTargetMode = initialSaved?.targetMode ?? 'opponent';
    const initMap = new Map<string, PlayerCard>();
    cards.forEach((c) => initMap.set(c.id, c));
    if (isStoredTurnsValid(initialSaved?.turns, initMap, initFormA, initFormB)) {
      return initialSaved!.turns;
    }
    return buildInitialTurns(cards, initFormA, initFormB, initMode);
  });
  const [currentTurnIdx, setCurrentTurnIdx] = useState<number>(() => {
    const savedIdx = initialSaved?.currentTurnIdx ?? 0;
    return Number.isFinite(savedIdx) && savedIdx >= 0 ? savedIdx : 0;
  });

  const startNewGame = (
    targetFormationA: FormationId = formationA,
    targetFormationB: FormationId = formationB,
    nextMode: SecretBoxTargetMode = targetMode
  ) => {
    setTurns(buildInitialTurns(cards, targetFormationA, targetFormationB, nextMode));
    setCurrentTurnIdx(0);
  };

  const handleChangeTargetMode = (nextMode: SecretBoxTargetMode) => {
    if (nextMode === targetMode) return;
    setTargetMode(nextMode);
    setTurns((prev) => {
      const hasCompletedAny = prev.some((trn) => Boolean(trn.assignedCardId));
      if (!hasCompletedAny) {
        return buildInitialTurns(cards, formationA, formationB, nextMode);
      }
      return prev.map((trn) => {
        if (trn.assignedCardId) return trn;
        const nextPicker: 'A' | 'B' =
          nextMode === 'self'
            ? trn.targetSide
            : trn.targetSide === 'A'
            ? 'B'
            : 'A';
        return {
          ...trn,
          pickerSide: nextPicker,
        };
      });
    });
    if (!turns.some((trn) => Boolean(trn.assignedCardId))) {
      setCurrentTurnIdx(0);
    }
  };

  const handleChangeSideFormation = (side: 'A' | 'B', nextFormation: FormationId) => {
    if (side === 'A') {
      setTeamA((prev) => ({ ...prev, formation: nextFormation }));
    } else {
      setTeamB((prev) => ({ ...prev, formation: nextFormation }));
    }
    const updatedDef = getFormationDef(nextFormation);
    const nextTurns =
      turns.length === 0
        ? buildInitialTurns(
            cards,
            side === 'A' ? nextFormation : formationA,
            side === 'B' ? nextFormation : formationB,
            targetMode
          )
        : turns.map((trn) => {
            if (trn.targetSide !== side) return trn;
            const slot = updatedDef.slots[trn.slotIndex];
            if (!slot) return trn;
            return {
              ...trn,
              role: slot.role,
              slotLabel: slot.label,
              boxCardIds: [],
              openedIndices: [],
              selectedBoxIndex: undefined,
              assignedCardId: undefined,
            };
          });
    setTurns(nextTurns);
    if (nextTurns[currentTurnIdx]?.assignedCardId) {
      const firstOpen = nextTurns.findIndex((trn) => !trn.assignedCardId);
      if (firstOpen >= 0) setCurrentTurnIdx(firstOpen);
    }
  };

  // Restore or initialize turns if cards arrive asynchronously after mount
  useEffect(() => {
    if (turns.length === 0 && cards.length >= 2) {
      const saved = loadSecretBoxState();
      const savedFormA = saved?.teamA?.formation ?? saved?.formation ?? formationA;
      const savedFormB = saved?.teamB?.formation ?? saved?.formation ?? formationB;
      if (
        savedFormA === formationA &&
        savedFormB === formationB &&
        isStoredTurnsValid(saved?.turns, cardsById, savedFormA, savedFormB)
      ) {
        setTurns(saved!.turns);
        setCurrentTurnIdx(
          Math.min(Math.max(0, saved!.currentTurnIdx ?? 0), saved!.turns.length - 1)
        );
      } else {
        startNewGame(formationA, formationB, targetMode);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cards.length]);

  // Keep currentTurnIdx within bounds
  useEffect(() => {
    if (turns.length > 0 && currentTurnIdx >= turns.length) {
      setCurrentTurnIdx(turns.length - 1);
    }
  }, [turns.length, currentTurnIdx]);

  // Lazily draw 4 fresh mystery boxes for the active turn excluding already-drafted or missing cards
  useEffect(() => {
    const active = turns[currentTurnIdx];
    if (!active || active.assignedCardId) return;

    const usedIds = new Set<string>();
    turns.forEach((trn) => {
      if (trn.assignedCardId) usedIds.add(trn.assignedCardId);
    });

    const needsRedraw =
      active.boxCardIds.length === 0 ||
      new Set(active.boxCardIds).size !== active.boxCardIds.length ||
      active.boxCardIds.some((id) => usedIds.has(id) || !cardsById.has(id));
    if (!needsRedraw) return;

    const drawnIds = pickBoxesForRole(cards, usedIds, active.role, BOX_COUNT);
    if (drawnIds.length === 0) return;

    setTurns((prev) =>
      prev.map((trn, idx) =>
        idx === currentTurnIdx && !trn.assignedCardId
          ? { ...trn, boxCardIds: drawnIds, openedIndices: [] }
          : trn
      )
    );
  }, [turns, currentTurnIdx, cards, cardsById]);

  const totalTurns = turns.length;
  const completedCount = useMemo(
    () => turns.filter((trn) => Boolean(trn.assignedCardId)).length,
    [turns]
  );
  const isCompleted = totalTurns > 0 && completedCount >= totalTurns;
  const activeTurn = turns[currentTurnIdx];

  const handleOpenBox = (boxIdx: number) => {
    if (!activeTurn || activeTurn.assignedCardId) return;
    if (activeTurn.openedIndices.includes(boxIdx)) return;
    if (activeTurn.openedIndices.length >= MAX_OPENS_PER_TURN) return;

    stadiumAudio.playSaveTick();
    setTurns((prev) =>
      prev.map((trn, idx) =>
        idx === currentTurnIdx
          ? { ...trn, openedIndices: [...trn.openedIndices, boxIdx] }
          : trn
      )
    );
  };

  const handleAssignBoxToOpponent = (boxIdx: number) => {
    if (!activeTurn || activeTurn.assignedCardId) return;
    const openedCount = activeTurn.openedIndices.length;
    if (openedCount === 0) return;

    // Rule:
    // - After opening 1 box: only that 1st opened box can be selected (or open a 2nd box).
    // - After opening 2 boxes: selecting the 2nd opened box is mandatory.
    const requiredIdx =
      openedCount >= 2
        ? activeTurn.openedIndices[1]
        : activeTurn.openedIndices[0];
    if (boxIdx !== requiredIdx) return;

    const chosenId = activeTurn.boxCardIds[boxIdx];
    if (!chosenId) return;

    const willComplete = completedCount + 1 >= totalTurns;
    if (willComplete) {
      stadiumAudio.playGoalChime();
    } else {
      stadiumAudio.playSaveTick();
    }

    setTurns((prev) =>
      prev.map((trn, idx) =>
        idx === currentTurnIdx
          ? {
              ...trn,
              selectedBoxIndex: boxIdx,
              assignedCardId: chosenId,
            }
          : trn
      )
    );
  };

  const handleNextTurn = () => {
    const nextUnfinished = turns.findIndex(
      (trn, idx) => idx > currentTurnIdx && !trn.assignedCardId
    );
    if (nextUnfinished >= 0) {
      setCurrentTurnIdx(nextUnfinished);
      return;
    }
    const anyUnfinished = turns.findIndex((trn) => !trn.assignedCardId);
    if (anyUnfinished >= 0) {
      setCurrentTurnIdx(anyUnfinished);
      return;
    }
    if (currentTurnIdx + 1 < totalTurns) {
      setCurrentTurnIdx(currentTurnIdx + 1);
    }
  };

  const handleAutoCompleteRemaining = () => {
    if (totalTurns === 0) return;
    const usedIds = new Set<string>();
    turns.forEach((trn) => {
      if (trn.assignedCardId) usedIds.add(trn.assignedCardId);
    });

    const updatedTurns = turns.map((trn) => {
      if (trn.assignedCardId) return trn;

      const boxIds =
        trn.boxCardIds.length > 0 && trn.boxCardIds.every((id) => !usedIds.has(id))
          ? trn.boxCardIds
          : pickBoxesForRole(cards, usedIds, trn.role, BOX_COUNT);

      if (boxIds.length === 0) return trn;

      // Simulate opening 1st box; gamble on 2nd box depending on whether picking for self or opponent
      const opens = [...trn.openedIndices];
      if (opens.length === 0 && boxIds.length > 0) {
        opens.push(Math.floor(Math.random() * boxIds.length));
      }
      if (opens.length === 1 && boxIds.length > 1) {
        const firstCard = cardsById.get(boxIds[opens[0]]);
        const firstScore = firstCard ? getEffectiveOvr(firstCard, trn.role) : 75;
        const isSelfTurn = trn.pickerSide === trn.targetSide;
        const shouldOpenSecond = isSelfTurn ? firstScore < 80 : firstScore >= 78;
        if (shouldOpenSecond) {
          const candidates = boxIds.map((_, i) => i).filter((i) => !opens.includes(i));
          if (candidates.length > 0) {
            opens.push(candidates[Math.floor(Math.random() * candidates.length)]);
          }
        }
      }

      const chosenBoxIdx = opens.length >= 2 ? opens[1] : opens[0] ?? 0;
      const assignedId = boxIds[chosenBoxIdx];
      if (assignedId) usedIds.add(assignedId);

      return {
        ...trn,
        boxCardIds: boxIds,
        openedIndices: opens,
        selectedBoxIndex: chosenBoxIdx,
        assignedCardId: assignedId,
      };
    });

    stadiumAudio.playGoalChime();
    setTurns(updatedTurns);
    setCurrentTurnIdx(Math.max(0, updatedTurns.length - 1));
  };

  // Build independent Team A & Team B squads from turns targeting each side
  const draftedSquadA: Squad = useMemo(() => {
    const starters = Array<string | null>(11).fill(null);
    turns.forEach((trn) => {
      if (trn.targetSide === 'A' && trn.assignedCardId && trn.slotIndex < 11) {
        starters[trn.slotIndex] = trn.assignedCardId;
      }
    });
    return {
      id: teamA.id,
      name: teamA.name.trim() || (isAr ? 'فريق الصندوق 1' : 'Box Team 1'),
      accentColor: teamA.accentColor,
      formation: formationA,
      tacticalStyle: teamA.tacticalStyle,
      starters,
      bench: Array<string | null>(7).fill(null),
      updatedAt: Date.now(),
    };
  }, [teamA, formationA, turns, isAr]);

  const draftedSquadB: Squad = useMemo(() => {
    const starters = Array<string | null>(11).fill(null);
    turns.forEach((trn) => {
      if (trn.targetSide === 'B' && trn.assignedCardId && trn.slotIndex < 11) {
        starters[trn.slotIndex] = trn.assignedCardId;
      }
    });
    return {
      id: teamB.id,
      name: teamB.name.trim() || (isAr ? 'فريق الصندوق 2' : 'Box Team 2'),
      accentColor: teamB.accentColor,
      formation: formationB,
      tacticalStyle: teamB.tacticalStyle,
      starters,
      bench: Array<string | null>(7).fill(null),
      updatedAt: Date.now(),
    };
  }, [teamB, formationB, turns, isAr]);

  // Persist Secret Box Draft independently from Squad Builder and Hidden Player
  useEffect(() => {
    saveSecretBoxState({
      teamA,
      teamB,
      targetMode,
      currentTurnIdx,
      turns,
      squadsSnapshot: [draftedSquadA, draftedSquadB],
    });
  }, [teamA, teamB, targetMode, currentTurnIdx, turns, draftedSquadA, draftedSquadB]);

  const metricsA = useMemo(
    () => calculateSquadMetrics(draftedSquadA, cardsById),
    [draftedSquadA, cardsById]
  );
  const metricsB = useMemo(
    () => calculateSquadMetrics(draftedSquadB, cardsById),
    [draftedSquadB, cardsById]
  );

  const canSimulate = metricsA.filledCount >= 5 && metricsB.filledCount >= 5;

  const handlePlayMatch = (mode: 'setup' | 'live' | 'instant') => {
    if (!canSimulate) return;
    onStartMatch({
      squadA: draftedSquadA,
      squadB: draftedSquadB,
      mode,
    });
  };

  const renderSquadBoard = (
    side: 'A' | 'B',
    drafted: Squad,
    metrics: ReturnType<typeof calculateSquadMetrics>
  ) => {
    const isReceivingNow = Boolean(
      !isCompleted && activeTurn && !activeTurn.assignedCardId && activeTurn.targetSide === side
    );
    const accent = drafted.accentColor || (side === 'A' ? '#10B981' : '#3B82F6');
    const sideFormationDef = getFormationDef(drafted.formation);

    return (
      <div
        className={`bg-[#131B24] border rounded-2xl p-4 space-y-3 transition-colors ${
          isReceivingNow
            ? side === 'B'
              ? 'border-sky-500/65 ring-1 ring-sky-500/30'
              : 'border-emerald-500/65 ring-1 ring-emerald-500/30'
            : 'border-white/10'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-white/10">
          <div className="flex items-center gap-2 min-w-0">
            <Shield className="w-4 h-4 shrink-0" style={{ color: accent }} />
            <h3 className="text-sm font-display font-bold text-white truncate">
              {drafted.name}
            </h3>
            <span className="text-xs font-mono text-slate-400 shrink-0">
              · {drafted.formation}
            </span>
            {isReceivingNow && (
              <span
                className={`text-xs font-bold shrink-0 ${
                  side === 'B' ? 'text-sky-300' : 'text-emerald-300'
                }`}
              >
                · {t('يستقبل الاختيار الآن', 'Receiving Pick')}
              </span>
            )}
          </div>

          <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
            <span className="text-amber-300 font-bold">OVR {metrics.ovr}</span>
            <span className="text-emerald-300 font-bold">CHEM {metrics.chemistry}%</span>
            <span className="text-slate-300">{metrics.filledCount}/11</span>
          </div>
        </div>

        {/* Green Pitch Container (Horizontal Landscape 16:10) */}
        <div
          dir="ltr"
          className="pitch-surface relative w-full aspect-[16/10] rounded-2xl overflow-hidden border border-white/15 bg-[#0B2E1E] select-none"
        >
          <img
            src={STADIUM_PITCH_IMAGE}
            alt={t('أرضية الملعب', 'Pitch turf')}
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover opacity-30 scale-[1.55] pointer-events-none"
          />
          <div
            className="absolute inset-0 pointer-events-none opacity-35"
            style={{
              backgroundImage:
                'repeating-linear-gradient(90deg, rgba(16,185,129,0.12) 0%, rgba(16,185,129,0.12) 10%, rgba(6,78,59,0.22) 10%, rgba(6,78,59,0.22) 20%)',
            }}
          />
          <div className="absolute inset-0 bg-radial from-transparent via-[#072015]/30 to-[#04140D]/75 pointer-events-none" />

          {/* Precision-Aligned Horizontal SVG Pitch Markings */}
          <svg
            viewBox="0 0 160 100"
            preserveAspectRatio="none"
            className="absolute inset-0 w-full h-full pointer-events-none opacity-65"
            aria-hidden="true"
          >
            <rect x="5" y="5" width="150" height="90" fill="none" stroke="#F8FAFC" strokeWidth="0.55" />
            <line x1="80" y1="5" x2="80" y2="95" stroke="#F8FAFC" strokeWidth="0.5" />
            <circle cx="80" cy="50" r="12" fill="none" stroke="#F8FAFC" strokeWidth="0.5" />
            <circle cx="80" cy="50" r="0.85" fill="#F8FAFC" />

            <rect x="5" y="22" width="22" height="56" fill="none" stroke="#F8FAFC" strokeWidth="0.5" />
            <rect x="5" y="37" width="7.5" height="26" fill="none" stroke="#F8FAFC" strokeWidth="0.5" />
            <rect x="2.2" y="43" width="2.8" height="14" fill="none" stroke="#F8FAFC" strokeWidth="0.45" />
            <circle cx="20" cy="50" r="0.7" fill="#F8FAFC" />
            <path d="M 27 40.5 A 12 12 0 0 1 27 59.5" fill="none" stroke="#F8FAFC" strokeWidth="0.5" />

            <rect x="133" y="22" width="22" height="56" fill="none" stroke="#F8FAFC" strokeWidth="0.5" />
            <rect x="147.5" y="37" width="7.5" height="26" fill="none" stroke="#F8FAFC" strokeWidth="0.5" />
            <rect x="155" y="43" width="2.8" height="14" fill="none" stroke="#F8FAFC" strokeWidth="0.45" />
            <circle cx="140" cy="50" r="0.7" fill="#F8FAFC" />
            <path d="M 133 40.5 A 12 12 0 0 0 133 59.5" fill="none" stroke="#F8FAFC" strokeWidth="0.5" />

            <path d="M 5 8 A 3 3 0 0 0 8 5" fill="none" stroke="#F8FAFC" strokeWidth="0.5" />
            <path d="M 152 5 A 3 3 0 0 0 155 8" fill="none" stroke="#F8FAFC" strokeWidth="0.5" />
            <path d="M 5 92 A 3 3 0 0 1 8 95" fill="none" stroke="#F8FAFC" strokeWidth="0.5" />
            <path d="M 152 95 A 3 3 0 0 1 155 92" fill="none" stroke="#F8FAFC" strokeWidth="0.5" />
          </svg>

          {/* 11 Formation Slots */}
          {sideFormationDef.slots.map((slot, idx) => {
            const cardId = drafted.starters[idx];
            const card = cardId ? cardsById.get(cardId) : undefined;
            const isTargetSlotNow = Boolean(
              !isCompleted &&
                activeTurn &&
                activeTurn.targetSide === side &&
                activeTurn.slotIndex === idx
            );
            const fit = card ? getPositionFit(card.position, slot.role) : undefined;
            const effOvr = card ? getEffectiveOvr(card, slot.role) : undefined;
            const matchingTurnIdx = turns.findIndex(
              (trn) => trn.targetSide === side && trn.slotIndex === idx
            );

            const horizX = 100 - slot.y;
            const horizY = slot.x;

            const handleSlotClick = () => {
              if (matchingTurnIdx >= 0) {
                setCurrentTurnIdx(matchingTurnIdx);
              }
            };

            return (
              <div
                key={`${sideFormationDef.id}-${side}-${slot.slotIndex}`}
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
                      selected={isTargetSlotNow}
                      onClick={matchingTurnIdx >= 0 ? handleSlotClick : undefined}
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
                    className={`w-[68px] h-[92px] rounded-xl border-2 border-dashed flex flex-col items-center justify-center gap-1 transition-transform cursor-pointer ${
                      isTargetSlotNow
                        ? side === 'B'
                          ? 'border-sky-400 bg-sky-500/30 text-white scale-105'
                          : 'border-emerald-400 bg-emerald-500/30 text-white scale-105'
                        : 'border-white/30 bg-black/45 hover:border-amber-400/80 text-slate-300'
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
  const pickerTeam = activeTurn?.pickerSide === 'A' ? draftedSquadA : draftedSquadB;
  const targetTeam = activeTurn?.targetSide === 'A' ? draftedSquadA : draftedSquadB;
  const opensUsed = activeTurn?.openedIndices.length ?? 0;
  const opensRemaining = Math.max(0, MAX_OPENS_PER_TURN - opensUsed);
  const isTurnFinalized = Boolean(activeTurn?.assignedCardId);

  const isSelfPickTurn = Boolean(activeTurn && activeTurn.pickerSide === activeTurn.targetSide);

  return (
    <div dir={dir} className="space-y-5">
      {/* Header & Configuration Bar */}
      <div className="bg-[#131B24] border border-white/10 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center text-amber-300 shrink-0">
              <PackageOpen className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-display font-bold text-white">
                {t('لعبة الصندوق السري', 'Secret Box Draft')}
              </h2>
              <p className="text-xs text-slate-400">
                {targetMode === 'self'
                  ? t(
                      'في كل مركز يختار كل لاعب لاعباً لتشكيلته من بين 4 صناديق مجهولة: عند فتح صندوق يمكنك اختياره أو فتح صندوق ثانٍ يُلزمك باختياره — فريقان وتشكيلتان مستقلتان عن صانع التشكيلات واللاعب الخفي.',
                      'For each position, each player picks a card for their own squad from 4 mystery boxes: open a 1st box to keep it or gamble on a 2nd box (mandatory once opened) — independent from Squad Builder and Hidden Player.'
                    )
                  : t(
                      'في كل مركز يختار كل لاعب لاعباً لتشكيلة خصمه من بين 4 صناديق مجهولة: عند فتح صندوق يمكنك اختياره أو فتح صندوق ثانٍ يُلزمك باختياره — فريقان وتشكيلتان مستقلتان عن صانع التشكيلات واللاعب الخفي.',
                      'For each position, pick an opponent card from 4 mystery boxes: open a 1st box to keep it or gamble on a 2nd box (which becomes mandatory) — both teams and formations stay independent from Squad Builder and Hidden Player.'
                    )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Target Mode Toggle: Pick for Opponent vs Pick for Myself */}
            <div
              role="group"
              aria-label={t('جهة الاختيار', 'Pick Target Mode')}
              className="flex items-center gap-1 p-1 bg-[#0B1117] border border-white/10 rounded-xl shrink-0"
            >
              <button
                type="button"
                onClick={() => handleChangeTargetMode('opponent')}
                aria-pressed={targetMode === 'opponent'}
                className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  targetMode === 'opponent'
                    ? 'bg-amber-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />
                <span>{t('الاختيار للخصم', 'Pick for Opponent')}</span>
              </button>
              <button
                type="button"
                onClick={() => handleChangeTargetMode('self')}
                aria-pressed={targetMode === 'self'}
                className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  targetMode === 'self'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <UserCheck className="w-3.5 h-3.5 shrink-0" />
                <span>{t('الاختيار لنفسي', 'Pick for Myself')}</span>
              </button>
            </div>

            {totalTurns > 0 && !isCompleted && (
              <button
                type="button"
                onClick={handleAutoCompleteRemaining}
                className="flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-amber-200 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FastForward className="w-3.5 h-3.5" />
                <span>{t('إكمال تلقائي', 'Auto-Finish')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => startNewGame(formationA, formationB, targetMode)}
              disabled={!canDraftAny}
              className="flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-white/5 hover:bg-white/10 text-white border border-white/10 rounded-xl transition-colors disabled:opacity-45 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{t('لعبة جديدة', 'New Game')}</span>
            </button>
          </div>
        </div>

        {/* Independent Team A & Team B Controls (Own Name, Style & Formation Each) */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 pt-3 border-t border-white/10">
          <div className="bg-[#0B1117]/70 border border-emerald-500/25 rounded-xl p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-emerald-300">
                {t('الفريق الأول (الصندوق السري)', 'Secret Box Team 1')}
              </span>
              <span className="text-[11px] text-slate-400">
                {t('تشكيلة مستقلة', 'Independent Squad')}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <div className="sm:col-span-5">
                <label className="block text-[10px] text-slate-400 mb-1">
                  {t('اسم الفريق الأول', 'Team 1 Name')}
                </label>
                <input
                  type="text"
                  maxLength={40}
                  value={teamA.name}
                  onChange={(e) => setTeamA((prev) => ({ ...prev, name: e.target.value }))}
                  placeholder={t('فريق الصندوق 1', 'Box Team 1')}
                  className="w-full px-3 py-2 text-xs font-semibold bg-[#0B1117] border border-white/10 rounded-xl text-white focus:outline-none focus:border-emerald-500"
                />
              </div>
              <div className="sm:col-span-4">
                <label className="block text-[10px] text-slate-400 mb-1">
                  {t('تشكيلة الفريق الأول', 'Team 1 Formation')}
                </label>
                <select
                  aria-label={t('تشكيلة الفريق الأول', 'Team 1 Formation')}
                  value={formationA}
                  onChange={(e) =>
                    handleChangeSideFormation('A', e.target.value as FormationId)
                  }
                  className="w-full px-2.5 py-2 text-xs font-semibold bg-[#0B1117] border border-white/10 rounded-xl text-white focus:outline-none focus:border-emerald-500"
                >
                  {FORMATION_LIST.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.id} — {isAr ? f.nameAr : FORMATION_EN[f.id].nameEn}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[10px] text-slate-400 mb-1">
                  {t('الأسلوب التكتيكي', 'Tactical Style')}
                </label>
                <select
                  aria-label={t('أسلوب الفريق الأول', 'Team 1 Style')}
                  value={teamA.tacticalStyle}
                  onChange={(e) =>
                    setTeamA((prev) => ({
                      ...prev,
                      tacticalStyle: e.target.value as TacticalStyle,
                    }))
                  }
                  className="w-full px-2 py-2 text-xs font-semibold bg-[#0B1117] border border-white/10 rounded-xl text-slate-200 focus:outline-none focus:border-emerald-500"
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
          </div>

          <div className="bg-[#0B1117]/70 border border-sky-500/25 rounded-xl p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-sky-300">
                {t('الفريق الثاني (الصندوق السري)', 'Secret Box Team 2')}
              </span>
              <span className="text-[11px] text-slate-400">
                {t('تشكيلة مستقلة', 'Independent Squad')}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <div className="sm:col-span-5">
                <label className="block text-[10px] text-slate-400 mb-1">
                  {t('اسم الفريق الثاني', 'Team 2 Name')}
                </label>
                <input
                  type="text"
                  maxLength={40}
                  value={teamB.name}
                  onChange={(e) => setTeamB((prev) => ({ ...prev, name: e.target.value }))}
                  placeholder={t('فريق الصندوق 2', 'Box Team 2')}
                  className="w-full px-3 py-2 text-xs font-semibold bg-[#0B1117] border border-white/10 rounded-xl text-white focus:outline-none focus:border-sky-500"
                />
              </div>
              <div className="sm:col-span-4">
                <label className="block text-[10px] text-slate-400 mb-1">
                  {t('تشكيلة الفريق الثاني', 'Team 2 Formation')}
                </label>
                <select
                  aria-label={t('تشكيلة الفريق الثاني', 'Team 2 Formation')}
                  value={formationB}
                  onChange={(e) =>
                    handleChangeSideFormation('B', e.target.value as FormationId)
                  }
                  className="w-full px-2.5 py-2 text-xs font-semibold bg-[#0B1117] border border-white/10 rounded-xl text-white focus:outline-none focus:border-sky-500"
                >
                  {FORMATION_LIST.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.id} — {isAr ? f.nameAr : FORMATION_EN[f.id].nameEn}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[10px] text-slate-400 mb-1">
                  {t('الأسلوب التكتيكي', 'Tactical Style')}
                </label>
                <select
                  aria-label={t('أسلوب الفريق الثاني', 'Team 2 Style')}
                  value={teamB.tacticalStyle}
                  onChange={(e) =>
                    setTeamB((prev) => ({
                      ...prev,
                      tacticalStyle: e.target.value as TacticalStyle,
                    }))
                  }
                  className="w-full px-2 py-2 text-xs font-semibold bg-[#0B1117] border border-white/10 rounded-xl text-slate-200 focus:outline-none focus:border-sky-500"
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
          </div>
        </div>

        {/* Low card count advisory */}
        {!canDraftFull && (
          <div className="px-3.5 py-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 flex items-center gap-2">
            <Users className="w-4 h-4 shrink-0 text-amber-300" />
            <span>
              {cards.length < 2
                ? t(
                    'أضف كارتين على الأقل في مكتبة الكروت (ويُفضّل 25 كارتاً لظهور 4 صناديق في كل دور حتى النهاية) للبدء بلعبة الصندوق السري.',
                    'Add at least 2 cards (25+ recommended for 4 full boxes in every turn) in the Card Library to play Secret Box Draft.'
                  )
                : t(
                    `لديك حالياً ${cards.length} كارتاً — سيكفي السحب لـ ${totalTurns / 2} مراكز (${totalTurns} أدوار). أضف ${Math.max(0, 22 - cards.length)} كارتاً إضافياً لاكتمال التشكيلتين 11 ضد 11.`,
                    `You currently have ${cards.length} cards — enough for ${totalTurns / 2} positions (${totalTurns} turns). Add ${Math.max(0, 22 - cards.length)} more cards for full 11v11.`
                  )}
            </span>
          </div>
        )}
      </div>

      {/* Turn Progress Strip */}
      {totalTurns > 0 && (
        <div className="bg-[#131B24] border border-white/10 rounded-2xl p-3 overflow-x-auto">
          <div className="flex items-center gap-1.5 min-w-max">
            {turns.map((trn, tIdx) => {
              const done = Boolean(trn.assignedCardId);
              const isCurrent = !isCompleted && tIdx === currentTurnIdx;
              const isViewed = tIdx === currentTurnIdx;
              return (
                <button
                  key={trn.turnIndex}
                  type="button"
                  onClick={() => setCurrentTurnIdx(tIdx)}
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-mono font-bold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isCurrent || (isViewed && !done)
                      ? 'bg-emerald-600 border-emerald-500 text-white'
                      : done
                      ? isViewed
                        ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                        : 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                      : 'bg-[#0B1117] border-white/10 text-slate-400 hover:text-white'
                  }`}
                >
                  {done && <Check className="w-3 h-3" />}
                  <span>{tIdx + 1}.</span>
                  <span>{trn.slotLabel}</span>
                  <span className="opacity-75 text-[10px]">
                    {trn.pickerSide === 'A'
                      ? trn.targetSide === 'A'
                        ? '1→1'
                        : '1→2'
                      : trn.targetSide === 'B'
                      ? '2→2'
                      : '2→1'}
                  </span>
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
                  {t('اكتملت تشكيلتا الصندوق السري!', 'Secret Box Squads Completed!')}
                </h3>
                <p className="text-xs text-slate-300 tabular-nums">
                  {t(
                    `${draftedSquadA.name} (OVR ${metricsA.ovr}) ضد ${draftedSquadB.name} (OVR ${metricsB.ovr}) — يمكنك الآن محاكاة المباراة بين التشكيلتين مباشرة.`,
                    `${draftedSquadA.name} (OVR ${metricsA.ovr}) vs ${draftedSquadB.name} (OVR ${metricsB.ovr}) — launch the match simulation between both squads now.`
                  )}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handlePlayMatch('setup')}
                disabled={!canSimulate}
                className="flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold bg-white/10 hover:bg-white/15 border border-white/15 text-slate-100 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45"
              >
                <Swords className="w-4 h-4 text-amber-300" />
                <span>{t('مقارنة وإعداد المباراة', 'Match Setup')}</span>
              </button>

              <button
                type="button"
                onClick={() => handlePlayMatch('instant')}
                disabled={!canSimulate}
                className="flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold bg-sky-600 hover:bg-sky-500 text-white rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45"
              >
                <FastForward className="w-4 h-4" />
                <span>{t('محاكاة فورية للنتيجة', 'Instant Result')}</span>
              </button>

              <button
                type="button"
                onClick={() => handlePlayMatch('live')}
                disabled={!canSimulate}
                className="flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>{t('ابدأ المحاكاة المباشرة!', 'Start Live Match!')}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Active Turn Arena (4 Mystery Boxes) */}
      {activeTurn && (
        <div className="bg-[#131B24] border border-white/10 rounded-2xl p-4 sm:p-6 space-y-5">
          {/* Turn Header */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/10">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300 tabular-nums">
                <span className="font-mono font-bold text-amber-300">
                  {t(`الجولة ${currentTurnIdx + 1} / ${totalTurns}`, `Round ${currentTurnIdx + 1} / ${totalTurns}`)}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-display font-bold text-white text-sm">
                  {t(
                    `مركز ${POSITION_LABELS_AR[activeTurn.role]} (${activeTurn.slotLabel})`,
                    `${POSITION_LABELS_EN[activeTurn.role]} (${activeTurn.slotLabel})`
                  )}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono font-semibold text-slate-300">
                  {t(
                    `الصناديق المفتوحة: ${opensUsed} / ${MAX_OPENS_PER_TURN}`,
                    `Opened: ${opensUsed} / ${MAX_OPENS_PER_TURN}`
                  )}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm font-semibold">
                <span className="text-slate-300">{t('يختار الآن:', 'Picking Now:')}</span>
                <span
                  className={
                    activeTurn.pickerSide === 'A' ? 'text-emerald-300 font-bold' : 'text-sky-300 font-bold'
                  }
                >
                  {pickerTeam.name}
                </span>
                <ArrowLeftRight className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span className="text-slate-300">
                  {isSelfPickTurn
                    ? t('لصالح فريقه (لنفسه):', 'For Own Team:')
                    : t('لصالح خصمه:', 'For Opponent:')}
                </span>
                <span
                  className={
                    activeTurn.targetSide === 'A' ? 'text-emerald-300 font-bold' : 'text-sky-300 font-bold'
                  }
                >
                  {targetTeam.name}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!isTurnFinalized ? (
                <div className="px-3.5 py-2 rounded-xl bg-[#0B1117] border border-white/10 text-xs font-semibold text-slate-200 tabular-nums">
                  {opensUsed === 0
                    ? t(
                        'افتح صندوقاً أولاً لاختياره أو فتح صندوق آخر',
                        'Open a 1st box to pick it or risk opening a 2nd box'
                      )
                    : opensUsed === 1
                    ? t(
                        'يمكنك اختيار الصندوق المفتوح الآن أو فتح صندوق ثانٍ (إلزامي عند فتحه)',
                        'Pick the 1st opened box now, or open a 2nd box (mandatory once opened)'
                      )
                    : isSelfPickTurn
                    ? t(
                        'تم فتح الصندوق الثاني — يجب اختيار الصندوق الثاني المفتوح لفريقك',
                        '2nd box opened — picking the 2nd opened box for your team is mandatory'
                      )
                    : t(
                        'تم فتح الصندوق الثاني — يجب اختيار الصندوق الثاني المفتوح للخصم',
                        '2nd box opened — picking the 2nd opened box is mandatory'
                      )}
                </div>
              ) : completedCount < totalTurns ? (
                <button
                  type="button"
                  onClick={handleNextTurn}
                  className="flex items-center gap-2 px-4 py-2 text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>{t('الجولة التالية', 'Next Round')}</span>
                </button>
              ) : null}
            </div>
          </div>

          {/* 4 Mystery Boxes Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {activeTurn.boxCardIds.map((cardId, boxIdx) => {
              const card = cardsById.get(cardId);
              if (!card) return null;

              const openOrder = activeTurn.openedIndices.indexOf(boxIdx); // -1, 0 (1st), 1 (2nd)
              const isOpened = openOrder >= 0;
              const isSelected = activeTurn.selectedBoxIndex === boxIdx;
              const canOpenThis = !isTurnFinalized && !isOpened && opensRemaining > 0;
              const isMandatorySecond =
                !isTurnFinalized && opensUsed >= 2 && openOrder === 1;
              const isPassedFirst =
                !isTurnFinalized && opensUsed >= 2 && openOrder === 0;
              const canPickThis =
                !isTurnFinalized &&
                isOpened &&
                (opensUsed === 1 ? openOrder === 0 : openOrder === 1);
              const wasSealedRevealed = isTurnFinalized && !isOpened;
              const showCardFace = isOpened || isTurnFinalized;

              const fit = getPositionFit(card.position, activeTurn.role);
              const effOvr = getEffectiveOvr(card, activeTurn.role);

              return (
                <div
                  key={`${activeTurn.turnIndex}-box-${boxIdx}`}
                  className={`rounded-2xl border p-4 flex flex-col items-center justify-between gap-3.5 transition-all ${
                    isSelected
                      ? activeTurn.targetSide === 'A'
                        ? 'bg-emerald-500/12 border-emerald-500/65 ring-1 ring-emerald-500/35'
                        : 'bg-sky-500/12 border-sky-500/65 ring-1 ring-sky-500/35'
                      : isMandatorySecond
                      ? activeTurn.targetSide === 'A'
                        ? 'bg-emerald-500/10 border-emerald-400 ring-1 ring-emerald-400/40'
                        : 'bg-sky-500/10 border-sky-400 ring-1 ring-sky-400/40'
                      : isPassedFirst
                      ? 'bg-[#0B1117]/75 border-white/10 opacity-65'
                      : wasSealedRevealed
                      ? 'bg-[#0E151D] border-purple-400/40'
                      : isTurnFinalized
                      ? 'bg-[#0E151D] border-white/15'
                      : isOpened
                      ? 'bg-[#0E151D] border-amber-400/55'
                      : opensRemaining === 0
                      ? 'bg-[#0B1117]/70 border-white/10 opacity-65'
                      : 'bg-gradient-to-b from-[#1D182B] via-[#131B24] to-[#0B1117] border-white/15 hover:border-amber-400/55'
                  }`}
                >
                  {/* Box Top Header */}
                  <div className="w-full flex items-center justify-between text-xs text-slate-300 font-mono">
                    <span className="font-bold text-amber-300">
                      {t(`صندوق ${boxIdx + 1}`, `Box ${boxIdx + 1}`)}
                    </span>
                    <span
                      className={
                        isSelected
                          ? activeTurn.targetSide === 'A'
                            ? 'text-emerald-300 font-semibold'
                            : 'text-sky-300 font-semibold'
                          : wasSealedRevealed
                          ? 'text-purple-300 font-semibold'
                          : 'text-slate-400'
                      }
                    >
                      {isSelected
                        ? isSelfPickTurn
                          ? t('تم اختياره للفريق', 'Picked for Team')
                          : t('تم اختياره للخصم', 'Sent to Opponent')
                        : wasSealedRevealed
                        ? t('مغلق · تم كشفه', 'Sealed · Revealed')
                        : isTurnFinalized && openOrder === 0
                        ? t('كان المفتوح الأول', 'Was 1st Opened')
                        : isTurnFinalized && openOrder === 1
                        ? t('كان المفتوح الثاني', 'Was 2nd Opened')
                        : isMandatorySecond
                        ? t('المفتوح الثاني · إلزامي', '2nd Opened · Required')
                        : isPassedFirst
                        ? t('المفتوح الأول · تم تجاوزه', '1st Opened · Passed')
                        : isOpened
                        ? t('المفتوح الأول', '1st Opened')
                        : opensRemaining === 0
                        ? t('مغلق · انتهى الفتح', 'Sealed · Locked')
                        : t('مغلق', 'Sealed')}
                    </span>
                  </div>

                  {/* Box Visual Content */}
                  {showCardFace ? (
                    <div className="flex flex-col items-center gap-2">
                      <FifaCardView
                        card={card}
                        size="sm"
                        effectiveOvr={effOvr}
                        fitStatus={fit}
                      />
                      <div className="text-center space-y-0.5">
                        <div className="text-sm font-display font-bold text-white truncate max-w-[160px]">
                          {card.name}
                        </div>
                        <div className="flex items-center justify-center gap-1.5 text-[11px] font-mono tabular-nums text-slate-300">
                          <span className="text-amber-300 font-bold">OVR {effOvr}</span>
                          <span aria-hidden="true">·</span>
                          <span>{card.position}</span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={
                              fit === 'exact'
                                ? 'text-emerald-300'
                                : fit === 'close'
                                ? 'text-amber-300'
                                : 'text-rose-300'
                            }
                          >
                            {fit === 'exact'
                              ? t('مطابق', 'Exact')
                              : fit === 'close'
                              ? t('قريب', 'Close')
                              : t('خارج المركز', 'Out')}
                          </span>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={!canOpenThis}
                      onClick={() => {
                        if (canOpenThis) handleOpenBox(boxIdx);
                      }}
                      className={`group w-full flex flex-col items-center gap-3 py-4 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                        canOpenThis ? 'cursor-pointer' : 'cursor-not-allowed'
                      }`}
                    >
                      <div
                        className={`w-[104px] h-[144px] rounded-xl border-2 border-amber-400/45 bg-gradient-to-b from-[#2A1D42] via-[#18132B] to-[#0B0F19] flex flex-col items-center justify-center gap-2 transition-transform duration-150 ${
                          canOpenThis ? 'group-hover:scale-[1.04]' : ''
                        }`}
                      >
                        <div className="w-11 h-11 rounded-xl bg-amber-400/15 border border-amber-400/40 flex items-center justify-center text-amber-300">
                          {canOpenThis ? (
                            <PackageOpen className="w-5 h-5" />
                          ) : (
                            <Lock className="w-5 h-5" />
                          )}
                        </div>
                        <span className="font-mono text-xl font-extrabold text-amber-300">
                          ?
                        </span>
                        <span className="text-[11px] font-mono text-slate-300">
                          {activeTurn.slotLabel}
                        </span>
                      </div>
                      <span className="text-xs text-slate-400">
                        {canOpenThis
                          ? opensUsed === 1
                            ? t('أو افتح هذا الصندوق (إلزامي)', 'Or open 2nd box (mandatory)')
                            : t('اضغط لفتح الصندوق', 'Click to open box')
                          : t('مغلق — اختيار الثاني إلزامي', 'Sealed — 2nd box mandatory')}
                      </span>
                    </button>
                  )}

                  {/* Box Bottom Action Button */}
                  {!isTurnFinalized ? (
                    canPickThis ? (
                      <button
                        type="button"
                        onClick={() => handleAssignBoxToOpponent(boxIdx)}
                        className={`w-full py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                          activeTurn.targetSide === 'B'
                            ? 'bg-sky-600 hover:bg-sky-500 text-white'
                            : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">
                          {isMandatorySecond
                            ? t(
                                `تأكيد الثاني (إلزامي) لـ ${targetTeam.name}`,
                                `Confirm 2nd for ${targetTeam.name}`
                              )
                            : t(
                                `تأكيد ومنح لـ ${targetTeam.name}`,
                                `Confirm for ${targetTeam.name}`
                              )}
                        </span>
                      </button>
                    ) : isPassedFirst ? (
                      <div className="w-full py-2 px-3 rounded-xl bg-black/30 border border-white/10 text-xs text-slate-400 text-center truncate">
                        {t('تم تجاوزه بفتح الثاني', 'Passed (2nd opened)')}
                      </div>
                    ) : canOpenThis ? (
                      <button
                        type="button"
                        onClick={() => handleOpenBox(boxIdx)}
                        className="w-full py-2 px-3 rounded-xl text-xs font-bold bg-amber-600 hover:bg-amber-500 text-white flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {opensUsed === 1
                            ? t('فتح صندوق آخر (إلزامي)', 'Open 2nd Box (Mandatory)')
                            : t('فتح الصندوق', 'Open Box')}
                        </span>
                      </button>
                    ) : (
                      <div className="w-full py-2 px-3 rounded-xl bg-black/30 border border-white/10 text-xs text-slate-500 flex items-center justify-center gap-1.5">
                        <Lock className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">
                          {t('مغلق — اختيار الثاني إلزامي', 'Locked')}
                        </span>
                      </div>
                    )
                  ) : isSelected ? (
                    <div
                      className={`w-full py-2 px-3 rounded-xl border text-xs font-bold text-center truncate ${
                        activeTurn.targetSide === 'A'
                          ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                          : 'bg-sky-500/15 border-sky-500/40 text-sky-300'
                      }`}
                    >
                      {t(`انضم إلى ${targetTeam.name}`, `Assigned to ${targetTeam.name}`)}
                    </div>
                  ) : wasSealedRevealed ? (
                    <div className="w-full py-2 px-3 rounded-xl bg-purple-500/10 border border-purple-400/25 text-xs text-purple-200 text-center truncate">
                      {t('محتوى الصندوق المغلق', 'Sealed Box Contents')}
                    </div>
                  ) : (
                    <div className="w-full py-2 px-3 rounded-xl bg-black/25 border border-white/10 text-xs text-slate-400 text-center">
                      {t('لم يُختر', 'Not Selected')}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Post-Confirmation Banner: Sealed Boxes Revealed & Manual Next Round Gate */}
          {isTurnFinalized && (
            <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-slate-200">
                <Eye className="w-4 h-4 text-purple-300 shrink-0" />
                <span>
                  {completedCount < totalTurns
                    ? t(
                        'تم تأكيد الاختيار وكشف محتويات الصناديق المغلقة — اضغط "الجولة التالية" لبدء الجولة القادمة.',
                        'Pick confirmed and sealed boxes revealed — click "Next Round" to start the next round.'
                      )
                    : t(
                        'تم تأكيد الاختيار الأخير وكشف محتويات جميع الصناديق المغلقة.',
                        'Final pick confirmed and all sealed box contents revealed.'
                      )}
                </span>
              </div>

              {completedCount < totalTurns && (
                <button
                  type="button"
                  onClick={handleNextTurn}
                  className="flex items-center gap-2 px-5 py-2.5 text-xs sm:text-sm font-bold bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>{t('الجولة التالية', 'Next Round')}</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Quick Simulate Bar once both teams have >= 5 players */}
      {!isCompleted && canSimulate && (
        <div className="bg-[#131B24] border border-emerald-500/30 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-slate-200">
            <Swords className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>
              {t(
                `التشكيلتان جاهزتان للمحاكاة (${draftedSquadA.name} ضد ${draftedSquadB.name}) — أو أكمل باقي الصناديق أولاً.`,
                `Both squads are ready to simulate (${draftedSquadA.name} vs ${draftedSquadB.name}) — or finish remaining turns first.`
              )}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handlePlayMatch('instant')}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-sky-600 hover:bg-sky-500 text-white rounded-xl transition-colors whitespace-nowrap cursor-pointer"
            >
              <FastForward className="w-3.5 h-3.5" />
              <span>{t('محاكاة فورية', 'Instant Match')}</span>
            </button>
            <button
              type="button"
              onClick={() => handlePlayMatch('live')}
              className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl transition-colors whitespace-nowrap cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>{t('محاكاة مباشرة', 'Live Match')}</span>
            </button>
          </div>
        </div>
      )}

      {/* Live Dual Green Pitches */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {renderSquadBoard('A', draftedSquadA, metricsA)}
        {renderSquadBoard('B', draftedSquadB, metricsB)}
      </div>
    </div>
  );
};
