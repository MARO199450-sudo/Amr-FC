import { getFormationDef, POSITION_GROUPS } from '../data/formations';
import { CardStats, PlayerCard, Position, Squad, SquadMetrics } from '../types/fifa';

export type PositionFit = 'exact' | 'close' | 'out';

const ADJACENT_POSITIONS: Record<Position, Position[]> = {
  GK: [],
  CB: ['CDM', 'LB', 'RB'],
  LB: ['CB', 'LM', 'LW', 'CDM'],
  RB: ['CB', 'RM', 'RW', 'CDM'],
  CDM: ['CM', 'CB', 'CAM', 'LM', 'RM'],
  CM: ['CDM', 'CAM', 'LM', 'RM', 'LW', 'RW'],
  CAM: ['CM', 'ST', 'CF', 'LM', 'RM', 'LW', 'RW', 'CDM'],
  LM: ['LW', 'CM', 'CAM', 'LB', 'CDM', 'RM', 'CF'],
  RM: ['RW', 'CM', 'CAM', 'RB', 'CDM', 'LM', 'CF'],
  LW: ['LM', 'RW', 'CAM', 'CF', 'ST', 'LB', 'CM'],
  RW: ['RM', 'LW', 'CAM', 'CF', 'ST', 'RB', 'CM'],
  CF: ['ST', 'CAM', 'LW', 'RW', 'LM', 'RM'],
  ST: ['CF', 'CAM', 'LW', 'RW', 'LM', 'RM'],
};

export function getPositionFit(cardPos: Position, slotRole: Position): PositionFit {
  if (cardPos === slotRole) return 'exact';
  if (ADJACENT_POSITIONS[slotRole]?.includes(cardPos)) return 'close';
  return 'out';
}

export function getEffectiveOvr(card: PlayerCard, slotRole: Position): number {
  const fit = getPositionFit(card.position, slotRole);
  if (fit === 'exact') return card.ovr;
  if (fit === 'close') return Math.max(40, card.ovr - 3);
  return Math.max(40, card.ovr - 11);
}

export function calculateSquadMetrics(
  squad: Squad,
  cardsById: Map<string, PlayerCard>
): SquadMetrics {
  const formation = getFormationDef(squad.formation);
  let filledCount = 0;
  let totalEffectiveOvr = 0;
  let chemistryPoints = 0;

  let attSum = 0;
  let attCount = 0;
  let midSum = 0;
  let midCount = 0;
  let defSum = 0;
  let defCount = 0;

  formation.slots.forEach((slot, idx) => {
    const cardId = squad.starters[idx];
    if (!cardId) return;
    const card = cardsById.get(cardId);
    if (!card) return;

    filledCount += 1;
    const eff = getEffectiveOvr(card, slot.role);
    totalEffectiveOvr += eff;

    const fit = getPositionFit(card.position, slot.role);
    if (fit === 'exact') chemistryPoints += 9.1;
    else if (fit === 'close') chemistryPoints += 6.2;
    else chemistryPoints += 2.2;

    const fitMultiplier = fit === 'exact' ? 1 : fit === 'close' ? 0.96 : 0.87;
    const { pac, sho, pas, dri, def: defStat, phy } = card.stats;

    const group = POSITION_GROUPS[slot.role];
    if (group === 'ATT') {
      const attFromStats = (pac * 0.24 + sho * 0.44 + dri * 0.26 + pas * 0.06) * fitMultiplier;
      attSum += eff * 0.45 + attFromStats * 0.55;
      attCount += 1;
    } else if (group === 'MID') {
      const midFromStats =
        (pas * 0.38 + dri * 0.28 + sho * 0.12 + defStat * 0.12 + phy * 0.1) * fitMultiplier;
      midSum += eff * 0.45 + midFromStats * 0.55;
      midCount += 1;
    } else if (group === 'GK') {
      const gkFromStats = (pac * 0.2 + sho * 0.2 + pas * 0.12 + dri * 0.24 + phy * 0.24) * fitMultiplier;
      defSum += eff * 0.55 + gkFromStats * 0.45;
      defCount += 1;
    } else {
      const defFromStats = (defStat * 0.46 + phy * 0.28 + pac * 0.18 + pas * 0.08) * fitMultiplier;
      defSum += eff * 0.45 + defFromStats * 0.55;
      defCount += 1;
    }
  });

  const ovr = filledCount > 0 ? Math.round(totalEffectiveOvr / 11) : 0;
  const att = attCount > 0 ? Math.round(attSum / attCount) : 0;
  const mid = midCount > 0 ? Math.round(midSum / midCount) : 0;
  const def = defCount > 0 ? Math.round(defSum / defCount) : 0;
  const chemistry = Math.min(100, Math.round(chemistryPoints));

  return { ovr, att, mid, def, chemistry, filledCount };
}

export function generateDefaultStatsForPosition(pos: Position, ovr: number): CardStats {
  const clamp = (n: number) => Math.max(35, Math.min(99, Math.round(n)));
  switch (pos) {
    case 'GK':
      return {
        pac: clamp(ovr - 2),
        sho: clamp(ovr - 4),
        pas: clamp(ovr - 6),
        dri: clamp(ovr + 1),
        def: clamp(ovr - 32),
        phy: clamp(ovr - 1),
      };
    case 'CB':
      return {
        pac: clamp(ovr - 11),
        sho: clamp(ovr - 28),
        pas: clamp(ovr - 14),
        dri: clamp(ovr - 15),
        def: clamp(ovr + 2),
        phy: clamp(ovr + 1),
      };
    case 'LB':
    case 'RB':
      return {
        pac: clamp(ovr + 3),
        sho: clamp(ovr - 17),
        pas: clamp(ovr - 6),
        dri: clamp(ovr - 5),
        def: clamp(ovr - 3),
        phy: clamp(ovr - 6),
      };
    case 'CDM':
      return {
        pac: clamp(ovr - 10),
        sho: clamp(ovr - 12),
        pas: clamp(ovr - 2),
        dri: clamp(ovr - 5),
        def: clamp(ovr + 1),
        phy: clamp(ovr - 1),
      };
    case 'CM':
      return {
        pac: clamp(ovr - 8),
        sho: clamp(ovr - 7),
        pas: clamp(ovr + 2),
        dri: clamp(ovr),
        def: clamp(ovr - 8),
        phy: clamp(ovr - 6),
      };
    case 'CAM':
      return {
        pac: clamp(ovr - 5),
        sho: clamp(ovr - 2),
        pas: clamp(ovr + 3),
        dri: clamp(ovr + 3),
        def: clamp(ovr - 32),
        phy: clamp(ovr - 15),
      };
    case 'LM':
    case 'RM':
      return {
        pac: clamp(ovr + 3),
        sho: clamp(ovr - 5),
        pas: clamp(ovr + 1),
        dri: clamp(ovr + 2),
        def: clamp(ovr - 22),
        phy: clamp(ovr - 11),
      };
    case 'LW':
    case 'RW':
      return {
        pac: clamp(ovr + 5),
        sho: clamp(ovr - 4),
        pas: clamp(ovr - 4),
        dri: clamp(ovr + 4),
        def: clamp(ovr - 36),
        phy: clamp(ovr - 16),
      };
    case 'CF':
      return {
        pac: clamp(ovr + 1),
        sho: clamp(ovr + 2),
        pas: clamp(ovr - 1),
        dri: clamp(ovr + 3),
        def: clamp(ovr - 36),
        phy: clamp(ovr - 8),
      };
    case 'ST':
      return {
        pac: clamp(ovr - 1),
        sho: clamp(ovr + 3),
        pas: clamp(ovr - 10),
        dri: clamp(ovr - 2),
        def: clamp(ovr - 40),
        phy: clamp(ovr - 4),
      };
  }
}

/**
 * Smart filename parser for uploaded FIFA card images:
 * e.g., "mbappe_91_st.png" -> { name: "Mbappe", ovr: 91, position: "ST" }
 */
export function parseCardFilenameHint(filename: string): {
  name: string;
  ovr?: number;
  position?: Position;
} {
  const base = filename.replace(/\.[^/.]+$/, '');
  const tokens = base
    .replace(/[_-]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  const validPositions: Position[] = [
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

  let detectedPos: Position | undefined;
  let detectedOvr: number | undefined;
  const nameTokens: string[] = [];

  for (const token of tokens) {
    const upper = token.toUpperCase();
    if (!detectedPos && validPositions.includes(upper as Position)) {
      detectedPos = upper as Position;
      continue;
    }
    const num = Number(token);
    if (!detectedOvr && Number.isInteger(num) && num >= 45 && num <= 99) {
      detectedOvr = num;
      continue;
    }
    nameTokens.push(token);
  }

  const rawName = nameTokens.join(' ').trim();
  const formattedName = rawName
    ? rawName.replace(/\b\w/g, (c) => c.toUpperCase())
    : 'لاعب جديد';

  return {
    name: formattedName,
    ovr: detectedOvr,
    position: detectedPos,
  };
}
