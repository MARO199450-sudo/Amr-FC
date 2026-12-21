import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  FastForward,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  FORMATION_FAMILIES,
  FORMATION_LIST,
  getFormationDef,
  TACTICAL_STYLE_INFO,
} from '../data/formations';
import { STADIUM_PITCH_IMAGE } from '../data/starterData';
import {
  FormationId,
  MatchEvent,
  MatchRecord,
  PlayerCard,
  Squad,
  TacticalStyle,
  TeamMatchStats,
} from '../types/fifa';
import { calculateSquadMetrics } from '../utils/chemistry';
import {
  FORMATION_EN,
  FORMATION_FAMILY_EN,
  TACTICAL_STYLE_EN,
  useLanguage,
} from '../utils/i18n';
import { simulateMatchMinute } from '../utils/matchEngine';
import { stadiumAudio } from '../utils/sound';
import { FifaCardView } from './FifaCardView';

interface MatchSimulatorProps {
  cards: PlayerCard[];
  squads: Squad[];
  overrideSquads?: [Squad, Squad];
  initialHomeSquadId?: string;
  initialAwaySquadId?: string;
  initialSimAction?: 'setup' | 'live' | 'instant';
  initialSimActionKey?: number;
  onUpdateSquad: (squad: Squad) => void;
  onMatchFinished: (record: MatchRecord) => void;
  onGoToSquads: () => void;
}

type MatchPhase = 'SETUP' | 'PLAYING' | 'PAUSED' | 'FINISHED';
type SimSpeed = 1 | 2 | 4;

const EMPTY_STATS: TeamMatchStats = {
  possession: 50,
  shots: 0,
  shotsOnTarget: 0,
  xg: 0,
  passes: 0,
  tackles: 0,
  corners: 0,
  yellowCards: 0,
  redCards: 0,
};

export const MatchSimulator: React.FC<MatchSimulatorProps> = ({
  cards,
  squads,
  overrideSquads,
  initialHomeSquadId,
  initialAwaySquadId,
  initialSimAction,
  initialSimActionKey,
  onUpdateSquad,
  onMatchFinished,
  onGoToSquads,
}) => {
  const { lang, isAr, dir, t } = useLanguage();
  const [phase, setPhase] = useState<MatchPhase>('SETUP');
  const [overrideEdits, setOverrideEdits] = useState<{
    key?: number;
    edits: Record<string, Squad>;
  }>({ key: initialSimActionKey, edits: {} });

  const activeOverrides = useMemo(() => {
    const map: Record<string, Squad> = {};
    if (overrideSquads) {
      overrideSquads.forEach((sq) => {
        map[sq.id] = sq;
      });
    }
    if (overrideEdits.key === initialSimActionKey) {
      Object.entries(overrideEdits.edits).forEach(([id, sq]) => {
        map[id] = sq;
      });
    }
    return map;
  }, [overrideSquads, overrideEdits, initialSimActionKey]);

  const selectableSquads = useMemo(() => {
    const merged = squads.map((sq) => activeOverrides[sq.id] ?? sq);
    Object.values(activeOverrides).forEach((ov) => {
      if (!merged.some((m) => m.id === ov.id)) {
        merged.unshift(ov);
      }
    });
    return merged;
  }, [squads, activeOverrides]);

  const overrideIds = useMemo(
    () => new Set(Object.keys(activeOverrides)),
    [activeOverrides]
  );

  const [homeSquadId, setHomeSquadId] = useState<string>(
    initialHomeSquadId && selectableSquads.some((s) => s.id === initialHomeSquadId)
      ? initialHomeSquadId
      : selectableSquads[0]?.id ?? ''
  );
  const [awaySquadId, setAwaySquadId] = useState<string>(() => {
    if (
      initialAwaySquadId &&
      selectableSquads.some((s) => s.id === initialAwaySquadId) &&
      initialAwaySquadId !== initialHomeSquadId
    ) {
      return initialAwaySquadId;
    }
    return (
      selectableSquads.find((s) => s.id !== initialHomeSquadId)?.id ??
      selectableSquads[1]?.id ??
      selectableSquads[0]?.id ??
      ''
    );
  });
  const [speed, setSpeed] = useState<SimSpeed>(2);
  const [muted, setMuted] = useState(false);

  // Live simulation state
  const [minute, setMinute] = useState(0);
  const [homeScore, setHomeScore] = useState(0);
  const [awayScore, setAwayScore] = useState(0);
  const [ballPos, setBallPos] = useState<{ x: number; y: number }>({ x: 50, y: 50 });
  const [activeSide, setActiveSide] = useState<'home' | 'away'>('home');
  const [events, setEvents] = useState<MatchEvent[]>([]);
  const [homeStats, setHomeStats] = useState<TeamMatchStats>({ ...EMPTY_STATS });
  const [awayStats, setAwayStats] = useState<TeamMatchStats>({ ...EMPTY_STATS });
  const [goalBanner, setGoalBanner] = useState<string | null>(null);

  // Live working copies of squads so mid-match substitutions don't mutate saved templates
  const [liveHomeSquad, setLiveHomeSquad] = useState<Squad | null>(null);
  const [liveAwaySquad, setLiveAwaySquad] = useState<Squad | null>(null);
  const [homeSubBoost, setHomeSubBoost] = useState(0);
  const [awaySubBoost, setAwaySubBoost] = useState(0);
  const [subSide, setSubSide] = useState<'home' | 'away'>('home');
  const [selectedBenchIdx, setSelectedBenchIdx] = useState<number | null>(null);
  const [showSubPanel, setShowSubPanel] = useState(false);

  // Refs for accurate tick closure and clean unmount
  const homePossTicksRef = useRef(0);
  const playerRatingsRef = useRef<Record<string, number>>({});
  const finishedSavedRef = useRef(false);
  const triggeredActionKeyRef = useRef<number | null>(null);

  const cardsById = useMemo(() => {
    const map = new Map<string, PlayerCard>();
    cards.forEach((c) => map.set(c.id, c));
    return map;
  }, [cards]);

  const homeSquad = useMemo(
    () => selectableSquads.find((s) => s.id === homeSquadId) ?? selectableSquads[0],
    [selectableSquads, homeSquadId]
  );
  const awaySquad = useMemo(
    () =>
      selectableSquads.find((s) => s.id === awaySquadId) ??
      selectableSquads.find((s) => s.id !== homeSquad?.id) ??
      selectableSquads[1] ??
      selectableSquads[0],
    [selectableSquads, awaySquadId, homeSquad?.id]
  );

  const homeMetrics = useMemo(
    () => (homeSquad ? calculateSquadMetrics(homeSquad, cardsById) : null),
    [homeSquad, cardsById]
  );
  const awayMetrics = useMemo(
    () => (awaySquad ? calculateSquadMetrics(awaySquad, cardsById) : null),
    [awaySquad, cardsById]
  );

  const activeHome = liveHomeSquad ?? homeSquad;
  const activeAway = liveAwaySquad ?? awaySquad;

  const handleSquadSetupEdit = (updated: Squad) => {
    if (
      overrideIds.has(updated.id) ||
      updated.id.startsWith('hidden-draft-') ||
      updated.id.startsWith('secret-box-')
    ) {
      setOverrideEdits((prev) => ({
        key: initialSimActionKey,
        edits: {
          ...(prev.key === initialSimActionKey ? prev.edits : {}),
          [updated.id]: updated,
        },
      }));
      return;
    }
    onUpdateSquad(updated);
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    stadiumAudio.muted = next;
  };

  const resetLiveState = (hSq: Squad, aSq: Squad) => {
    setMinute(0);
    setHomeScore(0);
    setAwayScore(0);
    setBallPos({ x: 50, y: 50 });
    setActiveSide('home');
    setHomeStats({ ...EMPTY_STATS });
    setAwayStats({ ...EMPTY_STATS });
    setGoalBanner(null);
    setLiveHomeSquad({ ...hSq, starters: [...hSq.starters], bench: [...hSq.bench] });
    setLiveAwaySquad({ ...aSq, starters: [...aSq.starters], bench: [...aSq.bench] });
    setHomeSubBoost(0);
    setAwaySubBoost(0);
    setSelectedBenchIdx(null);
    setShowSubPanel(false);
    homePossTicksRef.current = 0;
    finishedSavedRef.current = false;

    const initRatings: Record<string, number> = {};
    [...hSq.starters, ...aSq.starters].forEach((id) => {
      if (id) initRatings[id] = 6.5;
    });
    playerRatingsRef.current = initRatings;

    setEvents([
      {
        id: 'ev-kickoff',
        minute: 1,
        side: 'neutral',
        type: 'kickoff',
        text: t(
          `انطلاق صافرة البداية بين ${hSq.name} و${aSq.name}!`,
          `Kick-off between ${hSq.name} and ${aSq.name}!`
        ),
      },
    ]);
  };

  const finalizeMatch = (
    finalHomeScore: number,
    finalAwayScore: number,
    finalHomeStats: TeamMatchStats,
    finalAwayStats: TeamMatchStats,
    finalEvents: MatchEvent[],
    hSq: Squad,
    aSq: Squad
  ) => {
    if (finishedSavedRef.current) return;
    finishedSavedRef.current = true;
    stadiumAudio.playWhistle(true);

    // Determine Man of the Match
    let bestId: string | undefined;
    let bestRating = 0;
    Object.entries(playerRatingsRef.current).forEach(([id, rating]) => {
      if (rating > bestRating && cardsById.has(id)) {
        bestRating = rating;
        bestId = id;
      }
    });
    const motmCard = bestId ? cardsById.get(bestId) : undefined;
    const clampedRating = Number(Math.min(10, Math.max(6.8, bestRating)).toFixed(1));

    const record: MatchRecord = {
      id: `match-${Date.now()}`,
      playedAt: Date.now(),
      homeSquadId: hSq.id,
      awaySquadId: aSq.id,
      homeSquadName: hSq.name,
      awaySquadName: aSq.name,
      homeFormation: hSq.formation,
      awayFormation: aSq.formation,
      homeScore: finalHomeScore,
      awayScore: finalAwayScore,
      motmCardId: motmCard?.id,
      motmName: motmCard?.name,
      motmRating: motmCard ? clampedRating : undefined,
      homeStats: finalHomeStats,
      awayStats: finalAwayStats,
      events: finalEvents,
    };
    onMatchFinished(record);
    setPhase('FINISHED');
  };

  const runLiveMatch = (hSq: Squad, aSq: Squad) => {
    resetLiveState(hSq, aSq);
    stadiumAudio.playWhistle(false);
    setPhase('PLAYING');
  };

  const runInstantMatch = (hSq: Squad, aSq: Squad) => {
    resetLiveState(hSq, aSq);

    let hScore = 0;
    let aScore = 0;
    let hPoss = 0;
    const hStats: TeamMatchStats = { ...EMPTY_STATS };
    const aStats: TeamMatchStats = { ...EMPTY_STATS };
    const allEvents: MatchEvent[] = [
      {
        id: 'ev-kickoff',
        minute: 1,
        side: 'neutral',
        type: 'kickoff',
        text: t(
          `انطلاق صافرة البداية بين ${hSq.name} و${aSq.name}!`,
          `Kick-off between ${hSq.name} and ${aSq.name}!`
        ),
      },
    ];

    const ratings: Record<string, number> = {};
    [...hSq.starters, ...aSq.starters].forEach((id) => {
      if (id) ratings[id] = 6.5;
    });

    for (let m = 1; m <= 90; m++) {
      if (m === 46) {
        allEvents.unshift({
          id: 'ev-ht',
          minute: 45,
          side: 'neutral',
          type: 'halftime',
          text: t(
            'نهاية الشوط الأول — استراحة قصيرة قبل انطلاقة الشوط الثاني.',
            'Half-time — brief break before the second half kicks off.'
          ),
        });
      }
      const tick = simulateMatchMinute(m, hSq, aSq, cardsById, 0, 0, lang);
      hScore += tick.homeScoreDelta;
      aScore += tick.awayScoreDelta;
      hPoss += tick.homePossessionTick;

      hStats.shots += tick.homeStatsDelta.shots ?? 0;
      hStats.shotsOnTarget += tick.homeStatsDelta.shotsOnTarget ?? 0;
      hStats.xg = Number((hStats.xg + (tick.homeStatsDelta.xg ?? 0)).toFixed(2));
      hStats.passes += tick.homeStatsDelta.passes ?? 0;
      hStats.tackles += tick.homeStatsDelta.tackles ?? 0;
      hStats.corners += tick.homeStatsDelta.corners ?? 0;
      hStats.yellowCards += tick.homeStatsDelta.yellowCards ?? 0;

      aStats.shots += tick.awayStatsDelta.shots ?? 0;
      aStats.shotsOnTarget += tick.awayStatsDelta.shotsOnTarget ?? 0;
      aStats.xg = Number((aStats.xg + (tick.awayStatsDelta.xg ?? 0)).toFixed(2));
      aStats.passes += tick.awayStatsDelta.passes ?? 0;
      aStats.tackles += tick.awayStatsDelta.tackles ?? 0;
      aStats.corners += tick.awayStatsDelta.corners ?? 0;
      aStats.yellowCards += tick.awayStatsDelta.yellowCards ?? 0;

      Object.entries(tick.playerRatingsDelta).forEach(([pid, delta]) => {
        ratings[pid] = (ratings[pid] ?? 6.5) + delta;
      });
      tick.events.forEach((ev) => allEvents.unshift(ev));
    }

    hStats.possession = Math.round((hPoss / 90) * 100);
    aStats.possession = 100 - hStats.possession;

    allEvents.unshift({
      id: 'ev-ft',
      minute: 90,
      side: 'neutral',
      type: 'fulltime',
      text: t(
        `صافرة النهاية! النتيجة النهائية: ${hSq.name} ${hScore} - ${aScore} ${aSq.name}.`,
        `Full Time! Final score: ${hSq.name} ${hScore} - ${aScore} ${aSq.name}.`
      ),
    });

    playerRatingsRef.current = ratings;
    setMinute(90);
    setHomeScore(hScore);
    setAwayScore(aScore);
    setHomeStats(hStats);
    setAwayStats(aStats);
    setEvents(allEvents);
    finalizeMatch(hScore, aScore, hStats, aStats, allEvents, hSq, aSq);
  };

  const startLiveMatch = () => {
    if (!homeSquad || !awaySquad || homeSquad.id === awaySquad.id) return;
    runLiveMatch(homeSquad, awaySquad);
  };

  const simulateInstantMatch = () => {
    if (!homeSquad || !awaySquad || homeSquad.id === awaySquad.id) return;
    runInstantMatch(homeSquad, awaySquad);
  };

  // Sync incoming pre-selected squads and optionally trigger live / instant simulation
  useEffect(() => {
    if (selectableSquads.length === 0) return;

    const targetHome =
      (initialHomeSquadId && selectableSquads.find((s) => s.id === initialHomeSquadId)) ||
      selectableSquads[0];
    const targetAway =
      (initialAwaySquadId &&
        initialAwaySquadId !== targetHome?.id &&
        selectableSquads.find((s) => s.id === initialAwaySquadId)) ||
      selectableSquads.find((s) => s.id !== targetHome?.id) ||
      targetHome;

    if (!targetHome || !targetAway) return;

    setHomeSquadId(targetHome.id);
    setAwaySquadId(targetAway.id);

    if (
      initialSimActionKey !== undefined &&
      triggeredActionKeyRef.current !== initialSimActionKey
    ) {
      triggeredActionKeyRef.current = initialSimActionKey;
      const hFilled = targetHome.starters.filter(Boolean).length;
      const aFilled = targetAway.starters.filter(Boolean).length;
      const ready = targetHome.id !== targetAway.id && hFilled >= 5 && aFilled >= 5;

      if (ready && initialSimAction === 'live') {
        runLiveMatch(targetHome, targetAway);
      } else if (ready && initialSimAction === 'instant') {
        runInstantMatch(targetHome, targetAway);
      } else {
        setPhase('SETUP');
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialHomeSquadId, initialAwaySquadId, initialSimAction, initialSimActionKey]);

  const liveSimRef = useRef({
    activeHome,
    activeAway,
    homeSubBoost,
    awaySubBoost,
    homeScore,
    awayScore,
    homeStats,
    awayStats,
    events,
    cardsById,
    lang,
    t,
  });
  liveSimRef.current = {
    activeHome,
    activeAway,
    homeSubBoost,
    awaySubBoost,
    homeScore,
    awayScore,
    homeStats,
    awayStats,
    events,
    cardsById,
    lang,
    t,
  };

  useEffect(() => {
    if (!goalBanner) return;
    const clearTimer = window.setTimeout(() => setGoalBanner(null), 2200);
    return () => window.clearTimeout(clearTimer);
  }, [goalBanner]);

  // Real-time tick loop during PLAYING (uses setTimeout so no setState/parent updates occur inside a state updater)
  useEffect(() => {
    if (phase !== 'PLAYING' || minute >= 90) return;
    if (!liveSimRef.current.activeHome || !liveSimRef.current.activeAway) return;

    const intervalMs = speed === 1 ? 550 : speed === 2 ? 280 : 120;
    const timer = window.setTimeout(() => {
      const snap = liveSimRef.current;
      if (!snap.activeHome || !snap.activeAway) return;

      const nextMin = minute + 1;
      if (nextMin > 90) return;

      const tick = simulateMatchMinute(
        nextMin,
        snap.activeHome,
        snap.activeAway,
        snap.cardsById,
        snap.homeSubBoost,
        snap.awaySubBoost,
        snap.lang
      );

      homePossTicksRef.current += tick.homePossessionTick;
      const possHome = Math.round((homePossTicksRef.current / nextMin) * 100);

      setBallPos({ x: tick.ballX, y: tick.ballY });
      setActiveSide(tick.activeSide);

      Object.entries(tick.playerRatingsDelta).forEach(([pid, delta]) => {
        playerRatingsRef.current[pid] = (playerRatingsRef.current[pid] ?? 6.5) + delta;
      });

      let latestHomeScore = snap.homeScore;
      let latestAwayScore = snap.awayScore;
      if (tick.homeScoreDelta > 0) {
        latestHomeScore += tick.homeScoreDelta;
        setHomeScore(latestHomeScore);
        stadiumAudio.playGoalChime();
        setGoalBanner(snap.t(`هدف لـ ${snap.activeHome.name}!`, `GOAL for ${snap.activeHome.name}!`));
      } else if (tick.awayScoreDelta > 0) {
        latestAwayScore += tick.awayScoreDelta;
        setAwayScore(latestAwayScore);
        stadiumAudio.playGoalChime();
        setGoalBanner(snap.t(`هدف لـ ${snap.activeAway.name}!`, `GOAL for ${snap.activeAway.name}!`));
      } else if (tick.events.some((e) => e.type === 'save')) {
        stadiumAudio.playSaveTick();
      }

      const nextHomeStats: TeamMatchStats = {
        possession: possHome,
        shots: snap.homeStats.shots + (tick.homeStatsDelta.shots ?? 0),
        shotsOnTarget: snap.homeStats.shotsOnTarget + (tick.homeStatsDelta.shotsOnTarget ?? 0),
        xg: Number((snap.homeStats.xg + (tick.homeStatsDelta.xg ?? 0)).toFixed(2)),
        passes: snap.homeStats.passes + (tick.homeStatsDelta.passes ?? 0),
        tackles: snap.homeStats.tackles + (tick.homeStatsDelta.tackles ?? 0),
        corners: snap.homeStats.corners + (tick.homeStatsDelta.corners ?? 0),
        yellowCards: snap.homeStats.yellowCards + (tick.homeStatsDelta.yellowCards ?? 0),
        redCards: snap.homeStats.redCards,
      };
      const nextAwayStats: TeamMatchStats = {
        possession: 100 - possHome,
        shots: snap.awayStats.shots + (tick.awayStatsDelta.shots ?? 0),
        shotsOnTarget: snap.awayStats.shotsOnTarget + (tick.awayStatsDelta.shotsOnTarget ?? 0),
        xg: Number((snap.awayStats.xg + (tick.awayStatsDelta.xg ?? 0)).toFixed(2)),
        passes: snap.awayStats.passes + (tick.awayStatsDelta.passes ?? 0),
        tackles: snap.awayStats.tackles + (tick.awayStatsDelta.tackles ?? 0),
        corners: snap.awayStats.corners + (tick.awayStatsDelta.corners ?? 0),
        yellowCards: snap.awayStats.yellowCards + (tick.awayStatsDelta.yellowCards ?? 0),
        redCards: snap.awayStats.redCards,
      };

      setHomeStats(nextHomeStats);
      setAwayStats(nextAwayStats);

      const newEvents: MatchEvent[] = [...tick.events];
      if (nextMin === 45) {
        stadiumAudio.playWhistle(false);
        newEvents.push({
          id: 'ev-ht',
          minute: 45,
          side: 'neutral',
          type: 'halftime',
          text: snap.t('صافرة نهاية الشوط الأول.', 'Half-time whistle.'),
        });
      }
      if (nextMin === 90) {
        newEvents.push({
          id: 'ev-ft',
          minute: 90,
          side: 'neutral',
          type: 'fulltime',
          text: snap.t(
            `صافرة النهاية! ${snap.activeHome.name} ${latestHomeScore} - ${latestAwayScore} ${snap.activeAway.name}.`,
            `Full Time! ${snap.activeHome.name} ${latestHomeScore} - ${latestAwayScore} ${snap.activeAway.name}.`
          ),
        });
      }

      const updatedFeed = [...newEvents.reverse(), ...snap.events];
      if (newEvents.length > 0) {
        setEvents(updatedFeed);
      }

      setMinute(nextMin);

      if (nextMin >= 90) {
        finalizeMatch(
          latestHomeScore,
          latestAwayScore,
          nextHomeStats,
          nextAwayStats,
          updatedFeed,
          snap.activeHome,
          snap.activeAway
        );
      }
    }, intervalMs);

    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, minute, speed]);

  const handlePerformSubstitution = (starterIdx: number) => {
    if (selectedBenchIdx === null || !activeHome || !activeAway) return;
    const isHome = subSide === 'home';
    const targetSq = isHome ? activeHome : activeAway;
    const subId = targetSq.bench[selectedBenchIdx];
    const outId = targetSq.starters[starterIdx];
    if (!subId) return;

    const nextStarters = [...targetSq.starters];
    const nextBench = [...targetSq.bench];
    nextStarters[starterIdx] = subId;
    nextBench[selectedBenchIdx] = null;

    const updatedSq: Squad = { ...targetSq, starters: nextStarters, bench: nextBench };
    if (isHome) {
      setLiveHomeSquad(updatedSq);
      setHomeSubBoost((b) => Math.min(6, b + 2.2));
    } else {
      setLiveAwaySquad(updatedSq);
      setAwaySubBoost((b) => Math.min(6, b + 2.2));
    }

    const inName = cardsById.get(subId)?.name ?? t('البديل', 'the substitute');
    const outName = outId
      ? cardsById.get(outId)?.name ?? t('اللاعب', 'the player')
      : t('اللاعب', 'the player');
    playerRatingsRef.current[subId] = 6.7;

    setEvents((prev) => [
      {
        id: `ev-sub-${Date.now()}`,
        minute: Math.max(1, minute),
        side: subSide,
        type: 'substitution',
        text: t(
          `تبديل تكتيكي لـ ${targetSq.name}: دخول ${inName} بدلاً من ${outName}.`,
          `Tactical sub for ${targetSq.name}: ${inName} comes on for ${outName}.`
        ),
        primaryPlayerId: subId,
      },
      ...prev,
    ]);
    setSelectedBenchIdx(null);
  };

  const finishRemainingImmediately = () => {
    if (!activeHome || !activeAway) return;
    let hScore = homeScore;
    let aScore = awayScore;
    let hPossTicks = homePossTicksRef.current;
    const hStats = { ...homeStats };
    const aStats = { ...awayStats };
    const accEvents = [...events];

    for (let m = minute + 1; m <= 90; m++) {
      const tick = simulateMatchMinute(
        m,
        activeHome,
        activeAway,
        cardsById,
        homeSubBoost,
        awaySubBoost,
        lang
      );
      hScore += tick.homeScoreDelta;
      aScore += tick.awayScoreDelta;
      hPossTicks += tick.homePossessionTick;
      hStats.shots += tick.homeStatsDelta.shots ?? 0;
      hStats.shotsOnTarget += tick.homeStatsDelta.shotsOnTarget ?? 0;
      hStats.xg = Number((hStats.xg + (tick.homeStatsDelta.xg ?? 0)).toFixed(2));
      hStats.passes += tick.homeStatsDelta.passes ?? 0;
      hStats.tackles += tick.homeStatsDelta.tackles ?? 0;
      hStats.corners += tick.homeStatsDelta.corners ?? 0;
      hStats.yellowCards += tick.homeStatsDelta.yellowCards ?? 0;

      aStats.shots += tick.awayStatsDelta.shots ?? 0;
      aStats.shotsOnTarget += tick.awayStatsDelta.shotsOnTarget ?? 0;
      aStats.xg = Number((aStats.xg + (tick.awayStatsDelta.xg ?? 0)).toFixed(2));
      aStats.passes += tick.awayStatsDelta.passes ?? 0;
      aStats.tackles += tick.awayStatsDelta.tackles ?? 0;
      aStats.corners += tick.awayStatsDelta.corners ?? 0;
      aStats.yellowCards += tick.awayStatsDelta.yellowCards ?? 0;

      Object.entries(tick.playerRatingsDelta).forEach(([pid, delta]) => {
        playerRatingsRef.current[pid] = (playerRatingsRef.current[pid] ?? 6.5) + delta;
      });
      tick.events.forEach((ev) => accEvents.unshift(ev));
      if (m === 45 && !accEvents.some((e) => e.id === 'ev-ht')) {
        accEvents.unshift({
          id: 'ev-ht',
          minute: 45,
          side: 'neutral',
          type: 'halftime',
          text: t('صافرة نهاية الشوط الأول.', 'Half-time whistle.'),
        });
      }
    }

    hStats.possession = Math.round((hPossTicks / 90) * 100);
    aStats.possession = 100 - hStats.possession;

    accEvents.unshift({
      id: 'ev-ft',
      minute: 90,
      side: 'neutral',
      type: 'fulltime',
      text: t(
        `صافرة النهاية! ${activeHome.name} ${hScore} - ${aScore} ${activeAway.name}.`,
        `Full Time! ${activeHome.name} ${hScore} - ${aScore} ${activeAway.name}.`
      ),
    });

    setMinute(90);
    setHomeScore(hScore);
    setAwayScore(aScore);
    setHomeStats(hStats);
    setAwayStats(aStats);
    setEvents(accEvents);
    finalizeMatch(hScore, aScore, hStats, aStats, accEvents, activeHome, activeAway);
  };

  // --- SETUP SCREEN ---
  if (phase === 'SETUP') {
    const canSimulate =
      homeSquad &&
      awaySquad &&
      homeSquad.id !== awaySquad.id &&
      homeMetrics &&
      awayMetrics &&
      homeMetrics.filledCount >= 5 &&
      awayMetrics.filledCount >= 5;

    const handleSelectHomeSquad = (nextId: string) => {
      const prevHomeId = homeSquad?.id ?? homeSquadId;
      setHomeSquadId(nextId);
      if (nextId === awaySquadId && selectableSquads.length >= 2) {
        const fallback =
          selectableSquads.find((s) => s.id === prevHomeId && s.id !== nextId) ??
          selectableSquads.find((s) => s.id !== nextId);
        if (fallback) setAwaySquadId(fallback.id);
      }
    };

    const handleSelectAwaySquad = (nextId: string) => {
      const prevAwayId = awaySquad?.id ?? awaySquadId;
      setAwaySquadId(nextId);
      if (nextId === homeSquadId && selectableSquads.length >= 2) {
        const fallback =
          selectableSquads.find((s) => s.id === prevAwayId && s.id !== nextId) ??
          selectableSquads.find((s) => s.id !== nextId);
        if (fallback) setHomeSquadId(fallback.id);
      }
    };

    const handleSwapSides = () => {
      if (!homeSquad || !awaySquad) return;
      setHomeSquadId(awaySquad.id);
      setAwaySquadId(homeSquad.id);
    };

    const sharedFormation: FormationId | '' =
      homeSquad && awaySquad && homeSquad.formation === awaySquad.formation
        ? homeSquad.formation
        : '';

    const handleUnifiedFormationChange = (nextFormation: FormationId) => {
      const now = Date.now();
      if (homeSquad) {
        handleSquadSetupEdit({
          ...homeSquad,
          formation: nextFormation,
          updatedAt: now,
        });
      }
      if (awaySquad && awaySquad.id !== homeSquad?.id) {
        handleSquadSetupEdit({
          ...awaySquad,
          formation: nextFormation,
          updatedAt: now,
        });
      }
    };

    return (
      <div className="space-y-6">
        <div className="bg-[#131B24] border border-white/10 rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-display font-bold text-white">
              {t('محاكاة المباريات بين التشكيلات', 'Squad Match Simulator')}
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              {t(
                'اختر تشكيلتين من التشكيلات المحفوظة أو المختارة وقارن بين خطوطهما، ثم ابدأ المباراة المباشرة أو احصل على النتيجة الفورية.',
                'Pick two squads, compare their lines and tactics, then launch a live match or instant simulation.'
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            {homeSquad && awaySquad && (
              <div className="flex items-center gap-2">
                <label
                  htmlFor="shared-match-formation"
                  className="text-xs text-slate-400 whitespace-nowrap"
                >
                  {t('تشكيلة واحدة للفريقين:', 'Formation (Both):')}
                </label>
                <select
                  id="shared-match-formation"
                  value={sharedFormation}
                  onChange={(e) => {
                    const nextForm = e.target.value as FormationId | '';
                    if (nextForm) {
                      handleUnifiedFormationChange(nextForm);
                    }
                  }}
                  className="px-3 py-1.5 text-xs font-semibold bg-[#0B1117] border border-white/10 rounded-xl text-white focus:outline-none focus:border-emerald-500"
                >
                  {sharedFormation === '' && (
                    <option value="">
                      {t(
                        `مختلفة (${homeSquad.formation} / ${awaySquad.formation})`,
                        `Mixed (${homeSquad.formation} / ${awaySquad.formation})`
                      )}
                    </option>
                  )}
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
              </div>
            )}

            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-400">{t('سرعة المحاكاة:', 'Sim Speed:')}</span>
              <div className="flex items-center gap-1 p-1 bg-[#0B1117] rounded-xl">
                {([1, 2, 4] as SimSpeed[]).map((sp) => (
                  <button
                    key={sp}
                    type="button"
                    onClick={() => setSpeed(sp)}
                    className={`px-3 py-1.5 text-xs font-mono font-bold rounded-lg transition-colors ${
                      speed === sp
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {sp}x
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Two-Squad Selector Cards */}
        <div className="grid grid-cols-1 lg:grid-cols-11 gap-5 items-stretch">
          {/* Home Team */}
          <div className="lg:col-span-5 bg-[#131B24] border border-white/10 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-emerald-400">
                {t('الفريق المضيف', 'Home Team')}
              </span>
              <span className="text-xs text-slate-400 tabular-nums">
                {homeMetrics?.filledCount ?? 0}/11 {t('لاعب', 'Players')}
              </span>
            </div>

            <select
              value={homeSquad?.id ?? ''}
              onChange={(e) => handleSelectHomeSquad(e.target.value)}
              className="w-full px-3.5 py-2.5 text-base font-display font-bold bg-[#0B1117] border border-white/10 rounded-xl text-white focus:outline-none focus:border-emerald-500"
            >
              {overrideIds.size > 0 ? (
                <>
                  <optgroup
                    label={
                      selectableSquads.some((s) => s.id.startsWith('secret-box-'))
                        ? t('فريقا الصندوق السري (مستقلان)', 'Secret Box Teams (Independent)')
                        : t('فريقا اللاعب الخفي (مستقلان)', 'Hidden Draft Teams (Independent)')
                    }
                  >
                    {selectableSquads
                      .filter((sq) => overrideIds.has(sq.id))
                      .map((sq) => (
                        <option key={sq.id} value={sq.id}>
                          {`${
                            sq.id.startsWith('secret-box-')
                              ? t('[الصندوق السري]', '[Secret Box]')
                              : t('[اللاعب الخفي]', '[Hidden Draft]')
                          } ${sq.name} (${sq.formation})`}
                        </option>
                      ))}
                  </optgroup>
                  <optgroup label={t('تشكيلات صانع التشكيلات', 'Squad Builder Squads')}>
                    {selectableSquads
                      .filter((sq) => !overrideIds.has(sq.id))
                      .map((sq) => (
                        <option key={sq.id} value={sq.id}>
                          {`${sq.name} (${sq.formation})`}
                        </option>
                      ))}
                  </optgroup>
                </>
              ) : (
                selectableSquads.map((sq) => (
                  <option key={sq.id} value={sq.id}>
                    {`${sq.name} (${sq.formation})`}
                  </option>
                ))
              )}
            </select>

            {homeSquad && homeMetrics && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      {t('اسم الفريق', 'Team Name')}
                    </label>
                    <input
                      type="text"
                      value={homeSquad.name}
                      onChange={(e) =>
                        handleSquadSetupEdit({
                          ...homeSquad,
                          name: e.target.value,
                          updatedAt: Date.now(),
                        })
                      }
                      className="w-full px-3 py-2 text-xs font-semibold bg-[#0B1117] border border-white/10 rounded-xl text-white focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      {t('التشكيلة (الخطة)', 'Formation')}
                    </label>
                    <select
                      value={homeSquad.formation}
                      onChange={(e) =>
                        handleSquadSetupEdit({
                          ...homeSquad,
                          formation: e.target.value as FormationId,
                          updatedAt: Date.now(),
                        })
                      }
                      className="w-full px-2.5 py-2 text-xs font-semibold bg-[#0B1117] border border-white/10 rounded-xl text-white focus:outline-none focus:border-emerald-500"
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
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      {t('الأسلوب التكتيكي', 'Tactical Style')}
                    </label>
                    <select
                      value={homeSquad.tacticalStyle}
                      onChange={(e) =>
                        handleSquadSetupEdit({
                          ...homeSquad,
                          tacticalStyle: e.target.value as TacticalStyle,
                          updatedAt: Date.now(),
                        })
                      }
                      className="w-full px-2.5 py-2 text-xs font-semibold bg-[#0B1117] border border-white/10 rounded-xl text-white focus:outline-none focus:border-emerald-500"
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

                <div className="text-xs text-slate-400 flex items-center gap-2">
                  <span>
                    {isAr
                      ? getFormationDef(homeSquad.formation).nameAr
                      : FORMATION_EN[homeSquad.formation].nameEn}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {isAr
                      ? TACTICAL_STYLE_INFO[homeSquad.tacticalStyle].labelAr
                      : TACTICAL_STYLE_EN[homeSquad.tacticalStyle].labelEn}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{t(`التناغم ${homeMetrics.chemistry}%`, `Chem ${homeMetrics.chemistry}%`)}</span>
                </div>

                <div className="grid grid-cols-4 gap-2 text-center">
                  <div className="bg-[#0B1117] rounded-xl py-2.5">
                    <div className="text-[10px] text-slate-400">OVR</div>
                    <div className="text-xl font-mono font-bold tabular-nums text-amber-300">
                      {homeMetrics.ovr}
                    </div>
                  </div>
                  <div className="bg-[#0B1117] rounded-xl py-2.5">
                    <div className="text-[10px] text-slate-400">{t('هجوم', 'ATT')}</div>
                    <div className="text-lg font-mono font-bold tabular-nums text-white">
                      {homeMetrics.att}
                    </div>
                  </div>
                  <div className="bg-[#0B1117] rounded-xl py-2.5">
                    <div className="text-[10px] text-slate-400">{t('وسط', 'MID')}</div>
                    <div className="text-lg font-mono font-bold tabular-nums text-white">
                      {homeMetrics.mid}
                    </div>
                  </div>
                  <div className="bg-[#0B1117] rounded-xl py-2.5">
                    <div className="text-[10px] text-slate-400">{t('دفاع', 'DEF')}</div>
                    <div className="text-lg font-mono font-bold tabular-nums text-white">
                      {homeMetrics.def}
                    </div>
                  </div>
                </div>

                {/* Top 4 Star Cards Preview */}
                <div className="pt-2">
                  <div className="text-xs text-slate-400 mb-2">
                    {t('أبرز نجوم التشكيلة', 'Top Star Players')}
                  </div>
                  <div className="flex items-center gap-2.5 overflow-x-auto pb-1">
                    {homeSquad.starters
                      .map((id) => (id ? cardsById.get(id) : undefined))
                      .filter((c): c is PlayerCard => Boolean(c))
                      .sort((a, b) => b.ovr - a.ovr)
                      .slice(0, 4)
                      .map((card) => (
                        <FifaCardView key={card.id} card={card} size="xs" />
                      ))}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Center VS Column */}
          <div className="lg:col-span-1 flex flex-col items-center justify-center gap-2 py-2">
            <div className="w-14 h-14 rounded-2xl bg-[#131B24] border border-white/10 flex items-center justify-center font-display font-extrabold text-xl text-amber-300">
              VS
            </div>
            {selectableSquads.length >= 2 && (
              <button
                type="button"
                onClick={handleSwapSides}
                title={t('تبديل المضيف والضيف', 'Swap Home & Away')}
                aria-label={t('تبديل المضيف والضيف', 'Swap Home & Away')}
                className="flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold bg-[#131B24] hover:bg-white/10 border border-white/10 rounded-xl text-slate-300 hover:text-white transition-colors cursor-pointer"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
                <span className="lg:hidden">{t('تبديل الفريقين', 'Swap Teams')}</span>
              </button>
            )}
          </div>

          {/* Away Team */}
          <div className="lg:col-span-5 bg-[#131B24] border border-white/10 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-sky-400">
                {t('الفريق الضيف', 'Away Team')}
              </span>
              <span className="text-xs text-slate-400 tabular-nums">
                {awayMetrics?.filledCount ?? 0}/11 {t('لاعب', 'Players')}
              </span>
            </div>

            <select
              value={awaySquad?.id ?? ''}
              onChange={(e) => handleSelectAwaySquad(e.target.value)}
              className="w-full px-3.5 py-2.5 text-base font-display font-bold bg-[#0B1117] border border-white/10 rounded-xl text-white focus:outline-none focus:border-sky-500"
            >
              {overrideIds.size > 0 ? (
                <>
                  <optgroup
                    label={
                      selectableSquads.some((s) => s.id.startsWith('secret-box-'))
                        ? t('فريقا الصندوق السري (مستقلان)', 'Secret Box Teams (Independent)')
                        : t('فريقا اللاعب الخفي (مستقلان)', 'Hidden Draft Teams (Independent)')
                    }
                  >
                    {selectableSquads
                      .filter((sq) => overrideIds.has(sq.id))
                      .map((sq) => (
                        <option key={sq.id} value={sq.id}>
                          {`${
                            sq.id.startsWith('secret-box-')
                              ? t('[الصندوق السري]', '[Secret Box]')
                              : t('[اللاعب الخفي]', '[Hidden Draft]')
                          } ${sq.name} (${sq.formation})`}
                        </option>
                      ))}
                  </optgroup>
                  <optgroup label={t('تشكيلات صانع التشكيلات', 'Squad Builder Squads')}>
                    {selectableSquads
                      .filter((sq) => !overrideIds.has(sq.id))
                      .map((sq) => (
                        <option key={sq.id} value={sq.id}>
                          {`${sq.name} (${sq.formation})`}
                        </option>
                      ))}
                  </optgroup>
                </>
              ) : (
                selectableSquads.map((sq) => (
                  <option key={sq.id} value={sq.id}>
                    {`${sq.name} (${sq.formation})`}
                  </option>
                ))
              )}
            </select>

            {awaySquad && awayMetrics && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      {t('اسم الفريق', 'Team Name')}
                    </label>
                    <input
                      type="text"
                      value={awaySquad.name}
                      onChange={(e) =>
                        handleSquadSetupEdit({
                          ...awaySquad,
                          name: e.target.value,
                          updatedAt: Date.now(),
                        })
                      }
                      className="w-full px-3 py-2 text-xs font-semibold bg-[#0B1117] border border-white/10 rounded-xl text-white focus:outline-none focus:border-sky-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      {t('التشكيلة (الخطة)', 'Formation')}
                    </label>
                    <select
                      value={awaySquad.formation}
                      onChange={(e) =>
                        handleSquadSetupEdit({
                          ...awaySquad,
                          formation: e.target.value as FormationId,
                          updatedAt: Date.now(),
                        })
                      }
                      className="w-full px-2.5 py-2 text-xs font-semibold bg-[#0B1117] border border-white/10 rounded-xl text-white focus:outline-none focus:border-sky-500"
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
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      {t('الأسلوب التكتيكي', 'Tactical Style')}
                    </label>
                    <select
                      value={awaySquad.tacticalStyle}
                      onChange={(e) =>
                        handleSquadSetupEdit({
                          ...awaySquad,
                          tacticalStyle: e.target.value as TacticalStyle,
                          updatedAt: Date.now(),
                        })
                      }
                      className="w-full px-2.5 py-2 text-xs font-semibold bg-[#0B1117] border border-white/10 rounded-xl text-white focus:outline-none focus:border-sky-500"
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

                <div className="text-xs text-slate-400 flex items-center gap-2">
                  <span>
                    {isAr
                      ? getFormationDef(awaySquad.formation).nameAr
                      : FORMATION_EN[awaySquad.formation].nameEn}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {isAr
                      ? TACTICAL_STYLE_INFO[awaySquad.tacticalStyle].labelAr
                      : TACTICAL_STYLE_EN[awaySquad.tacticalStyle].labelEn}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{t(`التناغم ${awayMetrics.chemistry}%`, `Chem ${awayMetrics.chemistry}%`)}</span>
                </div>

                <div className="grid grid-cols-4 gap-2 text-center">
                  <div className="bg-[#0B1117] rounded-xl py-2.5">
                    <div className="text-[10px] text-slate-400">OVR</div>
                    <div className="text-xl font-mono font-bold tabular-nums text-amber-300">
                      {awayMetrics.ovr}
                    </div>
                  </div>
                  <div className="bg-[#0B1117] rounded-xl py-2.5">
                    <div className="text-[10px] text-slate-400">{t('هجوم', 'ATT')}</div>
                    <div className="text-lg font-mono font-bold tabular-nums text-white">
                      {awayMetrics.att}
                    </div>
                  </div>
                  <div className="bg-[#0B1117] rounded-xl py-2.5">
                    <div className="text-[10px] text-slate-400">{t('وسط', 'MID')}</div>
                    <div className="text-lg font-mono font-bold tabular-nums text-white">
                      {awayMetrics.mid}
                    </div>
                  </div>
                  <div className="bg-[#0B1117] rounded-xl py-2.5">
                    <div className="text-[10px] text-slate-400">{t('دفاع', 'DEF')}</div>
                    <div className="text-lg font-mono font-bold tabular-nums text-white">
                      {awayMetrics.def}
                    </div>
                  </div>
                </div>

                <div className="pt-2">
                  <div className="text-xs text-slate-400 mb-2">
                    {t('أبرز نجوم التشكيلة', 'Top Star Players')}
                  </div>
                  <div className="flex items-center gap-2.5 overflow-x-auto pb-1">
                    {awaySquad.starters
                      .map((id) => (id ? cardsById.get(id) : undefined))
                      .filter((c): c is PlayerCard => Boolean(c))
                      .sort((a, b) => b.ovr - a.ovr)
                      .slice(0, 4)
                      .map((card) => (
                        <FifaCardView key={card.id} card={card} size="xs" />
                      ))}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Validation Warning & Kickoff CTAs */}
        {!canSimulate ? (
          <div className="flex flex-wrap items-center justify-between gap-4 bg-amber-500/10 border border-amber-500/30 rounded-2xl p-4">
            <div className="flex items-center gap-3 text-amber-200 text-sm">
              <ShieldAlert className="w-5 h-5 shrink-0" />
              <span>
                {t(
                  'يجب أن تحتوي كل تشكيلة مختارة على 5 لاعبين على الأقل لبدء المحاكاة.',
                  'Each selected squad must have at least 5 players to start a simulation.'
                )}
              </span>
            </div>
            <button
              type="button"
              onClick={onGoToSquads}
              className="px-4 py-2 text-xs font-semibold bg-amber-500 text-slate-950 rounded-xl hover:bg-amber-400 transition-colors whitespace-nowrap"
            >
              {t('تعديل التشكيلات الآن', 'Edit Squads Now')}
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-center gap-4 pt-2">
            <button
              type="button"
              onClick={startLiveMatch}
              className="flex items-center gap-2.5 px-8 py-3.5 text-base font-display font-bold bg-emerald-600 hover:bg-emerald-500 text-white rounded-2xl transition-colors whitespace-nowrap"
            >
              <Play className="w-5 h-5 fill-current" />
              <span>{t('ابدأ المحاكاة المباشرة', 'Start Live Match')}</span>
            </button>
            <button
              type="button"
              onClick={simulateInstantMatch}
              className="flex items-center gap-2 px-6 py-3.5 text-sm font-semibold bg-[#131B24] hover:bg-[#1B2633] border border-white/15 text-slate-200 rounded-2xl transition-colors whitespace-nowrap"
            >
              <FastForward className="w-4 h-4" />
              <span>{t('محاكاة فورية للنتيجة', 'Instant Match Result')}</span>
            </button>
          </div>
        )}
      </div>
    );
  }

  // --- LIVE / FINISHED MATCH VIEW ---
  const motmInfo = (() => {
    if (phase !== 'FINISHED') return null;
    let bestId: string | undefined;
    let bestRating = 0;
    Object.entries(playerRatingsRef.current).forEach(([id, rating]) => {
      if (rating > bestRating && cardsById.has(id)) {
        bestRating = rating;
        bestId = id;
      }
    });
    const card = bestId ? cardsById.get(bestId) : undefined;
    if (!card) return null;
    return {
      card,
      rating: Number(Math.min(10, Math.max(6.8, bestRating)).toFixed(1)),
    };
  })();

  const homeFormation = activeHome ? getFormationDef(activeHome.formation) : null;
  const awayFormation = activeAway ? getFormationDef(activeAway.formation) : null;

  const statRows: { label: string; homeVal: string | number; awayVal: string | number; hPct: number }[] = [
    {
      label: t('الاستحواذ', 'Possession'),
      homeVal: `${homeStats.possession}%`,
      awayVal: `${awayStats.possession}%`,
      hPct: homeStats.possession,
    },
    {
      label: t('التسديدات', 'Shots'),
      homeVal: homeStats.shots,
      awayVal: awayStats.shots,
      hPct:
        homeStats.shots + awayStats.shots === 0
          ? 50
          : (homeStats.shots / (homeStats.shots + awayStats.shots)) * 100,
    },
    {
      label: t('على المرمى', 'On Target'),
      homeVal: homeStats.shotsOnTarget,
      awayVal: awayStats.shotsOnTarget,
      hPct:
        homeStats.shotsOnTarget + awayStats.shotsOnTarget === 0
          ? 50
          : (homeStats.shotsOnTarget / (homeStats.shotsOnTarget + awayStats.shotsOnTarget)) * 100,
    },
    {
      label: t('الأهداف المتوقعة (xG)', 'Expected Goals (xG)'),
      homeVal: homeStats.xg.toFixed(2),
      awayVal: awayStats.xg.toFixed(2),
      hPct:
        homeStats.xg + awayStats.xg === 0
          ? 50
          : (homeStats.xg / (homeStats.xg + awayStats.xg)) * 100,
    },
    {
      label: t('التمريرات', 'Passes'),
      homeVal: homeStats.passes,
      awayVal: awayStats.passes,
      hPct:
        homeStats.passes + awayStats.passes === 0
          ? 50
          : (homeStats.passes / (homeStats.passes + awayStats.passes)) * 100,
    },
    {
      label: t('الركنيات', 'Corners'),
      homeVal: homeStats.corners,
      awayVal: awayStats.corners,
      hPct:
        homeStats.corners + awayStats.corners === 0
          ? 50
          : (homeStats.corners / (homeStats.corners + awayStats.corners)) * 100,
    },
  ];

  return (
    <div className="space-y-5">
      {/* Broadcast Scoreboard HUD */}
      <div className="bg-[#131B24] border border-white/10 rounded-2xl p-5">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
          {/* Home Team */}
          <div className="md:col-span-4 flex items-center justify-between md:justify-end gap-3">
            <div className="text-start md:text-end">
              <div className="text-lg font-display font-bold text-white">
                {activeHome?.name}
              </div>
              <div className="text-xs text-slate-400 font-mono">
                {activeHome?.formation} · {t('مضيف', 'HOME')}
              </div>
            </div>
            <div className="w-3 h-10 rounded-full bg-emerald-500 shrink-0" />
          </div>

          {/* Center Score & Clock */}
          <div className="md:col-span-4 flex flex-col items-center justify-center">
            <div className="flex items-center gap-5 bg-[#0B1117] border border-white/10 rounded-2xl px-6 py-2.5">
              <span className="text-3xl sm:text-4xl font-mono font-bold tabular-nums text-white">
                {homeScore}
              </span>
              <div className="flex flex-col items-center">
                <span className="text-sm font-mono font-bold tabular-nums text-emerald-400">
                  {minute}&apos;
                </span>
                <span className="text-[10px] text-slate-400">
                  {phase === 'FINISHED'
                    ? t('نهاية المباراة', 'Full Time')
                    : minute <= 45
                    ? t('الشوط الأول', '1st Half')
                    : t('الشوط الثاني', '2nd Half')}
                </span>
              </div>
              <span className="text-3xl sm:text-4xl font-mono font-bold tabular-nums text-white">
                {awayScore}
              </span>
            </div>
          </div>

          {/* Away Team */}
          <div className="md:col-span-4 flex items-center justify-between md:justify-start gap-3">
            <div className="w-3 h-10 rounded-full bg-sky-500 shrink-0" />
            <div className="text-start">
              <div className="text-lg font-display font-bold text-white">
                {activeAway?.name}
              </div>
              <div className="text-xs text-slate-400 font-mono">
                {activeAway?.formation} · {t('ضيف', 'AWAY')}
              </div>
            </div>
          </div>
        </div>

        {/* Simulation Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 mt-4 pt-4 border-t border-white/10">
          <div className="flex flex-wrap items-center gap-2">
            {phase !== 'FINISHED' && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    setPhase((p) => (p === 'PLAYING' ? 'PAUSED' : 'PLAYING'))
                  }
                  className="flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl transition-colors whitespace-nowrap"
                >
                  {phase === 'PLAYING' ? (
                    <>
                      <Pause className="w-3.5 h-3.5" />
                      <span>{t('إيقاف مؤقت', 'Pause')}</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5" />
                      <span>{t('استئناف', 'Resume')}</span>
                    </>
                  )}
                </button>

                <div className="flex items-center gap-1 p-1 bg-[#0B1117] rounded-xl">
                  {([1, 2, 4] as SimSpeed[]).map((sp) => (
                    <button
                      key={sp}
                      type="button"
                      onClick={() => setSpeed(sp)}
                      className={`px-2.5 py-1 text-xs font-mono font-bold rounded-lg transition-colors ${
                        speed === sp
                          ? 'bg-white/15 text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {sp}x
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setPhase('PAUSED');
                    setShowSubPanel((s) => !s);
                  }}
                  className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 rounded-xl transition-colors whitespace-nowrap"
                >
                  <ArrowLeftRight className="w-3.5 h-3.5" />
                  <span>{t('إجراء تبديل', 'Make Sub')}</span>
                </button>

                <button
                  type="button"
                  onClick={finishRemainingImmediately}
                  className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white/5 hover:bg-white/10 text-slate-200 rounded-xl transition-colors whitespace-nowrap"
                >
                  <FastForward className="w-3.5 h-3.5" />
                  <span>{t('إنهاء فوري', 'Sim to End')}</span>
                </button>
              </>
            )}

            {phase === 'FINISHED' && (
              <>
                <button
                  type="button"
                  onClick={startLiveMatch}
                  className="flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl transition-colors whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{t('إعادة المباراة', 'Rematch')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPhase('SETUP')}
                  className="px-4 py-2 text-xs font-medium bg-white/10 hover:bg-white/15 text-white rounded-xl transition-colors whitespace-nowrap"
                >
                  {t('اختيار تشكيلات جديدة', 'Pick New Squads')}
                </button>
              </>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleMute}
              aria-label={
                muted ? t('تشغيل الصوت', 'Unmute audio') : t('كتم الصوت', 'Mute audio')
              }
              className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white transition-colors"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            {phase !== 'FINISHED' && (
              <button
                type="button"
                onClick={() => setPhase('SETUP')}
                className="px-3 py-2 text-xs font-medium text-slate-400 hover:text-white rounded-xl hover:bg-white/5 transition-colors whitespace-nowrap"
              >
                {t('إلغاء والعودة', 'Cancel & Back')}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Mid-Match Substitution Drawer */}
      {showSubPanel && phase !== 'FINISHED' && activeHome && activeAway && (
        <div className="bg-[#131B24] border border-amber-500/30 rounded-2xl p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setSubSide('home');
                  setSelectedBenchIdx(null);
                }}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg ${
                  subSide === 'home'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-[#0B1117] text-slate-300'
                }`}
              >
                {t(`دكة ${activeHome.name}`, `${activeHome.name} Bench`)}
              </button>
              <button
                type="button"
                onClick={() => {
                  setSubSide('away');
                  setSelectedBenchIdx(null);
                }}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg ${
                  subSide === 'away'
                    ? 'bg-sky-600 text-white'
                    : 'bg-[#0B1117] text-slate-300'
                }`}
              >
                {t(`دكة ${activeAway.name}`, `${activeAway.name} Bench`)}
              </button>
            </div>
            <span className="text-xs text-slate-400">
              {t(
                '1. اختر لاعباً بديلاً · 2. اختر اللاعب الأساسي المراد استبداله',
                '1. Pick a substitute · 2. Pick the starter to replace'
              )}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Bench */}
            <div>
              <div className="text-xs font-medium text-slate-400 mb-2">
                {t('البدلاء المتاحون', 'Available Substitutes')}
              </div>
              <div className="flex flex-wrap gap-2">
                {(subSide === 'home' ? activeHome : activeAway).bench.map((id, idx) => {
                  const card = id ? cardsById.get(id) : undefined;
                  if (!card) return null;
                  return (
                    <button
                      key={`${id}-${idx}`}
                      type="button"
                      onClick={() => setSelectedBenchIdx(idx)}
                      className={`px-3 py-2 text-xs rounded-xl border text-start transition-colors flex items-center gap-1.5 ${
                        selectedBenchIdx === idx
                          ? 'bg-amber-500/20 border-amber-400 text-white'
                          : 'bg-[#0B1117] border-white/10 text-slate-200 hover:border-white/25'
                      }`}
                    >
                      <span className="font-mono font-bold text-amber-300">
                        {card.ovr}
                      </span>
                      <span>{card.name}</span>
                      <span className="text-slate-400 font-mono">({card.position})</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Active Starters */}
            <div>
              <div className="text-xs font-medium text-slate-400 mb-2">
                {t('اختر الأساسي للخروج', 'Select Starter to Sub Off')}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(subSide === 'home' ? activeHome : activeAway).starters.map((id, idx) => {
                  const card = id ? cardsById.get(id) : undefined;
                  if (!card) return null;
                  return (
                    <button
                      key={`${id}-${idx}`}
                      type="button"
                      disabled={selectedBenchIdx === null}
                      onClick={() => handlePerformSubstitution(idx)}
                      className="px-2.5 py-1.5 text-xs rounded-lg bg-[#0B1117] border border-white/10 text-slate-200 hover:border-emerald-400 disabled:opacity-45 transition-colors"
                    >
                      {card.name} ({card.ovr})
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Main Match Content: Live 2D Pitch + Stats/Commentary */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left: Live 2D Pitch + MOTM Spotlight (7 cols) */}
        <div className="xl:col-span-7 space-y-5">
          {/* Horizontal Stadium Pitch */}
          <div
            dir="ltr"
            className="pitch-surface relative w-full aspect-[16/10] rounded-2xl overflow-hidden border border-white/15 bg-[#0C2B1E] select-none"
          >
            <img
              src={STADIUM_PITCH_IMAGE}
              alt={t('ملعب المباراة المباشر', 'Live match pitch')}
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover opacity-70 scale-105 pointer-events-none"
            />
            <div className="absolute inset-0 bg-[#071D14]/45 pointer-events-none" />

            {/* Goal Banner Overlay */}
            {goalBanner && (
              <div
                dir={dir}
                className="absolute inset-x-0 top-4 z-30 flex justify-center pointer-events-none"
              >
                <div className="px-6 py-2 rounded-xl bg-amber-400 text-slate-950 font-display font-extrabold text-lg shadow-xl">
                  {goalBanner}
                </div>
              </div>
            )}

            {/* Home Team 11 Markers (Attacking Left -> Right) */}
            {homeFormation &&
              activeHome &&
              homeFormation.slots.map((slot, idx) => {
                const cardId = activeHome.starters[idx];
                const card = cardId ? cardsById.get(cardId) : undefined;
                if (!card) return null;

                // Map vertical formation (y: 89 GK -> 15 ST) to horizontal left half (x: 8 -> 47)
                const baseX = ((100 - slot.y) / 100) * 46 + 4;
                const shiftX =
                  slot.role === 'GK' ? 0 : activeSide === 'home' ? 12 : -4;
                const px = Math.min(88, Math.max(6, baseX + shiftX));
                const py = slot.x;

                return (
                  <div
                    key={`h-${idx}`}
                    style={{
                      left: `${px}%`,
                      top: `${py}%`,
                      transform: 'translate(-50%, -50%)',
                    }}
                    className="absolute z-10 transition-transform duration-500 flex flex-col items-center"
                  >
                    <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-emerald-600 border-2 border-white flex items-center justify-center text-[10px] font-mono font-bold text-white shadow">
                      {card.ovr}
                    </div>
                    <span className="mt-0.5 px-1 rounded bg-black/75 text-[9px] text-white whitespace-nowrap max-w-[64px] truncate">
                      {card.name.split(' ')[0]}
                    </span>
                  </div>
                );
              })}

            {/* Away Team 11 Markers (Attacking Right -> Left) */}
            {awayFormation &&
              activeAway &&
              awayFormation.slots.map((slot, idx) => {
                const cardId = activeAway.starters[idx];
                const card = cardId ? cardsById.get(cardId) : undefined;
                if (!card) return null;

                // Map vertical formation to horizontal right half (x: 92 -> 53)
                const baseX = 96 - ((100 - slot.y) / 100) * 46;
                const shiftX =
                  slot.role === 'GK' ? 0 : activeSide === 'away' ? -12 : 4;
                const px = Math.min(94, Math.max(12, baseX + shiftX));
                const py = 100 - slot.x;

                return (
                  <div
                    key={`a-${idx}`}
                    style={{
                      left: `${px}%`,
                      top: `${py}%`,
                      transform: 'translate(-50%, -50%)',
                    }}
                    className="absolute z-10 transition-transform duration-500 flex flex-col items-center"
                  >
                    <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-sky-600 border-2 border-white flex items-center justify-center text-[10px] font-mono font-bold text-white shadow">
                      {card.ovr}
                    </div>
                    <span className="mt-0.5 px-1 rounded bg-black/75 text-[9px] text-white whitespace-nowrap max-w-[64px] truncate">
                      {card.name.split(' ')[0]}
                    </span>
                  </div>
                );
              })}

            {/* Animated Football */}
            <div
              style={{
                left: `${ballPos.x}%`,
                top: `${ballPos.y}%`,
                transform: 'translate(-50%, -50%)',
              }}
              className="absolute z-20 w-4 h-4 rounded-full bg-white border-2 border-slate-900 shadow-[0_0_12px_rgba(255,255,255,0.9)] transition-all duration-300"
            />
          </div>

          {/* Post-Match Man of the Match Spotlight */}
          {phase === 'FINISHED' && motmInfo && (
            <div className="bg-[#131B24] border border-amber-500/35 rounded-2xl p-5 flex flex-wrap items-center gap-5">
              <FifaCardView card={motmInfo.card} size="sm" />
              <div className="flex-1 min-w-[200px] space-y-1.5">
                <div className="flex items-center gap-2 text-amber-300 text-xs font-semibold">
                  <Trophy className="w-4 h-4" />
                  <span>{t('رجل المباراة (Man of the Match)', 'Man of the Match')}</span>
                </div>
                <h3 className="text-xl font-display font-bold text-white">
                  {motmInfo.card.name}
                </h3>
                <div className="text-sm text-slate-300 tabular-nums">
                  {t('تقييم الأداء في اللقاء:', 'Match Rating:')}{' '}
                  <span className="font-mono font-bold text-amber-300">
                    {motmInfo.rating} / 10
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Match Statistics Comparison */}
          <div className="bg-[#131B24] border border-white/10 rounded-2xl p-5 space-y-3.5">
            <h3 className="text-sm font-display font-bold text-white">
              {t('إحصائيات المباراة', 'Match Statistics')}
            </h3>
            <div className="space-y-3">
              {statRows.map((row) => (
                <div key={row.label} className="space-y-1">
                  <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                    <span className="font-bold text-emerald-400">{row.homeVal}</span>
                    <span className="font-sans text-slate-300">{row.label}</span>
                    <span className="font-bold text-sky-400">{row.awayVal}</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-sky-500/35 overflow-hidden flex">
                    <div
                      style={{ width: `${row.hPct}%` }}
                      className="h-full bg-emerald-500 transition-all duration-300"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Live Commentary Feed (5 cols) */}
        <div className="xl:col-span-5 bg-[#131B24] border border-white/10 rounded-2xl p-5 flex flex-col max-h-[680px]">
          <div className="flex items-center justify-between pb-3 border-b border-white/10">
            <h3 className="text-sm font-display font-bold text-white">
              {t('أحداث والتعليق المباشر', 'Live Events & Commentary')}
            </h3>
            <span className="text-xs text-slate-400 tabular-nums">
              {t(`${events.length} حدث`, `${events.length} events`)}
            </span>
          </div>

          <div className="flex-1 overflow-y-auto mt-3 space-y-2.5 pr-1">
            {events.map((ev) => {
              const pCard = ev.primaryPlayerId
                ? cardsById.get(ev.primaryPlayerId)
                : undefined;

              const rowSurface =
                ev.type === 'goal'
                  ? 'bg-emerald-500/15 border-emerald-500/40'
                  : ev.type === 'yellow_card'
                  ? 'bg-amber-500/10 border-amber-500/30'
                  : ev.type === 'fulltime' || ev.type === 'halftime'
                  ? 'bg-white/[0.06] border-white/15'
                  : 'bg-[#0B1117] border-white/10';

              return (
                <div
                  key={ev.id}
                  className={`flex items-start gap-3 p-3 rounded-xl border ${rowSurface}`}
                >
                  <span className="font-mono text-xs font-bold tabular-nums text-amber-300 bg-black/50 px-2 py-1 rounded-lg shrink-0">
                    {ev.minute}&apos;
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs sm:text-sm text-slate-100 leading-relaxed">
                      {ev.text}
                    </p>
                  </div>
                  {ev.type === 'goal' && pCard && (
                    <FifaCardView
                      card={pCard}
                      size="xs"
                      className="w-[42px] h-[56px] shrink-0"
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
