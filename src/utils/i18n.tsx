import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  FormationFamily,
  FormationId,
  Position,
  TacticalStyle,
} from '../types/fifa';

export type AppLanguage = 'ar' | 'en';

const LANG_STORAGE_KEY = 'amr_fc_lang';

export function loadInitialLanguage(): AppLanguage {
  try {
    const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
    if (saved === 'en' || saved === 'ar') {
      return saved;
    }
  } catch {
    // Ignore storage read failures
  }
  return 'ar';
}

interface LanguageContextValue {
  lang: AppLanguage;
  setLang: (lang: AppLanguage) => void;
  isAr: boolean;
  dir: 'rtl' | 'ltr';
  t: (ar: string, en: string) => string;
}

const LanguageContext = createContext<LanguageContextValue>({
  lang: 'ar',
  setLang: () => undefined,
  isAr: true,
  dir: 'rtl',
  t: (ar) => ar,
});

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [lang, setLang] = useState<AppLanguage>(() => loadInitialLanguage());

  useEffect(() => {
    const isAr = lang === 'ar';
    document.documentElement.lang = lang;
    document.documentElement.dir = isAr ? 'rtl' : 'ltr';
    document.title = isAr
      ? 'Amr FC — صانع التشكيلات ومحاكاة كروت فيفا'
      : 'Amr FC — FIFA Squad Builder & Match Simulator';
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch {
      // Ignore storage write failures
    }
  }, [lang]);

  const value: LanguageContextValue = {
    lang,
    setLang,
    isAr: lang === 'ar',
    dir: lang === 'ar' ? 'rtl' : 'ltr',
    t: (ar, en) => (lang === 'ar' ? ar : en),
  };

  return (
    <LanguageContext.Provider value={value}>
      {children}
    </LanguageContext.Provider>
  );
};

export function useLanguage(): LanguageContextValue {
  return useContext(LanguageContext);
}

export const POSITION_LABELS_EN: Record<Position, string> = {
  GK: 'Goalkeeper',
  CB: 'Center Back',
  LB: 'Left Back',
  RB: 'Right Back',
  CDM: 'Defensive Mid',
  CM: 'Center Mid',
  CAM: 'Attacking Mid',
  LM: 'Left Mid',
  RM: 'Right Mid',
  LW: 'Left Winger',
  RW: 'Right Winger',
  CF: 'Center Forward',
  ST: 'Striker',
};

export const STAT_LABELS_EN: Record<string, string> = {
  PAC: 'Pace PAC',
  SHO: 'Shooting SHO',
  PAS: 'Passing PAS',
  DRI: 'Dribbling DRI',
  DEF: 'Defending DEF',
  PHY: 'Physical PHY',
  DIV: 'Diving DIV',
  HAN: 'Handling HAN',
  KIC: 'Kicking KIC',
  REF: 'Reflexes REF',
  SPD: 'Speed SPD',
  POS: 'Positioning POS',
};

export const TACTICAL_STYLE_EN: Record<
  TacticalStyle,
  { labelEn: string; summaryEn: string }
> = {
  balanced: {
    labelEn: 'Balanced',
    summaryEn: 'Even balance between defensive structure and attacking support',
  },
  attacking: {
    labelEn: 'High Attack',
    summaryEn: 'Heavy presence in the final third with counter-attack risk',
  },
  counter: {
    labelEn: 'Counter Attack',
    summaryEn: 'Compact defensive block with rapid transitions on the break',
  },
  possession: {
    labelEn: 'Possession',
    summaryEn: 'Short controlled passing to dictate midfield tempo',
  },
};

export const FORMATION_FAMILY_EN: Record<
  FormationFamily,
  { labelEn: string; shortLabelEn: string }
> = {
  '4-3-3': { labelEn: '4-3-3 Formations & Variants', shortLabelEn: '4-3-3' },
  '4-4-2': { labelEn: '4-4-2 & 4-4-1-1 Formations', shortLabelEn: '4-4-2' },
  '4-2-3-1': { labelEn: '4-2-3-1, 4-5-1 & 4-1-4-1', shortLabelEn: '4-2-3-1' },
  '4-mid': { labelEn: '4-Back Midfield & Attack', shortLabelEn: 'Mid & Att' },
  '3-back': { labelEn: '3-Back Formations', shortLabelEn: '3-Back' },
  '5-back': { labelEn: '5-Back Formations', shortLabelEn: '5-Back' },
};

export const FORMATION_EN: Record<
  FormationId,
  { nameEn: string; descriptionEn: string }
> = {
  '4-3-3': {
    nameEn: '4-3-3 Balanced',
    descriptionEn: 'Classic balance with wide wingers and a three-man central midfield',
  },
  '4-3-3 (2)': {
    nameEn: '4-3-3 (2) Holding',
    descriptionEn: 'Dedicated CDM shielding the back four with two CMs and wingers',
  },
  '4-3-3 (3)': {
    nameEn: '4-3-3 (3) Double Pivot',
    descriptionEn: 'Two defensive midfielders protecting the core with a fast front three',
  },
  '4-3-3 (4)': {
    nameEn: '4-3-3 (4) Attack',
    descriptionEn: 'Aggressive press featuring a CAM behind the striker and wingers',
  },
  '4-3-3 (5)': {
    nameEn: '4-3-3 (5) False 9',
    descriptionEn: 'Tiki-taka shape with a CF dropping deep to link play for wingers',
  },
  '4-4-2': {
    nameEn: '4-4-2 Classic',
    descriptionEn: 'Twin strikers up top supported by two disciplined banks of four',
  },
  '4-4-2 (2)': {
    nameEn: '4-4-2 (2) Double Pivot',
    descriptionEn: 'Added defensive stability with two CDMs feeding the wide mids and strikers',
  },
  '4-4-1-1': {
    nameEn: '4-4-1-1 Second Striker',
    descriptionEn: 'CF bridges midfield and striker with balanced width on both flanks',
  },
  '4-4-1-1 (2)': {
    nameEn: '4-4-1-1 (2) Playmaker',
    descriptionEn: 'Advanced CAM operates behind the lone striker for sharper penetration',
  },
  '4-2-3-1': {
    nameEn: '4-2-3-1 Narrow (3 CAMs)',
    descriptionEn: 'Double pivot behind three central playmakers supporting a lone striker',
  },
  '4-2-3-1 (2)': {
    nameEn: '4-2-3-1 (2) Wide',
    descriptionEn: 'Wide midfielders and a central CAM ahead of two holding midfielders',
  },
  '4-5-1': {
    nameEn: '4-5-1 Twin CAMs',
    descriptionEn: 'Packed midfield with dual playmakers feeding a lone target striker',
  },
  '4-5-1 (2)': {
    nameEn: '4-5-1 (2) Flat Midfield',
    descriptionEn: 'Total midfield lockdown with five across the middle and structured attacks',
  },
  '4-1-4-1': {
    nameEn: '4-1-4-1 Single Pivot',
    descriptionEn: 'Organized shape with one CDM anchoring four attacking midfielders',
  },
  '4-1-2-1-2': {
    nameEn: '4-1-2-1-2 Wide Diamond',
    descriptionEn: 'Diamond midfield with wide LM/RM and a CAM behind twin strikers',
  },
  '4-1-2-1-2 (2)': {
    nameEn: '4-1-2-1-2 (2) Narrow Diamond',
    descriptionEn: 'Central midfield overload with tight passing triangles and two strikers',
  },
  '4-3-1-2': {
    nameEn: '4-3-1-2 Narrow',
    descriptionEn: 'Compact midfield trio behind a CAM and two strikers for fast link-ups',
  },
  '4-2-2-2': {
    nameEn: '4-2-2-2 Dual Pivot & CAMs',
    descriptionEn: 'Two CDMs, two wide CAMs, and two strikers pressing centrally and wide',
  },
  '4-3-2-1': {
    nameEn: '4-3-2-1 Christmas Tree',
    descriptionEn: 'Strong three-man midfield behind two inside forwards and a striker',
  },
  '4-2-1-3': {
    nameEn: '4-2-1-3 Double Pivot & CAM',
    descriptionEn: 'Deep central protection with a CAM supplying a three-man forward line',
  },
  '4-2-4': {
    nameEn: '4-2-4 All-Out Attack',
    descriptionEn: 'Maximum attacking firepower with two wingers and two strikers',
  },
  '3-5-2': {
    nameEn: '3-5-2 Midfield Control',
    descriptionEn: 'Three center backs and a five-man midfield to dominate possession',
  },
  '3-4-2-1': {
    nameEn: '3-4-2-1 Attacking Trio',
    descriptionEn: 'High press with three CBs and wide mids behind three forwards',
  },
  '3-4-1-2': {
    nameEn: '3-4-1-2 Playmaker',
    descriptionEn: 'Direct attacking play with a CAM feeding twin strikers and wide mids',
  },
  '3-4-3': {
    nameEn: '3-4-3 Flat',
    descriptionEn: 'Wide attacking structure with four in midfield and a pure front three',
  },
  '3-4-3 (2)': {
    nameEn: '3-4-3 (2) Diamond',
    descriptionEn: 'Diamond midfield featuring a CDM and CAM behind the front three',
  },
  '3-1-4-2': {
    nameEn: '3-1-4-2 Holding Pivot',
    descriptionEn: 'Single CDM connecting three center backs to an attacking four-man midfield',
  },
  '5-3-2': {
    nameEn: '5-3-2 Solid Defense',
    descriptionEn: 'Five-man defensive fortress and midfield trio supporting two strikers',
  },
  '5-2-3': {
    nameEn: '5-2-3 Counter Wingers',
    descriptionEn: 'Deep five-defender block launching rapid counter-attacks via three forwards',
  },
  '5-2-1-2': {
    nameEn: '5-2-1-2 Wingbacks & CAM',
    descriptionEn: 'Five defenders with attacking wingbacks and a CAM behind two strikers',
  },
  '5-4-1': {
    nameEn: '5-4-1 Low Block',
    descriptionEn: 'Ultra-compact defensive setup with nine behind the ball and a lone striker',
  },
  '5-4-1 (2)': {
    nameEn: '5-4-1 (2) Diamond',
    descriptionEn: 'Five at the back with a midfield diamond of CDM and CAM supporting the ST',
  },
};
