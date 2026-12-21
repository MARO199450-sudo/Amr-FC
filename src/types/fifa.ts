export type Position =
  | 'GK'
  | 'CB'
  | 'LB'
  | 'RB'
  | 'CDM'
  | 'CM'
  | 'CAM'
  | 'LM'
  | 'RM'
  | 'LW'
  | 'RW'
  | 'CF'
  | 'ST';

export type PositionGroup = 'GK' | 'DEF' | 'MID' | 'ATT';

export type CardTier = 'gold' | 'icon' | 'silver' | 'bronze' | 'totw' | 'toty' | 'hero';

/**
 * 'full-card': Uploaded image is already a complete FIFA/EA FC card image.
 * 'portrait': Uploaded image (or starter portrait) is framed inside our custom FIFA card shield.
 */
export type CardDisplayMode = 'full-card' | 'portrait';

export interface CardStats {
  pac: number;
  sho: number;
  pas: number;
  dri: number;
  def: number;
  phy: number;
}

export interface PlayerCard {
  id: string;
  name: string;
  /** Independent display label shown under the card, decoupled from `name` */
  cardLabel?: string;
  ovr: number;
  position: Position;
  tier: CardTier;
  displayMode: CardDisplayMode;
  /** Data URL (from user upload) or local asset path (starter cards) or empty for SVG jersey */
  imageUrl?: string;
  /** Club or category label shown subtly */
  club?: string;
  /** Player nationality */
  nationality?: string;
  stats: CardStats;
  isCustom: boolean;
  createdAt: number;
}

export const MAX_CARD_LIBRARY_CAPACITY = 2000;

export type FormationFamily =
  | '4-3-3'
  | '4-4-2'
  | '4-2-3-1'
  | '4-mid'
  | '3-back'
  | '5-back';

export type FormationId =
  | '4-3-3'
  | '4-3-3 (2)'
  | '4-3-3 (3)'
  | '4-3-3 (4)'
  | '4-3-3 (5)'
  | '4-4-2'
  | '4-4-2 (2)'
  | '4-4-1-1'
  | '4-4-1-1 (2)'
  | '4-2-3-1'
  | '4-2-3-1 (2)'
  | '4-5-1'
  | '4-5-1 (2)'
  | '4-1-4-1'
  | '4-1-2-1-2'
  | '4-1-2-1-2 (2)'
  | '4-3-1-2'
  | '4-2-2-2'
  | '4-3-2-1'
  | '4-2-1-3'
  | '4-2-4'
  | '3-5-2'
  | '3-4-2-1'
  | '3-4-1-2'
  | '3-4-3'
  | '3-4-3 (2)'
  | '3-1-4-2'
  | '5-3-2'
  | '5-2-3'
  | '5-2-1-2'
  | '5-4-1'
  | '5-4-1 (2)';

export interface FormationSlot {
  slotIndex: number;
  role: Position;
  label: string;
  /** Percentage from left (0-100) */
  x: number;
  /** Percentage from top (0-100, where 88 is GK and 14 is ST) */
  y: number;
}

export interface FormationDef {
  id: FormationId;
  family: FormationFamily;
  nameAr: string;
  descriptionAr: string;
  slots: FormationSlot[];
}

export type TacticalStyle = 'balanced' | 'attacking' | 'counter' | 'possession';

export interface Squad {
  id: string;
  name: string;
  accentColor: string;
  formation: FormationId;
  tacticalStyle: TacticalStyle;
  /** 11 starter slots mapped by slotIndex (0..10) -> PlayerCard.id | null */
  starters: (string | null)[];
  /** Up to 5 substitute card IDs */
  bench: (string | null)[];
  updatedAt: number;
}

export interface SquadMetrics {
  ovr: number;
  att: number;
  mid: number;
  def: number;
  chemistry: number;
  filledCount: number;
}

export type MatchEventType =
  | 'kickoff'
  | 'goal'
  | 'save'
  | 'chance'
  | 'yellow_card'
  | 'red_card'
  | 'woodwork'
  | 'substitution'
  | 'halftime'
  | 'fulltime';

export interface MatchEvent {
  id: string;
  minute: number;
  side: 'home' | 'away' | 'neutral';
  type: MatchEventType;
  text: string;
  primaryPlayerId?: string;
  secondaryPlayerId?: string;
}

export interface TeamMatchStats {
  possession: number;
  shots: number;
  shotsOnTarget: number;
  xg: number;
  passes: number;
  tackles: number;
  corners: number;
  yellowCards: number;
  redCards: number;
}

export interface MatchRecord {
  id: string;
  playedAt: number;
  homeSquadId: string;
  awaySquadId: string;
  homeSquadName: string;
  awaySquadName: string;
  homeFormation: FormationId;
  awayFormation: FormationId;
  homeScore: number;
  awayScore: number;
  motmCardId?: string;
  motmName?: string;
  motmRating?: number;
  homeStats: TeamMatchStats;
  awayStats: TeamMatchStats;
  events: MatchEvent[];
}
