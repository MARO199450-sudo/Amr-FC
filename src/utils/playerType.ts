import { CardTier } from '../types/fifa';

export type PlayerTypeKey =
  | 'legendary'
  | 'excellent'
  | 'good'
  | 'average'
  | 'normal'
  | 'poor';

export interface PlayerTypeMeta {
  value: PlayerTypeKey;
  wordAr: string;
  wordEn: string;
  labelAr: string;
  labelEn: string;
  defaultOvr: number;
  cardTier: CardTier;
  colorClass: string;
}

export const PLAYER_TYPE_OPTIONS: PlayerTypeMeta[] = [
  {
    value: 'legendary',
    wordAr: 'اسطوري',
    wordEn: 'Legendary',
    labelAr: 'اسطوري (90 - 99)',
    labelEn: 'Legendary (90 - 99)',
    defaultOvr: 92,
    cardTier: 'icon',
    colorClass: 'text-amber-300',
  },
  {
    value: 'excellent',
    wordAr: 'ممتاز',
    wordEn: 'Excellent',
    labelAr: 'ممتاز (85 - 89)',
    labelEn: 'Excellent (85 - 89)',
    defaultOvr: 87,
    cardTier: 'gold',
    colorClass: 'text-emerald-300',
  },
  {
    value: 'good',
    wordAr: 'جيد',
    wordEn: 'Good',
    labelAr: 'جيد (80 - 84)',
    labelEn: 'Good (80 - 84)',
    defaultOvr: 82,
    cardTier: 'gold',
    colorClass: 'text-sky-300',
  },
  {
    value: 'average',
    wordAr: 'متوسط',
    wordEn: 'Average',
    labelAr: 'متوسط (75 - 79)',
    labelEn: 'Average (75 - 79)',
    defaultOvr: 77,
    cardTier: 'silver',
    colorClass: 'text-slate-200',
  },
  {
    value: 'normal',
    wordAr: 'عادي',
    wordEn: 'Normal',
    labelAr: 'عادي (70 - 74)',
    labelEn: 'Normal (70 - 74)',
    defaultOvr: 72,
    cardTier: 'silver',
    colorClass: 'text-slate-300',
  },
  {
    value: 'poor',
    wordAr: 'سئ',
    wordEn: 'Poor',
    labelAr: 'سئ (اقل من 70)',
    labelEn: 'Poor (< 70)',
    defaultOvr: 65,
    cardTier: 'bronze',
    colorClass: 'text-rose-300',
  },
];

export function getPlayerTypeFromOvr(rating: number): PlayerTypeKey {
  if (rating >= 90) return 'legendary';
  if (rating >= 85) return 'excellent';
  if (rating >= 80) return 'good';
  if (rating >= 75) return 'average';
  if (rating >= 70) return 'normal';
  return 'poor';
}

export function getPlayerTypeMeta(rating: number): PlayerTypeMeta {
  const key = getPlayerTypeFromOvr(rating);
  return PLAYER_TYPE_OPTIONS.find((o) => o.value === key) ?? PLAYER_TYPE_OPTIONS[5];
}

export function getCardTierForOvr(rating: number): CardTier {
  if (rating >= 90) return 'icon';
  if (rating >= 80) return 'gold';
  if (rating >= 70) return 'silver';
  return 'bronze';
}
