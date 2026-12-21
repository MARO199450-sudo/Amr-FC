import React, { useId } from 'react';
import { Globe } from 'lucide-react';
import { FlagEmblem, getNationalityInfo } from '../data/nationalities';

interface NationFlagProps {
  nation?: string | null;
  size?: 'xs' | 'sm' | 'md';
  className?: string;
}

const SIZE_MAP = {
  xs: { w: 15, h: 11 },
  sm: { w: 20, h: 14 },
  md: { w: 24, h: 17 },
};

function renderEmblem(emblem: FlagEmblem | undefined, color = '#FFFFFF') {
  if (!emblem) return null;
  switch (emblem) {
    case 'circle':
      return <circle cx="15" cy="10" r="3.6" fill={color} />;
    case 'sun':
      return (
        <g fill={color}>
          <circle cx="15" cy="10" r="2.7" />
          <circle cx="15" cy="10" r="4.1" fill="none" stroke={color} strokeWidth="0.9" strokeDasharray="1.4 1.4" />
        </g>
      );
    case 'diamond':
      return (
        <g>
          <polygon points="15,2.5 26,10 15,17.5 4,10" fill={color} />
          <circle cx="15" cy="10" r="3" fill="#002776" />
        </g>
      );
    case 'star':
      return (
        <polygon
          points="15,5.5 16.3,9 20,9 17,11.2 18.1,14.8 15,12.6 11.9,14.8 13,11.2 10,9 13.7,9"
          fill={color}
        />
      );
    case 'stars':
      return (
        <g fill={color}>
          <circle cx="11.5" cy="10" r="1.2" />
          <circle cx="15" cy="10" r="1.2" />
          <circle cx="18.5" cy="10" r="1.2" />
        </g>
      );
    case 'crescent':
      return (
        <g fill={color}>
          <circle cx="14.2" cy="10" r="3.4" />
          <circle cx="15.5" cy="10" r="2.7" fill="rgba(0,0,0,0.45)" opacity="0" />
          <path
            d="M15.8 6.8 A3.4 3.4 0 1 0 15.8 13.2 A2.7 2.7 0 1 1 15.8 6.8 Z"
            fill={color}
          />
          <polygon
            points="17.6,8.2 18.2,9.7 19.7,9.7 18.5,10.6 18.9,12 17.6,11.1 16.3,12 16.7,10.6 15.5,9.7 17,9.7"
            fill={color}
          />
        </g>
      );
    case 'maple':
      return (
        <path
          d="M15 4.2 L16.1 7.2 L18.6 6.4 L17.4 9.2 L19.2 10.4 L16.2 11.4 L16.6 13.8 L15.4 13.6 L15.4 15.8 L14.6 15.8 L14.6 13.6 L13.4 13.8 L13.8 11.4 L10.8 10.4 L12.6 9.2 L11.4 6.4 L13.9 7.2 Z"
          fill={color}
        />
      );
    case 'cedar':
      return (
        <path
          d="M15 5 L18.5 11.5 L16 11.5 L16 14.5 L14 14.5 L14 11.5 L11.5 11.5 Z"
          fill={color}
        />
      );
    case 'cross-sm':
      return (
        <g fill={color}>
          <rect x="13.2" y="5" width="3.6" height="10" rx="0.4" />
          <rect x="10" y="8.2" width="10" height="3.6" rx="0.4" />
        </g>
      );
    case 'crest':
    default:
      return (
        <path
          d="M12.5 7 H17.5 V10.5 C17.5 12.6 16.3 13.9 15 14.5 C13.7 13.9 12.5 12.6 12.5 10.5 Z"
          fill={color}
        />
      );
  }
}

export const NationFlag: React.FC<NationFlagProps> = ({
  nation,
  size = 'sm',
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');
  const info = getNationalityInfo(nation);
  const { w, h } = SIZE_MAP[size];

  if (!info) {
    return (
      <Globe
        style={{ width: w - 3, height: w - 3 }}
        className={`text-slate-400 shrink-0 ${className}`}
        aria-hidden="true"
      />
    );
  }

  const clipId = `flag-clip-${uid}`;
  const [c0 = '#1E293B', c1 = '#FFFFFF', c2 = '#0F172A', c3 = '#DC2626'] =
    info.colors;

  return (
    <svg
      width={w}
      height={h}
      viewBox="0 0 30 20"
      aria-hidden="true"
      className={`shrink-0 rounded-[2px] shadow-xs ${className}`}
    >
      <defs>
        <clipPath id={clipId}>
          <rect x="0" y="0" width="30" height="20" rx="2" />
        </clipPath>
      </defs>

      <g clipPath={`url(#${clipId})`}>
        <rect x="0" y="0" width="30" height="20" fill={c0} />

        {info.layout === 'h3' && (
          <>
            <rect x="0" y="0" width="30" height="6.8" fill={c0} />
            <rect x="0" y="6.6" width="30" height="6.8" fill={c1} />
            <rect x="0" y="13.2" width="30" height="6.8" fill={c2} />
          </>
        )}

        {info.layout === 'span-h3' && (
          <>
            <rect x="0" y="0" width="30" height="5" fill={c0} />
            <rect x="0" y="5" width="30" height="10" fill={c1} />
            <rect x="0" y="15" width="30" height="5" fill={c2 ?? c0} />
          </>
        )}

        {info.layout === 'v3' && (
          <>
            <rect x="0" y="0" width="10" height="20" fill={c0} />
            <rect x="10" y="0" width="10" height="20" fill={c1} />
            <rect x="20" y="0" width="10" height="20" fill={c2} />
          </>
        )}

        {info.layout === 'canada' && (
          <>
            <rect x="0" y="0" width="7.5" height="20" fill={c0} />
            <rect x="7.5" y="0" width="15" height="20" fill={c1} />
            <rect x="22.5" y="0" width="7.5" height="20" fill={c0} />
          </>
        )}

        {info.layout === 'h2' && (
          <>
            <rect x="0" y="0" width="30" height="10" fill={c0} />
            <rect x="0" y="10" width="30" height="10" fill={c1} />
          </>
        )}

        {info.layout === 'v2' && (
          <>
            <rect x="0" y="0" width="12" height="20" fill={c0} />
            <rect x="12" y="0" width="18" height="20" fill={c1} />
          </>
        )}

        {info.layout === 'cross' && (
          <>
            <rect x="12" y="0" width="6" height="20" fill={c1} />
            <rect x="0" y="7" width="30" height="6" fill={c1} />
            {info.colors[2] && (
              <>
                <rect x="13.2" y="0" width="3.6" height="20" fill={c2} />
                <rect x="0" y="8.2" width="30" height="3.6" fill={c2} />
              </>
            )}
          </>
        )}

        {info.layout === 'nordic' && (
          <>
            <rect x="8.5" y="0" width="5.5" height="20" fill={c1} />
            <rect x="0" y="7.2" width="30" height="5.6" fill={c1} />
            {info.colors[2] && (
              <>
                <rect x="9.8" y="0" width="2.9" height="20" fill={c2} />
                <rect x="0" y="8.5" width="30" height="3" fill={c2} />
              </>
            )}
          </>
        )}

        {info.layout === 'saltire' && (
          <>
            <line x1="0" y1="0" x2="30" y2="20" stroke={c1} strokeWidth="4.2" />
            <line x1="30" y1="0" x2="0" y2="20" stroke={c1} strokeWidth="4.2" />
          </>
        )}

        {info.layout === 'diag' && (
          <>
            <polygon points="0,0 30,0 0,20" fill={c0} />
            <polygon points="30,0 30,20 0,20" fill={c1} />
            {info.colors[2] && (
              <line x1="-2" y1="21" x2="32" y2="-1" stroke={c2} strokeWidth="5" />
            )}
          </>
        )}

        {info.layout === 'tri-h3' && (
          <>
            <rect x="0" y="0" width="30" height="6.8" fill={c0} />
            <rect x="0" y="6.6" width="30" height="6.8" fill={c1} />
            <rect x="0" y="13.2" width="30" height="6.8" fill={c2} />
            <polygon points="0,0 13.5,10 0,20" fill={c3} />
          </>
        )}

        {info.layout === 'tri-h2' && (
          <>
            <rect x="0" y="0" width="30" height="10" fill={c0} />
            <rect x="0" y="10" width="30" height="10" fill={c1} />
            <polygon points="0,0 13.5,10 0,20" fill={c2} />
          </>
        )}

        {info.layout === 'canton-h' && (
          <>
            {[0, 1, 2, 3, 4].map((row) => (
              <rect
                key={row}
                x="0"
                y={row * 4}
                width="30"
                height="4"
                fill={row % 2 === 0 ? c0 : c1}
              />
            ))}
            <rect x="0" y="0" width="13" height="11" fill={c2} />
          </>
        )}

        {renderEmblem(info.emblem, info.emblemColor)}
      </g>

      <rect
        x="0.5"
        y="0.5"
        width="29"
        height="19"
        rx="1.8"
        fill="none"
        stroke="rgba(255,255,255,0.22)"
        strokeWidth="1"
      />
    </svg>
  );
};
