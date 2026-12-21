import { getFormationDef, POSITION_GROUPS } from '../data/formations';
import { MatchEvent, PlayerCard, Squad, TeamMatchStats } from '../types/fifa';
import { calculateSquadMetrics } from './chemistry';
import { AppLanguage } from './i18n';

export interface SimTickResult {
  minute: number;
  homeScoreDelta: number;
  awayScoreDelta: number;
  ballX: number; // 0 (home goal left) .. 100 (away goal right)
  ballY: number; // 0 (top) .. 100 (bottom)
  activeSide: 'home' | 'away';
  homePossessionTick: number;
  homeStatsDelta: Partial<TeamMatchStats>;
  awayStatsDelta: Partial<TeamMatchStats>;
  events: MatchEvent[];
  playerRatingsDelta: Record<string, number>;
}

function pickWeightedPlayer(
  squad: Squad,
  cardsById: Map<string, PlayerCard>,
  preferredGroups: ('ATT' | 'MID' | 'DEF' | 'GK')[]
): PlayerCard | null {
  const formation = getFormationDef(squad.formation);
  const candidates: { card: PlayerCard; weight: number }[] = [];

  squad.starters.forEach((id, idx) => {
    if (!id) return;
    const card = cardsById.get(id);
    if (!card) return;
    const slot = formation.slots[idx];
    const group = POSITION_GROUPS[slot.role];
    let weight = 1;
    if (preferredGroups[0] === group) weight = 9;
    else if (preferredGroups.includes(group)) weight = 4;
    else if (group === 'GK') weight = 0.05;

    // Bonus for shooting/dribbling for attackers
    if (preferredGroups[0] === 'ATT') {
      weight *= 0.6 + card.stats.sho / 100;
    }
    candidates.push({ card, weight });
  });

  if (candidates.length === 0) return null;
  const total = candidates.reduce((acc, c) => acc + c.weight, 0);
  let r = Math.random() * total;
  for (const item of candidates) {
    r -= item.weight;
    if (r <= 0) return item.card;
  }
  return candidates[0].card;
}

function getGoalkeeper(squad: Squad, cardsById: Map<string, PlayerCard>): PlayerCard | null {
  const gkId = squad.starters[0];
  if (gkId && cardsById.has(gkId)) return cardsById.get(gkId)!;
  for (const id of squad.starters) {
    if (id && cardsById.has(id)) return cardsById.get(id)!;
  }
  return null;
}

export function simulateMatchMinute(
  minute: number,
  homeSquad: Squad,
  awaySquad: Squad,
  cardsById: Map<string, PlayerCard>,
  homeSubBoost: number,
  awaySubBoost: number,
  lang: AppLanguage = 'ar'
): SimTickResult {
  const homeMetrics = calculateSquadMetrics(homeSquad, cardsById);
  const awayMetrics = calculateSquadMetrics(awaySquad, cardsById);

  // Tactical modifiers
  const styleBonus = (style: Squad['tacticalStyle']) => {
    switch (style) {
      case 'attacking':
        return { att: 4.5, mid: 0, def: -3.0, poss: 1 };
      case 'possession':
        return { att: 0.5, mid: 5.0, def: 1.0, poss: 8 };
      case 'counter':
        return { att: 2.5, mid: -2.0, def: 4.0, poss: -6 };
      default:
        return { att: 1.5, mid: 1.5, def: 1.5, poss: 0 };
    }
  };

  const hTac = styleBonus(homeSquad.tacticalStyle);
  const aTac = styleBonus(awaySquad.tacticalStyle);

  const hChemFactor = 0.88 + (homeMetrics.chemistry / 100) * 0.14;
  const aChemFactor = 0.88 + (awayMetrics.chemistry / 100) * 0.14;

  const hPowerMid = (homeMetrics.mid + hTac.mid + homeSubBoost) * hChemFactor;
  const aPowerMid = (awayMetrics.mid + aTac.mid + awaySubBoost) * aChemFactor;

  const hPowerAtt = (homeMetrics.att + hTac.att + homeSubBoost) * hChemFactor;
  const aPowerAtt = (awayMetrics.att + aTac.att + awaySubBoost) * aChemFactor;

  const hPowerDef = (homeMetrics.def + hTac.def + homeSubBoost * 0.5) * hChemFactor;
  const aPowerDef = (awayMetrics.def + aTac.def + awaySubBoost * 0.5) * aChemFactor;

  // Determine who controls this minute
  const midDiff = (hPowerMid + hTac.poss - (aPowerMid + aTac.poss)) * 0.015;
  const homeControlProb = Math.min(0.78, Math.max(0.22, 0.52 + midDiff));
  const activeSide: 'home' | 'away' = Math.random() < homeControlProb ? 'home' : 'away';

  const events: MatchEvent[] = [];
  const playerRatingsDelta: Record<string, number> = {};
  let homeScoreDelta = 0;
  let awayScoreDelta = 0;

  const homeStatsDelta: Partial<TeamMatchStats> = {
    passes: activeSide === 'home' ? 5 + Math.floor(Math.random() * 5) : 2 + Math.floor(Math.random() * 3),
    tackles: activeSide === 'away' && Math.random() < 0.28 ? 1 : 0,
  };
  const awayStatsDelta: Partial<TeamMatchStats> = {
    passes: activeSide === 'away' ? 5 + Math.floor(Math.random() * 5) : 2 + Math.floor(Math.random() * 3),
    tackles: activeSide === 'home' && Math.random() < 0.28 ? 1 : 0,
  };

  // Base ball coordinates (home attacks right -> x=92, away attacks left -> x=8)
  let ballX =
    activeSide === 'home'
      ? 52 + Math.random() * 28
      : 20 + Math.random() * 28;
  let ballY = 18 + Math.random() * 64;

  const atkSquad = activeSide === 'home' ? homeSquad : awaySquad;
  const defSquad = activeSide === 'home' ? awaySquad : homeSquad;
  const atkPower = activeSide === 'home' ? hPowerAtt : aPowerAtt;
  const defPower = activeSide === 'home' ? aPowerDef : hPowerDef;
  const targetStats = activeSide === 'home' ? homeStatsDelta : awayStatsDelta;

  // Chance creation probability per minute (~18-24%)
  const edge = (atkPower - defPower) * 0.0045;
  const chanceProb = Math.min(0.32, Math.max(0.11, 0.18 + edge));

  if (Math.random() < chanceProb) {
    const shooter = pickWeightedPlayer(atkSquad, cardsById, ['ATT', 'MID']);
    const assister = pickWeightedPlayer(atkSquad, cardsById, ['MID', 'ATT']);
    const gk = getGoalkeeper(defSquad, cardsById);

    ballX = activeSide === 'home' ? 85 + Math.random() * 10 : 5 + Math.random() * 10;
    ballY = 30 + Math.random() * 40;

    targetStats.shots = 1;
    const attackerScore = shooter
      ? shooter.stats.sho * 0.55 + shooter.stats.dri * 0.25 + shooter.stats.pac * 0.2
      : 75;
    const assistBonus = assister ? (assister.stats.pas - 75) * 0.0012 : 0;
    const gkScore = gk
      ? gk.ovr * 0.55 + (gk.stats.dri * 0.25 + gk.stats.sho * 0.2)
      : 75;
    const shotQuality = 0.14 + Math.max(-0.04, (attackerScore - gkScore) * 0.004) + assistBonus;
    const xgAdded = Number((0.08 + Math.random() * 0.26).toFixed(2));
    targetStats.xg = xgAdded;

    const outcomeRoll = Math.random();
    const goalThreshold = Math.min(0.38, Math.max(0.12, shotQuality + edge * 1.4));

    if (outcomeRoll < goalThreshold) {
      // GOAL!
      targetStats.shotsOnTarget = 1;
      if (activeSide === 'home') homeScoreDelta = 1;
      else awayScoreDelta = 1;

      ballX = activeSide === 'home' ? 96 : 4;
      ballY = 50;

      if (shooter) playerRatingsDelta[shooter.id] = (playerRatingsDelta[shooter.id] || 0) + 1.1;
      if (assister && assister.id !== shooter?.id) {
        playerRatingsDelta[assister.id] = (playerRatingsDelta[assister.id] || 0) + 0.65;
      }

      const shooterName = shooter?.name ?? (lang === 'ar' ? 'المهاجم' : 'the striker');
      const assistPhrase =
        assister && assister.id !== shooter?.id
          ? lang === 'ar'
            ? ` بعد تمريرة حاسمة من ${assister.name}`
            : ` assisted by ${assister.name}`
          : '';
      events.push({
        id: `ev-${minute}-${Math.random().toString(36).slice(2, 7)}`,
        minute,
        side: activeSide,
        type: 'goal',
        text:
          lang === 'ar'
            ? `هدف رائع لصالح ${atkSquad.name}! ${shooterName} يسكنها الشباك${assistPhrase}.`
            : `GOAL for ${atkSquad.name}! ${shooterName} buries it into the net${assistPhrase}.`,
        primaryPlayerId: shooter?.id,
        secondaryPlayerId: assister?.id,
      });
    } else if (outcomeRoll < goalThreshold + 0.34) {
      // SAVE BY GK!
      targetStats.shotsOnTarget = 1;
      if (Math.random() < 0.45) targetStats.corners = 1;
      if (gk) playerRatingsDelta[gk.id] = (playerRatingsDelta[gk.id] || 0) + 0.35;
      if (shooter) playerRatingsDelta[shooter.id] = (playerRatingsDelta[shooter.id] || 0) + 0.15;

      events.push({
        id: `ev-${minute}-${Math.random().toString(36).slice(2, 7)}`,
        minute,
        side: activeSide,
        type: 'save',
        text:
          lang === 'ar'
            ? `تصدٍ مذهل من ${gk?.name ?? 'الحارس'} يحرم ${shooter?.name ?? 'المهاجم'} من هدف محقق!`
            : `Brilliant save by ${gk?.name ?? 'the keeper'} denies ${shooter?.name ?? 'the striker'} a certain goal!`,
        primaryPlayerId: gk?.id,
        secondaryPlayerId: shooter?.id,
      });
    } else if (outcomeRoll < goalThreshold + 0.44) {
      // WOODWORK!
      events.push({
        id: `ev-${minute}-${Math.random().toString(36).slice(2, 7)}`,
        minute,
        side: activeSide,
        type: 'woodwork',
        text:
          lang === 'ar'
            ? `العارضة تتعاطف مع ${defSquad.name} وترد تسديدة صاروخية من ${shooter?.name ?? 'المهاجم'}!`
            : `Off the woodwork! ${defSquad.name} survive a thunderous strike from ${shooter?.name ?? 'the striker'}!`,
        primaryPlayerId: shooter?.id,
      });
    } else {
      // OFF TARGET CHANCE (logged selectively to keep feed crisp)
      if (Math.random() < 0.42) {
        events.push({
          id: `ev-${minute}-${Math.random().toString(36).slice(2, 7)}`,
          minute,
          side: activeSide,
          type: 'chance',
          text:
            lang === 'ar'
              ? `محاولة خطيرة لـ ${atkSquad.name} بتسديدة من ${shooter?.name ?? 'اللاعب'} تمر بجوار القائم.`
              : `Dangerous chance for ${atkSquad.name}! ${shooter?.name ?? 'The attacker'} fires just wide of the post.`,
          primaryPlayerId: shooter?.id,
        });
      }
    }
  } else if (Math.random() < 0.032) {
    // Yellow card event occasionally
    const cardSide: 'home' | 'away' = Math.random() < 0.5 ? 'home' : 'away';
    const foulSquad = cardSide === 'home' ? homeSquad : awaySquad;
    const defender = pickWeightedPlayer(foulSquad, cardsById, ['DEF', 'MID']);
    if (cardSide === 'home') homeStatsDelta.yellowCards = 1;
    else awayStatsDelta.yellowCards = 1;

    if (defender) playerRatingsDelta[defender.id] = (playerRatingsDelta[defender.id] || 0) - 0.2;

    events.push({
      id: `ev-${minute}-${Math.random().toString(36).slice(2, 7)}`,
      minute,
      side: cardSide,
      type: 'yellow_card',
      text:
        lang === 'ar'
          ? `بطاقة صفراء على ${defender?.name ?? 'المدافع'} (${foulSquad.name}) بعد تدخل تكتيكي.`
          : `Yellow card for ${defender?.name ?? 'the defender'} (${foulSquad.name}) after a tactical foul.`,
      primaryPlayerId: defender?.id,
    });
  }

  return {
    minute,
    homeScoreDelta,
    awayScoreDelta,
    ballX,
    ballY,
    activeSide,
    homePossessionTick: activeSide === 'home' ? 1 : 0,
    homeStatsDelta,
    awayStatsDelta,
    events,
    playerRatingsDelta,
  };
}
