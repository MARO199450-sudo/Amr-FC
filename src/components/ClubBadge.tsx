import React, { useId } from 'react';
import { getClubInfo } from '../data/clubs';

interface ClubBadgeProps {
  club?: string | null;
  size?: 'xs' | 'sm' | 'md';
  className?: string;
}

const SIZE_MAP = {
  xs: { px: 14, font: 8.5 },
  sm: { px: 18, font: 9 },
  md: { px: 22, font: 10 },
};

export const ClubBadge: React.FC<ClubBadgeProps> = ({
  club,
  size = 'sm',
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');
  const info = getClubInfo(club);
  if (!info) return null;

  const { px, font } = SIZE_MAP[size];
  const clipId = `club-clip-${uid}`;
  const borderColor = info.accent ?? '#CBD5E1';
  const shape = info.shape ?? 'shield';

  const shapePath =
    shape === 'circle'
      ? 'M16,2 A14,14 0 1,1 15.99,2 Z'
      : shape === 'diamond'
      ? 'M16,2 L30,16 L16,30 L2,16 Z'
      : 'M4,4 L28,4 L28,16 C28,23.5 22.5,28.5 16,30.5 C9.5,28.5 4,23.5 4,16 Z';

  return (
    <svg
      width={px}
      height={px}
      viewBox="0 0 32 32"
      aria-hidden="true"
      className={`shrink-0 drop-shadow-xs ${className}`}
    >
      <defs>
        <clipPath id={clipId}>
          <path d={shapePath} />
        </clipPath>
      </defs>

      <g clipPath={`url(#${clipId})`}>
        <rect x="0" y="0" width="32" height="32" fill={info.primary} />

        {info.pattern === 'stripes' && (
          <>
            <rect x="4" y="0" width="5" height="32" fill={info.secondary} />
            <rect x="13.5" y="0" width="5" height="32" fill={info.secondary} />
            <rect x="23" y="0" width="5" height="32" fill={info.secondary} />
          </>
        )}

        {info.pattern === 'hoops' && (
          <>
            <rect x="0" y="6" width="32" height="5" fill={info.secondary} />
            <rect x="0" y="16" width="32" height="5" fill={info.secondary} />
            <rect x="0" y="25" width="32" height="4" fill={info.secondary} />
          </>
        )}

        {info.pattern === 'half' && (
          <rect x="16" y="0" width="16" height="32" fill={info.secondary} />
        )}

        {info.pattern === 'center-stripe' && (
          <rect x="11" y="0" width="10" height="32" fill={info.secondary} />
        )}

        {info.pattern === 'sash' && (
          <polygon points="-2,26 26,-2 34,6 6,34" fill={info.secondary} />
        )}

        {info.pattern === 'cross' && (
          <>
            <rect x="12.5" y="0" width="7" height="32" fill={info.secondary} />
            <rect x="0" y="12.5" width="32" height="7" fill={info.secondary} />
          </>
        )}

        {/* Center monogram band for legibility at small sizes */}
        <rect x="0" y="10.5" width="32" height="11" fill="rgba(7, 11, 18, 0.72)" />
        <text
          x="16"
          y="19"
          textAnchor="middle"
          fill="#FFFFFF"
          fontSize={info.code.length > 3 ? font - 1.5 : font}
          fontWeight="800"
          fontFamily="IBM Plex Mono, system-ui, sans-serif"
          letterSpacing="-0.4"
        >
          {info.code}
        </text>
      </g>

      <path
        d={shapePath}
        fill="none"
        stroke={borderColor}
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </svg>
  );
};
