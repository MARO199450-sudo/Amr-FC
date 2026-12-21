import { PlayerCard, Squad } from '../types/fifa';

export const STADIUM_PITCH_IMAGE = '/src/assets/images/stadium_pitch_aerial_1796044169443.jpg';

export const STARTER_CARDS: PlayerCard[] = [];

export const STARTER_SQUADS: Squad[] = [
  {
    id: 'squad-team-1',
    name: 'الفريق الأول',
    accentColor: '#10B981',
    formation: '4-3-3',
    tacticalStyle: 'balanced',
    starters: Array(11).fill(null),
    bench: Array(7).fill(null),
    updatedAt: 1700000030,
  },
  {
    id: 'squad-team-2',
    name: 'الفريق الثاني',
    accentColor: '#3B82F6',
    formation: '4-4-2',
    tacticalStyle: 'balanced',
    starters: Array(11).fill(null),
    bench: Array(7).fill(null),
    updatedAt: 1700000031,
  },
];
