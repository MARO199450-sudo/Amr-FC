import React, { useEffect, useState } from 'react';
import { getCardStatFields } from '../data/formations';
import { CardTier, PlayerCard } from '../types/fifa';
import { useLanguage } from '../utils/i18n';
import { ClubBadge } from './ClubBadge';
import { NationFlag } from './NationFlag';

interface FifaCardViewProps {
  card: PlayerCard;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  effectiveOvr?: number;
  fitStatus?: 'exact' | 'close' | 'out';
  selected?: boolean;
  onClick?: () => void;
  className?: string;
}

const TIER_STYLES: Record<
  CardTier,
  {
    bg: string;
    border: string;
    accent: string;
    text: string;
    subtext: string;
    divider: string;
  }
> = {
  gold: {
    bg: 'bg-gradient-to-b from-[#3E3117] via-[#282011] to-[#15120B]',
    border: 'border-[#D4AF37]/60',
    accent: 'text-[#FDE047]',
    text: 'text-[#FEF3C7]',
    subtext: 'text-[#D6C17A]',
    divider: 'bg-[#D4AF37]/30',
  },
  totw: {
    bg: 'bg-gradient-to-b from-[#2A2A2E] via-[#18181B] to-[#0D0D10]',
    border: 'border-[#F59E0B]/70',
    accent: 'text-[#FBBF24]',
    text: 'text-amber-50',
    subtext: 'text-amber-200/70',
    divider: 'bg-amber-400/30',
  },
  icon: {
    bg: 'bg-gradient-to-b from-[#EAE3D2] via-[#CFC3A8] to-[#9E8E6E]',
    border: 'border-[#FFFDF7]/80',
    accent: 'text-[#292114]',
    text: 'text-[#1E180E]',
    subtext: 'text-[#4A3D28]',
    divider: 'bg-[#4A3D28]/25',
  },
  toty: {
    bg: 'bg-gradient-to-b from-[#173068] via-[#0F1E42] to-[#081026]',
    border: 'border-[#60A5FA]/75',
    accent: 'text-[#FACC15]',
    text: 'text-slate-50',
    subtext: 'text-blue-200/80',
    divider: 'bg-blue-400/35',
  },
  silver: {
    bg: 'bg-gradient-to-b from-[#64748B] via-[#334155] to-[#1E293B]',
    border: 'border-[#CBD5E1]/75',
    accent: 'text-[#F1F5F9]',
    text: 'text-slate-50',
    subtext: 'text-slate-300',
    divider: 'bg-slate-300/30',
  },
  bronze: {
    bg: 'bg-gradient-to-b from-[#7C4A2D] via-[#4E2D1A] to-[#26150B]',
    border: 'border-[#CD7F32]/75',
    accent: 'text-[#FDBA74]',
    text: 'text-orange-50',
    subtext: 'text-orange-200/80',
    divider: 'bg-orange-400/30',
  },
  hero: {
    bg: 'bg-gradient-to-b from-[#3B1845] via-[#210E28] to-[#110714]',
    border: 'border-[#C084FC]/65',
    accent: 'text-[#E9D5FF]',
    text: 'text-purple-50',
    subtext: 'text-purple-200/75',
    divider: 'bg-purple-400/30',
  },
};

function JerseyFallbackSvg({ ovr, pos }: { ovr: number; pos: string }) {
  return (
    <div className="w-full h-full flex flex-col items-center justify-center relative select-none">
      <svg
        viewBox="0 0 120 120"
        className="w-3/4 h-3/4 opacity-85 drop-shadow-md"
        aria-hidden="true"
      >
        <path
          d="M32 24 L46 18 C52 24 68 24 74 18 L88 24 L106 42 L94 56 L84 48 L84 102 L36 102 L36 48 L26 56 L14 42 Z"
          fill="currentColor"
          fillOpacity="0.16"
          stroke="currentColor"
          strokeOpacity="0.45"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
        <text
          x="60"
          y="69"
          textAnchor="middle"
          fill="currentColor"
          fillOpacity="0.7"
          fontSize="22"
          fontWeight="700"
          fontFamily="IBM Plex Mono, monospace"
        >
          {ovr}
        </text>
        <text
          x="60"
          y="86"
          textAnchor="middle"
          fill="currentColor"
          fillOpacity="0.45"
          fontSize="10"
          fontWeight="600"
          fontFamily="IBM Plex Mono, monospace"
        >
          {pos}
        </text>
      </svg>
    </div>
  );
}

export const FifaCardView: React.FC<FifaCardViewProps> = ({
  card,
  size = 'md',
  effectiveOvr,
  fitStatus,
  selected = false,
  onClick,
  className = '',
}) => {
  const { t } = useLanguage();
  const [imgFailed, setImgFailed] = useState(false);
  useEffect(() => {
    setImgFailed(false);
  }, [card.imageUrl]);
  const style = TIER_STYLES[card.tier] ?? TIER_STYLES.gold;
  const shownOvr = effectiveOvr ?? card.ovr;

  const sizeClasses = {
    xs: 'w-[76px] h-[104px] rounded-lg',
    sm: 'w-[104px] h-[144px] rounded-xl',
    md: 'w-[164px] h-[232px] rounded-xl',
    lg: 'w-[208px] h-[292px] rounded-2xl',
  }[size];

  const fitRing =
    fitStatus === 'out'
      ? 'ring-2 ring-rose-500/80'
      : fitStatus === 'close'
      ? 'ring-2 ring-amber-400/75'
      : selected
      ? 'ring-2 ring-emerald-400'
      : '';

  // Full uploaded FIFA card image mode
  if (card.displayMode === 'full-card' && card.imageUrl && !imgFailed) {
    return (
      <div
        onClick={onClick}
        role={onClick ? 'button' : undefined}
        tabIndex={onClick ? 0 : undefined}
        onKeyDown={(e) => {
          if (onClick && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            onClick();
          }
        }}
        className={`fifa-card-shield relative overflow-hidden select-none transition-transform duration-150 ${sizeClasses} ${fitRing} ${
          onClick ? 'cursor-pointer hover:-translate-y-0.5 hover:scale-[1.02] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400' : ''
        } ${className}`}
      >
        <img
          src={card.imageUrl}
          alt={card.name}
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="fifa-card-img w-full h-full object-contain drop-shadow-[0_6px_14px_rgba(0,0,0,0.45)] transition-[filter] duration-150"
        />
        {size === 'xs' && (
          <div className="absolute inset-x-0 bottom-0 bg-black/85 backdrop-blur-xs border-t border-white/10 px-1 py-0.5 flex items-center justify-between text-[10px] font-mono tabular-nums text-white">
            <span className="truncate max-w-[46px] font-sans font-semibold">{card.name}</span>
            <span className="text-amber-300 font-bold">{shownOvr}</span>
          </div>
        )}
        {effectiveOvr !== undefined && effectiveOvr !== card.ovr && (
          <div
            title={t('التقييم الفعلي حسب المركز', 'Effective OVR by position')}
            className="absolute top-1 left-1 bg-black/85 border border-amber-400/40 shadow-sm text-amber-300 text-[10px] font-mono font-bold tabular-nums px-1.5 py-0.5 rounded"
          >
            {effectiveOvr}
          </div>
        )}
      </div>
    );
  }

  // Framed FIFA Shield Card mode (works with uploaded player photo OR clean jersey fallback)
  const isCompact = size === 'xs';
  const isSmall = size === 'sm';

  return (
    <div
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={(e) => {
        if (onClick && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          onClick();
        }
      }}
      className={`fifa-card-shield relative overflow-hidden border shadow-[0_6px_18px_rgba(0,0,0,0.4)] select-none flex flex-col justify-between transition-transform duration-150 ${
        style.bg
      } ${style.border} ${sizeClasses} ${fitRing} ${
        onClick ? 'cursor-pointer hover:-translate-y-0.5 hover:scale-[1.02] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400' : ''
      } ${className}`}
    >
      {/* Top OVR + Position + Portrait Area */}
      <div className="relative flex-1 overflow-hidden">
        {card.imageUrl && !imgFailed ? (
          <img
            src={card.imageUrl}
            alt={card.name}
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="fifa-card-img w-full h-full object-cover object-top transition-[filter] duration-150"
          />
        ) : (
          <div className={`w-full h-full ${style.accent}`}>
            <JerseyFallbackSvg ovr={shownOvr} pos={card.position} />
          </div>
        )}

        {/* Bottom-only scrim so player portrait stays bright and sharp */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent pointer-events-none" />

        {/* Top-Right (RTL start) Rating & Position */}
        <div
          dir="ltr"
          className={`absolute top-1.5 left-1.5 flex flex-col items-center leading-none bg-black/65 border border-white/15 shadow-sm backdrop-blur-xs rounded px-1.5 py-1 ${style.accent}`}
        >
          <span
            className={`font-mono font-bold tabular-nums ${
              isCompact ? 'text-[12px]' : isSmall ? 'text-sm' : 'text-lg'
            }`}
          >
            {shownOvr}
          </span>
          <span
            className={`font-mono font-semibold uppercase tracking-tight ${
              isCompact ? 'text-[8px]' : 'text-[10px]'
            } ${style.text}`}
          >
            {card.position}
          </span>
        </div>

        {/* Fit indicator if out of position */}
        {fitStatus === 'out' && (
          <span className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-rose-600 text-white text-[9px] font-bold flex items-center justify-center">
            !
          </span>
        )}
      </div>

      {/* Bottom Name & Stats Plate */}
      <div
        className={`relative px-1.5 ${
          isCompact ? 'py-1' : isSmall ? 'py-1.5' : 'py-2 px-2.5'
        } bg-black/60 border-t border-white/10`}
      >
        <div
          className={`text-center font-display font-bold truncate ${style.text} ${
            isCompact ? 'text-[10px]' : isSmall ? 'text-[11px]' : 'text-sm'
          }`}
        >
          {card.name}
        </div>
        {!isCompact && !isSmall && (card.nationality || card.club) && (
          <div className={`flex items-center justify-center gap-1 text-[10px] mt-0.5 ${style.subtext}`}>
            {card.nationality && (
              <span className="inline-flex items-center gap-1 min-w-0">
                <NationFlag nation={card.nationality} size="xs" />
                <span className="truncate">{card.nationality}</span>
              </span>
            )}
            {card.nationality && card.club && (
              <span aria-hidden="true" className="shrink-0">·</span>
            )}
            {card.club && (
              <span className="inline-flex items-center gap-1 min-w-0">
                <ClubBadge club={card.club} size="xs" />
                <span className="truncate">{card.club}</span>
              </span>
            )}
          </div>
        )}

        {!isCompact && !isSmall && (
          <>
            <div className={`h-px my-1.5 ${style.divider}`} />
            <div
              dir="ltr"
              className={`grid grid-cols-3 gap-x-1.5 gap-y-0.5 text-[10px] font-mono tabular-nums ${style.subtext}`}
            >
              {getCardStatFields(card.position).map(({ key, short }) => (
                <div key={key} className="flex justify-between">
                  <span>{short}</span>
                  <span className={`font-bold ${style.text}`}>{card.stats[key]}</span>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
