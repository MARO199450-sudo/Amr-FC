import { ClubInfo, findExactClubInfo, getClubInfo } from '../data/clubs';
import {
  getFormationDef,
  TACTICAL_STYLE_INFO,
} from '../data/formations';
import { getNationalityInfo, NationalityInfo } from '../data/nationalities';
import { CardTier, PlayerCard, Squad } from '../types/fifa';
import {
  calculateSquadMetrics,
  getEffectiveOvr,
  getPositionFit,
} from './chemistry';
import { AppLanguage, FORMATION_EN, TACTICAL_STYLE_EN } from './i18n';

export type SquadExportTheme =
  | 'club-colors'
  | 'stadium-night'
  | 'champions-gold'
  | 'emerald-pitch';

export interface SquadClubBranding {
  /** Matched or selected club from CLUB_CATALOG; empty string = auto/custom crest */
  clubName?: string;
  /** Top-level brand/organization label (defaults to cloud club name or Amr Stadium) */
  brandTitle?: string;
  /** Optional subtitle such as manager name, stadium, or matchday title */
  subtitle?: string;
  /** Optional uploaded custom club logo data URL */
  customLogoDataUrl?: string;
  /** Custom 2-4 char crest monogram when no catalog club or custom logo is set */
  monogram?: string;
  /** Visual broadcast theme */
  theme?: SquadExportTheme;
}

export interface SquadExportOptions {
  squad: Squad;
  cardsById: Map<string, PlayerCard>;
  lang: AppLanguage;
  includeBench?: boolean;
  showPlayerBadges?: boolean;
  branding?: SquadClubBranding;
  format?: 'png' | 'jpeg';
}

export interface SquadExportResult {
  dataUrl: string;
  width: number;
  height: number;
  mimeType: 'image/png' | 'image/jpeg';
}

const BRANDING_STORAGE_KEY = 'amr_stadium_squad_branding_v1';

export function loadSquadBranding(
  squadId: string,
  fallbackBrandTitle = 'Amr Stadium'
): SquadClubBranding {
  const defaults: SquadClubBranding = {
    clubName: '',
    brandTitle: fallbackBrandTitle,
    subtitle: '',
    customLogoDataUrl: '',
    monogram: '',
    theme: 'club-colors',
  };
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(BRANDING_STORAGE_KEY);
    if (!raw) return defaults;
    const map = JSON.parse(raw) as Record<string, SquadClubBranding>;
    const saved = map?.[squadId];
    if (!saved || typeof saved !== 'object') return defaults;
    return {
      ...defaults,
      ...saved,
      brandTitle: saved.brandTitle?.trim() ? saved.brandTitle : fallbackBrandTitle,
    };
  } catch {
    return defaults;
  }
}

export function saveSquadBranding(
  squadId: string,
  branding: SquadClubBranding
): void {
  if (typeof window === 'undefined' || !squadId) return;
  try {
    const raw = window.localStorage.getItem(BRANDING_STORAGE_KEY);
    const map: Record<string, SquadClubBranding> = raw ? JSON.parse(raw) : {};
    map[squadId] = branding;
    window.localStorage.setItem(BRANDING_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

export function deriveClubMonogram(name: string): string {
  const cleaned = name.trim();
  if (!cleaned) return 'AFC';
  const latinWords = cleaned
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (latinWords.length >= 2) {
    return latinWords
      .slice(0, 3)
      .map((w) => w[0].toUpperCase())
      .join('');
  }
  if (latinWords.length === 1 && latinWords[0].length >= 2) {
    return latinWords[0].slice(0, 3).toUpperCase();
  }
  const arWords = cleaned.split(/\s+/).filter(Boolean);
  if (arWords.length >= 2) {
    return arWords
      .slice(0, 3)
      .map((w) => w[0])
      .join('');
  }
  return cleaned.slice(0, 3).toUpperCase();
}

const TIER_PALETTE: Record<
  CardTier,
  { top: string; bottom: string; border: string; accent: string; text: string; sub: string }
> = {
  gold: {
    top: '#3E3117',
    bottom: '#15120B',
    border: 'rgba(212, 175, 55, 0.75)',
    accent: '#FDE047',
    text: '#FEF3C7',
    sub: '#D6C17A',
  },
  totw: {
    top: '#2A2A2E',
    bottom: '#0D0D10',
    border: 'rgba(245, 158, 11, 0.78)',
    accent: '#FBBF24',
    text: '#FFFBEB',
    sub: 'rgba(253, 230, 138, 0.75)',
  },
  icon: {
    top: '#EAE3D2',
    bottom: '#9E8E6E',
    border: 'rgba(255, 253, 247, 0.85)',
    accent: '#292114',
    text: '#1E180E',
    sub: '#4A3D28',
  },
  toty: {
    top: '#173068',
    bottom: '#081026',
    border: 'rgba(96, 165, 250, 0.8)',
    accent: '#FACC15',
    text: '#F8FAFC',
    sub: 'rgba(191, 219, 254, 0.85)',
  },
  silver: {
    top: '#64748B',
    bottom: '#1E293B',
    border: 'rgba(203, 213, 225, 0.8)',
    accent: '#F1F5F9',
    text: '#F8FAFC',
    sub: '#CBD5E1',
  },
  bronze: {
    top: '#7C4A2D',
    bottom: '#26150B',
    border: 'rgba(205, 127, 50, 0.8)',
    accent: '#FDBA74',
    text: '#FFF7ED',
    sub: 'rgba(254, 215, 170, 0.85)',
  },
  hero: {
    top: '#3B1845',
    bottom: '#110714',
    border: 'rgba(192, 132, 252, 0.72)',
    accent: '#E9D5FF',
    text: '#FAF5FF',
    sub: 'rgba(233, 213, 255, 0.8)',
  },
};

function loadImageSafely(src?: string): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    let settled = false;
    const finish = (result: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(result);
    };

    const timer = window.setTimeout(() => finish(null), 4000);
    if (!src.startsWith('data:') && !src.startsWith('blob:')) {
      img.crossOrigin = 'anonymous';
    }
    img.referrerPolicy = 'no-referrer';
    img.onload = () => finish(img);
    img.onerror = () => finish(null);
    img.src = src;
  });
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function truncateText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let trimmed = text;
  while (trimmed.length > 1 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${trimmed}…`;
}

function traceCrestShape(
  ctx: CanvasRenderingContext2D,
  shape: 'shield' | 'circle' | 'diamond'
) {
  ctx.beginPath();
  if (shape === 'circle') {
    ctx.arc(16, 16, 14, 0, Math.PI * 2);
  } else if (shape === 'diamond') {
    ctx.moveTo(16, 2);
    ctx.lineTo(30, 16);
    ctx.lineTo(16, 30);
    ctx.lineTo(2, 16);
    ctx.closePath();
  } else {
    ctx.moveTo(4, 4);
    ctx.lineTo(28, 4);
    ctx.lineTo(28, 16);
    ctx.bezierCurveTo(28, 23.5, 22.5, 28.5, 16, 30.5);
    ctx.bezierCurveTo(9.5, 28.5, 4, 23.5, 4, 16);
    ctx.closePath();
  }
}

interface DrawCrestOptions {
  x: number;
  y: number;
  size: number;
  clubInfo?: ClubInfo | null;
  customLogoImg?: HTMLImageElement | null;
  fallbackPrimary?: string;
  fallbackSecondary?: string;
  fallbackAccent?: string;
  fallbackCode?: string;
}

function drawClubCrestOnCanvas(
  ctx: CanvasRenderingContext2D,
  {
    x,
    y,
    size,
    clubInfo,
    customLogoImg,
    fallbackPrimary = '#10B981',
    fallbackSecondary = '#064E3B',
    fallbackAccent = '#FDE68A',
    fallbackCode = 'AFC',
  }: DrawCrestOptions
) {
  ctx.save();
  ctx.translate(x, y);
  const scale = size / 32;
  ctx.scale(scale, scale);

  if (customLogoImg) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(16, 16, 14.5, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = 'rgba(11, 17, 23, 0.9)';
    ctx.fillRect(0, 0, 32, 32);

    const imgScale = Math.min(27 / customLogoImg.width, 27 / customLogoImg.height);
    const dw = customLogoImg.width * imgScale;
    const dh = customLogoImg.height * imgScale;
    ctx.drawImage(customLogoImg, 16 - dw / 2, 16 - dh / 2, dw, dh);
    ctx.restore();

    ctx.beginPath();
    ctx.arc(16, 16, 14.5, 0, Math.PI * 2);
    ctx.strokeStyle = fallbackAccent;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();
    return;
  }

  const shape = clubInfo?.shape ?? 'shield';
  const primary = clubInfo?.primary ?? fallbackPrimary;
  const secondary = clubInfo?.secondary ?? fallbackSecondary;
  const borderColor = clubInfo?.accent ?? fallbackAccent;
  const pattern = clubInfo?.pattern ?? 'sash';
  const code = clubInfo?.code ?? fallbackCode;

  ctx.save();
  traceCrestShape(ctx, shape);
  ctx.clip();

  ctx.fillStyle = primary;
  ctx.fillRect(0, 0, 32, 32);

  if (pattern === 'stripes') {
    ctx.fillStyle = secondary;
    ctx.fillRect(4, 0, 5, 32);
    ctx.fillRect(13.5, 0, 5, 32);
    ctx.fillRect(23, 0, 5, 32);
  } else if (pattern === 'hoops') {
    ctx.fillStyle = secondary;
    ctx.fillRect(0, 6, 32, 5);
    ctx.fillRect(0, 16, 32, 5);
    ctx.fillRect(0, 25, 32, 4);
  } else if (pattern === 'half') {
    ctx.fillStyle = secondary;
    ctx.fillRect(16, 0, 16, 32);
  } else if (pattern === 'center-stripe') {
    ctx.fillStyle = secondary;
    ctx.fillRect(11, 0, 10, 32);
  } else if (pattern === 'sash') {
    ctx.fillStyle = secondary;
    ctx.beginPath();
    ctx.moveTo(-2, 26);
    ctx.lineTo(26, -2);
    ctx.lineTo(34, 6);
    ctx.lineTo(6, 34);
    ctx.closePath();
    ctx.fill();
  } else if (pattern === 'cross') {
    ctx.fillStyle = secondary;
    ctx.fillRect(12.5, 0, 7, 32);
    ctx.fillRect(0, 12.5, 32, 7);
  }

  // Center monogram band
  ctx.fillStyle = 'rgba(7, 11, 18, 0.76)';
  ctx.fillRect(0, 10.2, 32, 11.6);

  ctx.direction = 'ltr';
  ctx.font = `800 ${code.length > 3 ? 7.6 : 9}px "IBM Plex Mono", "Cairo", sans-serif`;
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(code.slice(0, 4), 16, 16.4);
  ctx.restore();

  traceCrestShape(ctx, shape);
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  ctx.stroke();

  ctx.restore();
}

function drawMiniNationFlagOnCanvas(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  info: NationalityInfo
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(w / 30, h / 20);

  drawRoundedRectPath(ctx, 0, 0, 30, 20, 2.2);
  ctx.clip();

  const [c0 = '#1E293B', c1 = '#FFFFFF', c2 = '#0F172A', c3 = '#DC2626'] = info.colors;
  ctx.fillStyle = c0;
  ctx.fillRect(0, 0, 30, 20);

  if (info.layout === 'h3') {
    ctx.fillStyle = c0;
    ctx.fillRect(0, 0, 30, 6.8);
    ctx.fillStyle = c1;
    ctx.fillRect(0, 6.6, 30, 6.8);
    ctx.fillStyle = c2;
    ctx.fillRect(0, 13.2, 30, 6.8);
  } else if (info.layout === 'span-h3') {
    ctx.fillStyle = c0;
    ctx.fillRect(0, 0, 30, 5);
    ctx.fillStyle = c1;
    ctx.fillRect(0, 5, 30, 10);
    ctx.fillStyle = c2 ?? c0;
    ctx.fillRect(0, 15, 30, 5);
  } else if (info.layout === 'v3') {
    ctx.fillStyle = c0;
    ctx.fillRect(0, 0, 10, 20);
    ctx.fillStyle = c1;
    ctx.fillRect(10, 0, 10, 20);
    ctx.fillStyle = c2;
    ctx.fillRect(20, 0, 10, 20);
  } else if (info.layout === 'canada') {
    ctx.fillStyle = c0;
    ctx.fillRect(0, 0, 7.5, 20);
    ctx.fillStyle = c1;
    ctx.fillRect(7.5, 0, 15, 20);
    ctx.fillStyle = c0;
    ctx.fillRect(22.5, 0, 7.5, 20);
  } else if (info.layout === 'h2') {
    ctx.fillStyle = c0;
    ctx.fillRect(0, 0, 30, 10);
    ctx.fillStyle = c1;
    ctx.fillRect(0, 10, 30, 10);
  } else if (info.layout === 'v2') {
    ctx.fillStyle = c0;
    ctx.fillRect(0, 0, 12, 20);
    ctx.fillStyle = c1;
    ctx.fillRect(12, 0, 18, 20);
  } else if (info.layout === 'cross') {
    ctx.fillStyle = c1;
    ctx.fillRect(12, 0, 6, 20);
    ctx.fillRect(0, 7, 30, 6);
    if (info.colors[2]) {
      ctx.fillStyle = c2;
      ctx.fillRect(13.2, 0, 3.6, 20);
      ctx.fillRect(0, 8.2, 30, 3.6);
    }
  } else if (info.layout === 'nordic') {
    ctx.fillStyle = c1;
    ctx.fillRect(8.5, 0, 5.5, 20);
    ctx.fillRect(0, 7.2, 30, 5.6);
    if (info.colors[2]) {
      ctx.fillStyle = c2;
      ctx.fillRect(9.8, 0, 2.9, 20);
      ctx.fillRect(0, 8.5, 30, 3);
    }
  } else if (info.layout === 'saltire') {
    ctx.strokeStyle = c1;
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(30, 20);
    ctx.moveTo(30, 0);
    ctx.lineTo(0, 20);
    ctx.stroke();
  } else if (info.layout === 'diag') {
    ctx.fillStyle = c0;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(30, 0);
    ctx.lineTo(0, 20);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = c1;
    ctx.beginPath();
    ctx.moveTo(30, 0);
    ctx.lineTo(30, 20);
    ctx.lineTo(0, 20);
    ctx.closePath();
    ctx.fill();

    if (info.colors[2]) {
      ctx.strokeStyle = c2;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-2, 21);
      ctx.lineTo(32, -1);
      ctx.stroke();
    }
  } else if (info.layout === 'tri-h3') {
    ctx.fillStyle = c0;
    ctx.fillRect(0, 0, 30, 6.8);
    ctx.fillStyle = c1;
    ctx.fillRect(0, 6.6, 30, 6.8);
    ctx.fillStyle = c2;
    ctx.fillRect(0, 13.2, 30, 6.8);
    ctx.fillStyle = c3;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(13.5, 10);
    ctx.lineTo(0, 20);
    ctx.closePath();
    ctx.fill();
  } else if (info.layout === 'tri-h2') {
    ctx.fillStyle = c0;
    ctx.fillRect(0, 0, 30, 10);
    ctx.fillStyle = c1;
    ctx.fillRect(0, 10, 30, 10);
    ctx.fillStyle = c2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(13.5, 10);
    ctx.lineTo(0, 20);
    ctx.closePath();
    ctx.fill();
  } else if (info.layout === 'canton-h') {
    for (let row = 0; row < 5; row++) {
      ctx.fillStyle = row % 2 === 0 ? c0 : c1;
      ctx.fillRect(0, row * 4, 30, 4);
    }
    ctx.fillStyle = c2;
    ctx.fillRect(0, 0, 13, 11);
  }

  if (info.emblem) {
    ctx.fillStyle = info.emblemColor ?? '#FFFFFF';
    if (info.emblem === 'circle' || info.emblem === 'sun') {
      ctx.beginPath();
      ctx.arc(15, 10, 3.3, 0, Math.PI * 2);
      ctx.fill();
    } else if (info.emblem === 'diamond') {
      ctx.beginPath();
      ctx.moveTo(15, 3);
      ctx.lineTo(25, 10);
      ctx.lineTo(15, 17);
      ctx.lineTo(5, 10);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#002776';
      ctx.beginPath();
      ctx.arc(15, 10, 2.8, 0, Math.PI * 2);
      ctx.fill();
    } else if (info.emblem === 'stars') {
      [11.5, 15, 18.5].forEach((sx) => {
        ctx.beginPath();
        ctx.arc(sx, 10, 1.2, 0, Math.PI * 2);
        ctx.fill();
      });
    } else {
      ctx.beginPath();
      ctx.arc(15, 10, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();

  ctx.save();
  drawRoundedRectPath(ctx, x, y, w, h, 2.5);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
}

function drawPitchMarkings(
  ctx: CanvasRenderingContext2D,
  px: number,
  py: number,
  pw: number,
  ph: number
) {
  const sx = (v: number) => px + (v / 160) * pw;
  const sy = (v: number) => py + (v / 100) * ph;
  const sw = (v: number) => (v / 160) * pw;
  const sh = (v: number) => (v / 100) * ph;

  ctx.save();
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.65)';
  ctx.fillStyle = 'rgba(248, 250, 252, 0.85)';
  ctx.lineWidth = 2.2;

  ctx.strokeRect(sx(5), sy(5), sw(150), sh(90));

  ctx.lineWidth = 1.9;
  ctx.beginPath();
  ctx.moveTo(sx(80), sy(5));
  ctx.lineTo(sx(80), sy(95));
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(sx(80), sy(50), sw(12), 0, Math.PI * 2);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(sx(80), sy(50), 4.5, 0, Math.PI * 2);
  ctx.fill();

  // Left penalty area
  ctx.strokeRect(sx(5), sy(22), sw(22), sh(56));
  ctx.strokeRect(sx(5), sy(37), sw(7.5), sh(26));
  ctx.strokeRect(sx(2.2), sy(43), sw(2.8), sh(14));
  ctx.beginPath();
  ctx.arc(sx(20), sy(50), 3.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(sx(20), sy(50), sw(12), -0.68, 0.68);
  ctx.stroke();

  // Right penalty area
  ctx.strokeRect(sx(133), sy(22), sw(22), sh(56));
  ctx.strokeRect(sx(147.5), sy(37), sw(7.5), sh(26));
  ctx.strokeRect(sx(155), sy(43), sw(2.8), sh(14));
  ctx.beginPath();
  ctx.arc(sx(140), sy(50), 3.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(sx(140), sy(50), sw(12), Math.PI - 0.68, Math.PI + 0.68);
  ctx.stroke();

  // Corner arcs
  const cr = sw(3);
  ctx.beginPath();
  ctx.arc(sx(5), sy(5), cr, 0, Math.PI / 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(sx(155), sy(5), cr, Math.PI / 2, Math.PI);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(sx(5), sy(95), cr, -Math.PI / 2, 0);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(sx(155), sy(95), cr, Math.PI, Math.PI * 1.5);
  ctx.stroke();

  ctx.restore();
}

interface VisualPlayerCardOptions {
  ctx: CanvasRenderingContext2D;
  card: PlayerCard;
  tagLabel: string;
  effOvr: number;
  fitStatus?: 'exact' | 'close' | 'out';
  cx: number;
  cy: number;
  w: number;
  h: number;
  loadedImg: HTMLImageElement | null;
  showPlayerBadges: boolean;
}

function drawVisualPlayerCard({
  ctx,
  card,
  tagLabel,
  effOvr,
  fitStatus = 'exact',
  cx,
  cy,
  w,
  h,
  loadedImg,
  showPlayerBadges,
}: VisualPlayerCardOptions) {
  const x = cx - w / 2;
  const y = cy - h / 2;
  const palette = TIER_PALETTE[card.tier] ?? TIER_PALETTE.gold;
  const isBenchSize = w >= 165;
  const radius = isBenchSize ? 14 : 12;
  const displayName = card.cardLabel?.trim() || card.name;
  const playerClub = showPlayerBadges ? getClubInfo(card.club) : undefined;
  const playerNation = showPlayerBadges ? getNationalityInfo(card.nationality) : undefined;

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.58)';
  ctx.shadowBlur = isBenchSize ? 20 : 18;
  ctx.shadowOffsetY = 7;
  drawRoundedRectPath(ctx, x, y, w, h, radius);
  ctx.fillStyle = '#0F172A';
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  ctx.save();
  drawRoundedRectPath(ctx, x, y, w, h, radius);
  ctx.clip();

  if (card.displayMode === 'full-card' && loadedImg) {
    const plateH = isBenchSize ? 34 : 30;
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(x, y, w, h);

    const imgBoxH = h - plateH;
    const scale = Math.min(w / loadedImg.width, imgBoxH / loadedImg.height);
    const dw = loadedImg.width * scale;
    const dh = loadedImg.height * scale;
    ctx.drawImage(loadedImg, x + (w - dw) / 2, y + (imgBoxH - dh) / 2, dw, dh);

    ctx.fillStyle = 'rgba(4, 9, 15, 0.9)';
    ctx.fillRect(x, y + h - plateH, w, plateH);

    ctx.direction = 'ltr';
    ctx.font = `700 ${isBenchSize ? 16 : 14}px "IBM Plex Mono", monospace`;
    ctx.fillStyle = '#FCD34D';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(effOvr), x + w - 9, y + h - plateH / 2);

    ctx.font = `700 ${isBenchSize ? 15 : 13}px "Cairo", "IBM Plex Sans Arabic", sans-serif`;
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'left';
    ctx.fillText(truncateText(ctx, displayName, w - 48), x + 9, y + h - plateH / 2);

    if (effOvr !== card.ovr) {
      drawRoundedRectPath(ctx, x + 7, y + 7, 32, 22, 6);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.86)';
      ctx.fill();
      ctx.font = '700 13px "IBM Plex Mono", monospace';
      ctx.fillStyle = '#FCD34D';
      ctx.textAlign = 'center';
      ctx.fillText(String(effOvr), x + 23, y + 18);
    }
  } else {
    const bgGrad = ctx.createLinearGradient(x, y, x, y + h);
    bgGrad.addColorStop(0, palette.top);
    bgGrad.addColorStop(1, palette.bottom);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(x, y, w, h);

    const nameBarH = isBenchSize ? 42 : 36;
    const photoH = h - nameBarH;

    if (loadedImg) {
      const scale = Math.max(w / loadedImg.width, photoH / loadedImg.height);
      const dw = loadedImg.width * scale;
      const dh = loadedImg.height * scale;
      ctx.drawImage(loadedImg, x + (w - dw) / 2, y, dw, dh);
    } else {
      const jScale = w / 104;
      ctx.save();
      ctx.translate(x + w / 2, y + photoH / 2 + 4);
      ctx.scale(jScale, jScale);
      ctx.beginPath();
      ctx.moveTo(-20, -24);
      ctx.lineTo(-10, -28);
      ctx.quadraticCurveTo(0, -23, 10, -28);
      ctx.lineTo(20, -24);
      ctx.lineTo(31, -11);
      ctx.lineTo(24, -2);
      ctx.lineTo(17, -7);
      ctx.lineTo(17, 28);
      ctx.lineTo(-17, 28);
      ctx.lineTo(-17, -7);
      ctx.lineTo(-24, -2);
      ctx.lineTo(-31, -11);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.38)';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      ctx.font = '700 15px "IBM Plex Mono", monospace';
      ctx.fillStyle = palette.accent;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(effOvr), 0, 5);
      ctx.restore();
    }

    const scrim = ctx.createLinearGradient(x, y, x, y + photoH);
    scrim.addColorStop(0, 'rgba(0,0,0,0.28)');
    scrim.addColorStop(0.55, 'rgba(0,0,0,0.08)');
    scrim.addColorStop(1, 'rgba(0,0,0,0.78)');
    ctx.fillStyle = scrim;
    ctx.fillRect(x, y, w, photoH);

    // Top-left OVR & POS badge
    const badgeW = isBenchSize ? 40 : 34;
    const badgeH = isBenchSize ? 42 : 36;
    drawRoundedRectPath(ctx, x + 7, y + 7, badgeW, badgeH, 7);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.58)';
    ctx.fill();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 ${isBenchSize ? 18 : 16}px "IBM Plex Mono", monospace`;
    ctx.fillStyle = palette.accent;
    ctx.fillText(String(effOvr), x + 7 + badgeW / 2, y + 7 + (isBenchSize ? 15 : 13));

    ctx.font = `700 ${isBenchSize ? 11 : 10}px "IBM Plex Mono", monospace`;
    ctx.fillStyle = palette.text;
    ctx.fillText(card.position, x + 7 + badgeW / 2, y + 7 + (isBenchSize ? 32 : 27));

    // Top-right player club crest & nation flag badges
    if (showPlayerBadges && (playerClub || playerNation)) {
      const crestSz = isBenchSize ? 26 : 22;
      const rightPad = 7;
      let cursorY = y + 7;
      if (playerClub) {
        drawRoundedRectPath(
          ctx,
          x + w - rightPad - crestSz - 2,
          cursorY - 1,
          crestSz + 4,
          crestSz + 4,
          6
        );
        ctx.fillStyle = 'rgba(4, 9, 15, 0.58)';
        ctx.fill();
        drawClubCrestOnCanvas(ctx, {
          x: x + w - rightPad - crestSz,
          y: cursorY + 1,
          size: crestSz,
          clubInfo: playerClub,
        });
        cursorY += crestSz + 6;
      }
      if (playerNation) {
        const fw = isBenchSize ? 24 : 20;
        const fh = isBenchSize ? 16 : 13.5;
        drawMiniNationFlagOnCanvas(
          ctx,
          x + w - rightPad - fw - 1,
          cursorY,
          fw,
          fh,
          playerNation
        );
      }
    }

    // Bottom name plate
    ctx.fillStyle = 'rgba(0, 0, 0, 0.78)';
    ctx.fillRect(x, y + photoH, w, nameBarH);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.fillRect(x, y + photoH, w, 1);

    ctx.font = `700 ${isBenchSize ? 15 : 14}px "Cairo", "IBM Plex Sans Arabic", sans-serif`;
    ctx.fillStyle = palette.text;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(truncateText(ctx, displayName, w - 14), x + w / 2, y + photoH + nameBarH / 2);
  }
  ctx.restore();

  // Outer card ring
  drawRoundedRectPath(ctx, x, y, w, h, radius);
  ctx.lineWidth = fitStatus === 'exact' ? 2 : 2.8;
  ctx.strokeStyle =
    fitStatus === 'out'
      ? 'rgba(244, 63, 94, 0.92)'
      : fitStatus === 'close'
      ? 'rgba(251, 191, 36, 0.88)'
      : palette.border;
  ctx.stroke();

  // Role / Sub tag underneath card
  if (tagLabel) {
    const tagW = isBenchSize ? 72 : 56;
    const tagH = isBenchSize ? 22 : 21;
    const tagY = y + h + 5;
    drawRoundedRectPath(ctx, cx - tagW / 2, tagY, tagW, tagH, 6);
    ctx.fillStyle = 'rgba(4, 10, 16, 0.88)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.font = `700 ${isBenchSize ? 12 : 11}px "IBM Plex Mono", monospace`;
    ctx.fillStyle = '#E2E8F0';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(tagLabel, cx, tagY + tagH / 2 + 0.5);
  }

  ctx.restore();
}

interface ThemePalette {
  bgTop: string;
  bgMid: string;
  bgBot: string;
  headerBg: string;
  tileBg: string;
  primaryAccent: string;
  secondaryAccent: string;
  highlightText: string;
  pitchTop: string;
  pitchStripeEven: string;
  pitchStripeOdd: string;
  pitchBorder: string;
}

function resolveThemePalette(
  theme: SquadExportTheme,
  squadAccent: string,
  clubInfo?: ClubInfo | null
): ThemePalette {
  const clubPrimary = clubInfo?.primary ?? squadAccent;
  const clubSecondary = clubInfo?.secondary ?? '#0F172A';
  const clubHighlight = clubInfo?.accent ?? '#FDE047';

  switch (theme) {
    case 'champions-gold':
      return {
        bgTop: '#0B0A08',
        bgMid: '#16120B',
        bgBot: '#090806',
        headerBg: '#19150E',
        tileBg: '#0E0C08',
        primaryAccent: '#F59E0B',
        secondaryAccent: '#FDE68A',
        highlightText: '#FCD34D',
        pitchTop: '#0A291C',
        pitchStripeEven: 'rgba(217, 179, 86, 0.08)',
        pitchStripeOdd: 'rgba(5, 36, 25, 0.36)',
        pitchBorder: 'rgba(245, 158, 11, 0.35)',
      };
    case 'emerald-pitch':
      return {
        bgTop: '#05140E',
        bgMid: '#092218',
        bgBot: '#04100B',
        headerBg: '#0D261C',
        tileBg: '#06150F',
        primaryAccent: '#10B981',
        secondaryAccent: '#34D399',
        highlightText: '#6EE7B7',
        pitchTop: '#0B3523',
        pitchStripeEven: 'rgba(16, 185, 129, 0.14)',
        pitchStripeOdd: 'rgba(4, 52, 38, 0.34)',
        pitchBorder: 'rgba(52, 211, 153, 0.32)',
      };
    case 'stadium-night':
      return {
        bgTop: '#070D14',
        bgMid: '#0C141E',
        bgBot: '#070D14',
        headerBg: '#131B24',
        tileBg: '#0B1117',
        primaryAccent: squadAccent,
        secondaryAccent: '#38BDF8',
        highlightText: '#34D399',
        pitchTop: '#0A2B1D',
        pitchStripeEven: 'rgba(16, 185, 129, 0.11)',
        pitchStripeOdd: 'rgba(4, 52, 38, 0.34)',
        pitchBorder: 'rgba(255, 255, 255, 0.18)',
      };
    case 'club-colors':
    default:
      return {
        bgTop: '#070C12',
        bgMid: '#0E1520',
        bgBot: '#070B11',
        headerBg: '#121A24',
        tileBg: '#0A1018',
        primaryAccent: clubPrimary,
        secondaryAccent: clubSecondary,
        highlightText: clubHighlight,
        pitchTop: '#0A2B1D',
        pitchStripeEven: 'rgba(16, 185, 129, 0.11)',
        pitchStripeOdd: 'rgba(4, 52, 38, 0.34)',
        pitchBorder: `${clubPrimary}66`,
      };
  }
}

export async function renderSquadToImageDataUrl({
  squad,
  cardsById,
  lang,
  includeBench = true,
  showPlayerBadges = true,
  branding,
  format = 'png',
}: SquadExportOptions): Promise<SquadExportResult> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed if font readiness rejects
    }
  }

  const isAr = lang === 'ar';
  const formation = getFormationDef(squad.formation);
  const metrics = calculateSquadMetrics(squad, cardsById);
  const squadAccent = squad.accentColor || '#10B981';

  const resolvedClubInfo = branding?.clubName?.trim()
    ? getClubInfo(branding.clubName)
    : findExactClubInfo(squad.name);
  const theme: SquadExportTheme = branding?.theme ?? 'club-colors';
  const palette = resolveThemePalette(theme, squadAccent, resolvedClubInfo);

  const brandTitle = (branding?.brandTitle || 'Amr Stadium').trim();
  const squadName = squad.name.trim() || (isAr ? 'تشكيلة الفريق' : 'Squad Lineup');
  const clubSubtitle = branding?.subtitle?.trim() || '';
  const fallbackMonogram =
    branding?.monogram?.trim() || deriveClubMonogram(resolvedClubInfo?.name || squadName);

  // Preload custom club logo + player images safely
  const uniqueUrls = new Set<string>();
  if (branding?.customLogoDataUrl) {
    uniqueUrls.add(branding.customLogoDataUrl);
  }
  squad.starters.forEach((id) => {
    const url = id ? cardsById.get(id)?.imageUrl : undefined;
    if (url) uniqueUrls.add(url);
  });
  if (includeBench) {
    squad.bench.forEach((id) => {
      const url = id ? cardsById.get(id)?.imageUrl : undefined;
      if (url) uniqueUrls.add(url);
    });
  }

  const loadedImageMap = new Map<string, HTMLImageElement | null>();
  await Promise.all(
    Array.from(uniqueUrls).map(async (url) => {
      const img = await loadImageSafely(url);
      loadedImageMap.set(url, img);
    })
  );

  const customLogoImg = branding?.customLogoDataUrl
    ? loadedImageMap.get(branding.customLogoDataUrl) ?? null
    : null;

  const width = 1600;
  const height = includeBench ? 1568 : 1214;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context unavailable');
  }

  // 1. Canvas Backdrop
  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, palette.bgTop);
  bg.addColorStop(0.5, palette.bgMid);
  bg.addColorStop(1, palette.bgBot);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Club stadium radial glow
  const glow = ctx.createRadialGradient(
    isAr ? width - 220 : 220,
    90,
    30,
    width / 2,
    180,
    880
  );
  glow.addColorStop(0, `${palette.primaryAccent}38`);
  glow.addColorStop(0.55, `${palette.secondaryAccent}14`);
  glow.addColorStop(1, 'transparent');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, 580);

  // 2. Club-Branded Broadcast Header Card
  const padX = 32;
  const headerY = 24;
  const headerW = width - padX * 2; // 1536
  const headerH = 148;

  drawRoundedRectPath(ctx, padX, headerY, headerW, headerH, 22);
  ctx.fillStyle = palette.headerBg;
  ctx.fill();

  // Subtle diagonal club identity ribbons inside header
  ctx.save();
  drawRoundedRectPath(ctx, padX, headerY, headerW, headerH, 22);
  ctx.clip();

  ctx.globalAlpha = 0.14;
  ctx.fillStyle = palette.primaryAccent;
  for (let i = -2; i < 4; i++) {
    const rx = isAr ? padX + headerW - 220 + i * 56 : padX + 40 + i * 56;
    ctx.beginPath();
    ctx.moveTo(rx, headerY);
    ctx.lineTo(rx + 26, headerY);
    ctx.lineTo(rx - 44, headerY + headerH);
    ctx.lineTo(rx - 70, headerY + headerH);
    ctx.closePath();
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Dual club color edge bar
  const edgeX = isAr ? padX + headerW - 10 : padX;
  ctx.fillStyle = palette.primaryAccent;
  ctx.fillRect(edgeX, headerY, 10, headerH * 0.68);
  ctx.fillStyle = palette.secondaryAccent;
  ctx.fillRect(edgeX, headerY + headerH * 0.68, 10, headerH * 0.32);
  ctx.restore();

  drawRoundedRectPath(ctx, padX, headerY, headerW, headerH, 22);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Prominent Club Crest Emblem
  const crestSize = 86;
  const crestX = isAr ? padX + headerW - 34 - crestSize : padX + 34;
  const crestY = headerY + (headerH - crestSize) / 2;

  drawClubCrestOnCanvas(ctx, {
    x: crestX,
    y: crestY,
    size: crestSize,
    clubInfo: resolvedClubInfo,
    customLogoImg,
    fallbackPrimary: squadAccent,
    fallbackSecondary: '#0F172A',
    fallbackAccent: palette.highlightText,
    fallbackCode: fallbackMonogram,
  });

  // Brand + Club Squad Identity Copy
  const textAnchorX = isAr ? crestX - 24 : crestX + crestSize + 24;
  const maxTextW = 660;
  ctx.textBaseline = 'middle';
  ctx.textAlign = isAr ? 'right' : 'left';

  // Brand / Club Overline
  ctx.direction = isAr ? 'rtl' : 'ltr';
  ctx.font = '800 15px "Cairo", "IBM Plex Sans Arabic", sans-serif';
  ctx.fillStyle = palette.highlightText;
  const clubOverline = resolvedClubInfo
    ? `${brandTitle.toUpperCase()}  ·  ${resolvedClubInfo.name}`
    : brandTitle.toUpperCase();
  ctx.fillText(truncateText(ctx, clubOverline, maxTextW), textAnchorX, headerY + 38);

  // Squad / Club Title
  ctx.font = '800 36px "Cairo", "IBM Plex Sans Arabic", sans-serif';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(truncateText(ctx, squadName, maxTextW), textAnchorX, headerY + 78);

  // Formation · Tactical Style · Optional Club Subtitle
  const formationName = isAr ? formation.nameAr : FORMATION_EN[formation.id].nameEn;
  const styleLabel = isAr
    ? TACTICAL_STYLE_INFO[squad.tacticalStyle].labelAr
    : TACTICAL_STYLE_EN[squad.tacticalStyle].labelEn;
  const metaLine = clubSubtitle
    ? `${formationName}  ·  ${styleLabel}  ·  ${clubSubtitle}`
    : `${formationName}  ·  ${styleLabel}`;

  ctx.font = '600 15px "Cairo", "IBM Plex Sans Arabic", sans-serif';
  ctx.fillStyle = '#CBD5E1';
  ctx.fillText(truncateText(ctx, metaLine, maxTextW), textAnchorX, headerY + 116);

  // Metric Tiles (5 tiles on trailing side of header)
  const metricDefs = [
    { label: isAr ? 'التقييم' : 'OVR', val: String(metrics.ovr), color: '#FCD34D' },
    { label: isAr ? 'الهجوم' : 'ATT', val: String(metrics.att), color: '#FFFFFF' },
    { label: isAr ? 'الوسط' : 'MID', val: String(metrics.mid), color: '#FFFFFF' },
    { label: isAr ? 'الدفاع' : 'DEF', val: String(metrics.def), color: '#FFFFFF' },
    { label: isAr ? 'التناغم' : 'CHEM', val: `${metrics.chemistry}%`, color: '#34D399' },
  ];
  const tileW = 104;
  const tileH = 92;
  const tileGap = 12;
  const groupW = metricDefs.length * tileW + (metricDefs.length - 1) * tileGap;
  const groupStartX = isAr ? padX + 26 : padX + headerW - 26 - groupW;
  const tileY = headerY + (headerH - tileH) / 2;

  metricDefs.forEach((m, idx) => {
    const tx = groupStartX + idx * (tileW + tileGap);
    drawRoundedRectPath(ctx, tx, tileY, tileW, tileH, 14);
    ctx.fillStyle = palette.tileBg;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.direction = isAr ? 'rtl' : 'ltr';
    ctx.font = '600 13px "Cairo", "IBM Plex Sans Arabic", sans-serif';
    ctx.fillStyle = '#94A3B8';
    ctx.textAlign = 'center';
    ctx.fillText(m.label, tx + tileW / 2, tileY + 26);

    ctx.direction = 'ltr';
    ctx.font = '800 28px "IBM Plex Mono", monospace';
    ctx.fillStyle = m.color;
    ctx.fillText(m.val, tx + tileW / 2, tileY + 62);
  });

  // 3. Tactical Pitch Surface (16:10 Horizontal)
  const pitchX = padX;
  const pitchY = headerY + headerH + 20; // 192
  const pitchW = width - padX * 2; // 1536
  const pitchH = 960;

  ctx.save();
  drawRoundedRectPath(ctx, pitchX, pitchY, pitchW, pitchH, 24);
  ctx.clip();

  ctx.fillStyle = palette.pitchTop;
  ctx.fillRect(pitchX, pitchY, pitchW, pitchH);

  const stripeCount = 10;
  const stripeW = pitchW / stripeCount;
  for (let i = 0; i < stripeCount; i++) {
    ctx.fillStyle = i % 2 === 0 ? palette.pitchStripeEven : palette.pitchStripeOdd;
    ctx.fillRect(pitchX + i * stripeW, pitchY, stripeW, pitchH);
  }

  const pitchGlow = ctx.createRadialGradient(
    pitchX + pitchW / 2,
    pitchY + pitchH / 2,
    120,
    pitchX + pitchW / 2,
    pitchY + pitchH / 2,
    pitchW * 0.62
  );
  pitchGlow.addColorStop(0, 'rgba(16, 185, 129, 0.08)');
  pitchGlow.addColorStop(0.65, 'rgba(7, 32, 21, 0.25)');
  pitchGlow.addColorStop(1, 'rgba(4, 18, 12, 0.72)');
  ctx.fillStyle = pitchGlow;
  ctx.fillRect(pitchX, pitchY, pitchW, pitchH);

  drawPitchMarkings(ctx, pitchX, pitchY, pitchW, pitchH);

  const starterW = 138;
  const starterH = 186;

  formation.slots.forEach((slot, idx) => {
    const horizX = 100 - slot.y;
    const horizY = slot.x;
    const rawCx = pitchX + (horizX / 100) * pitchW;
    const rawCy = pitchY + (horizY / 100) * pitchH;
    const cx = Math.min(
      Math.max(rawCx, pitchX + starterW / 2 + 14),
      pitchX + pitchW - starterW / 2 - 14
    );
    const cy = Math.min(
      Math.max(rawCy, pitchY + starterH / 2 + 10),
      pitchY + pitchH - starterH / 2 - 32
    );

    const cardId = squad.starters[idx];
    const card = cardId ? cardsById.get(cardId) : undefined;

    if (card) {
      const effOvr = getEffectiveOvr(card, slot.role);
      const fit = getPositionFit(card.position, slot.role);
      const loadedImg = card.imageUrl ? loadedImageMap.get(card.imageUrl) ?? null : null;
      drawVisualPlayerCard({
        ctx,
        card,
        tagLabel: slot.label,
        effOvr,
        fitStatus: fit,
        cx,
        cy,
        w: starterW,
        h: starterH,
        loadedImg,
        showPlayerBadges,
      });
    } else {
      ctx.save();
      drawRoundedRectPath(ctx, cx - starterW / 2, cy - starterH / 2, starterW, starterH, 12);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
      ctx.fill();
      ctx.setLineDash([7, 5]);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.34)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.font = '700 22px "IBM Plex Mono", monospace';
      ctx.fillStyle = 'rgba(203, 213, 225, 0.8)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(slot.label, cx, cy);
      ctx.restore();
    }
  });

  ctx.restore();

  drawRoundedRectPath(ctx, pitchX, pitchY, pitchW, pitchH, 24);
  ctx.strokeStyle = palette.pitchBorder;
  ctx.lineWidth = 2;
  ctx.stroke();

  // 4. Optional Substitutes Bench Bar
  let footerY = pitchY + pitchH + 28;
  if (includeBench) {
    const benchY = pitchY + pitchH + 20;
    const benchH = 344;
    drawRoundedRectPath(ctx, padX, benchY, pitchW, benchH, 22);
    ctx.fillStyle = palette.headerBg;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const benchFilled = (squad.bench ?? []).filter((id) => id && cardsById.has(id)).length;
    ctx.direction = isAr ? 'rtl' : 'ltr';
    ctx.font = '800 18px "Cairo", "IBM Plex Sans Arabic", sans-serif';
    ctx.fillStyle = '#E2E8F0';
    ctx.textAlign = isAr ? 'right' : 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      isAr
        ? `دكة البدلاء (${benchFilled}/7)`
        : `Substitutes Bench (${benchFilled}/7)`,
      isAr ? padX + pitchW - 24 : padX + 24,
      benchY + 28
    );

    const innerPad = 24;
    const subGap = 31;
    const subCardW = (pitchW - innerPad * 2 - subGap * 6) / 7;
    const subCardH = 248;
    const subY = benchY + 50;

    for (let bIdx = 0; bIdx < 7; bIdx++) {
      const visualIdx = isAr ? 6 - bIdx : bIdx;
      const sx = padX + innerPad + visualIdx * (subCardW + subGap);
      const cardId = squad.bench?.[bIdx];
      const card = cardId ? cardsById.get(cardId) : undefined;
      const subTag = isAr ? `بديل ${bIdx + 1}` : `SUB ${bIdx + 1}`;

      if (card) {
        const loadedImg = card.imageUrl ? loadedImageMap.get(card.imageUrl) ?? null : null;
        drawVisualPlayerCard({
          ctx,
          card,
          tagLabel: subTag,
          effOvr: card.ovr,
          fitStatus: 'exact',
          cx: sx + subCardW / 2,
          cy: subY + subCardH / 2,
          w: subCardW,
          h: subCardH,
          loadedImg,
          showPlayerBadges,
        });
      } else {
        drawRoundedRectPath(ctx, sx, subY, subCardW, subCardH, 14);
        ctx.fillStyle = 'rgba(11, 17, 23, 0.58)';
        ctx.fill();
        ctx.setLineDash([6, 5]);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.direction = isAr ? 'rtl' : 'ltr';
        ctx.font = '700 15px "Cairo", "IBM Plex Sans Arabic", sans-serif';
        ctx.fillStyle = '#64748B';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(subTag, sx + subCardW / 2, subY + subCardH / 2);
      }
    }

    footerY = benchY + benchH + 24;
  }

  // 5. Club-Branded Footer Strip
  const dateText = new Date().toLocaleDateString(isAr ? 'ar-EG' : 'en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });

  const miniSize = 22;
  const miniX = isAr ? width - padX - miniSize : padX;
  drawClubCrestOnCanvas(ctx, {
    x: miniX,
    y: footerY - miniSize / 2,
    size: miniSize,
    clubInfo: resolvedClubInfo,
    customLogoImg,
    fallbackPrimary: squadAccent,
    fallbackSecondary: '#0F172A',
    fallbackAccent: palette.highlightText,
    fallbackCode: fallbackMonogram,
  });

  ctx.direction = isAr ? 'rtl' : 'ltr';
  ctx.font = '600 14px "Cairo", "IBM Plex Sans Arabic", sans-serif';
  ctx.fillStyle = '#94A3B8';
  ctx.textAlign = isAr ? 'right' : 'left';
  ctx.textBaseline = 'middle';
  const footerSummary = isAr
    ? `${brandTitle} · ${squadName} · ${metrics.filledCount}/11 أساسي`
    : `${brandTitle} · ${squadName} · ${metrics.filledCount}/11 Starters`;
  ctx.fillText(
    truncateText(ctx, footerSummary, 900),
    isAr ? width - padX - miniSize - 10 : padX + miniSize + 10,
    footerY
  );

  ctx.textAlign = isAr ? 'left' : 'right';
  ctx.fillStyle = '#64748B';
  ctx.fillText(dateText, isAr ? padX : width - padX, footerY);

  const mimeType = format === 'jpeg' ? 'image/jpeg' : 'image/png';
  const dataUrl =
    format === 'jpeg'
      ? canvas.toDataURL('image/jpeg', 0.94)
      : canvas.toDataURL('image/png');

  return { dataUrl, width, height, mimeType };
}

export async function renderSquadToPngDataUrl(
  options: SquadExportOptions
): Promise<string> {
  const result = await renderSquadToImageDataUrl({ ...options, format: 'png' });
  return result.dataUrl;
}
