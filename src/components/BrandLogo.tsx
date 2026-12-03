import React, { useId } from 'react';

interface BrandLogoProps {
  variant?: 'light' | 'dark';
  compact?: boolean;
  customLogoUrl?: string;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  variant = 'light',
  compact = false,
  customLogoUrl,
}) => {
  const uid = useId().replace(/:/g, '');
  const gradId = `jbGold_${uid}`;
  const isDark = variant === 'dark';
  const textColor = isDark ? 'text-[#FAF8F4]' : 'text-[#141414]';
  const subColor = isDark ? 'text-[#D6B676]' : 'text-[#7A6332]';
  const sealBg = isDark ? '#141414' : '#FAF8F4';
  const monoColor = isDark ? '#FAF8F4' : '#141414';

  if (customLogoUrl) {
    return (
      <span className="inline-flex items-center gap-3 whitespace-nowrap shrink-0">
        <img
          src={customLogoUrl}
          alt="JOY & BITHI"
          referrerPolicy="no-referrer"
          className="h-10 w-auto object-contain"
        />
        <span className="flex flex-col leading-none">
          <span className={`font-display text-xl font-semibold tracking-[0.16em] ${textColor}`}>
            JOY <span className="text-[#C6A25A] italic font-medium">&amp;</span> BITHI
          </span>
          {!compact && (
            <span className={`text-[9px] tracking-[0.26em] uppercase mt-1 ${subColor}`}>
              A Brand Made With Love
            </span>
          )}
        </span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-3.5 whitespace-nowrap shrink-0 select-none group">
      {/* Bespoke Couture Crown & Intertwined JB Atelier Seal */}
      <svg
        width="42"
        height="42"
        viewBox="0 0 72 72"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0 transition-transform duration-300 group-hover:scale-[1.03]"
      >
        <defs>
          <linearGradient id={gradId} x1="8" y1="6" x2="64" y2="66" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#EAD39C" />
            <stop offset="50%" stopColor="#C6A25A" />
            <stop offset="100%" stopColor="#8E6C2D" />
          </linearGradient>
        </defs>

        {/* Outer Luxury Crest Frame */}
        <rect
          x="2"
          y="2"
          width="68"
          height="68"
          rx="14"
          fill={sealBg}
          stroke={`url(#${gradId})`}
          strokeWidth="1.6"
        />
        {/* Inner Fine Fillet */}
        <rect
          x="6.5"
          y="6.5"
          width="59"
          height="59"
          rx="10"
          stroke={`url(#${gradId})`}
          strokeOpacity="0.42"
          strokeWidth="0.9"
        />

        {/* Five-Point Atelier Crown */}
        <path
          d="M19 28L23.5 18L30.5 23.5L36 14.5L41.5 23.5L48.5 18L53 28L49.5 34.5H22.5L19 28Z"
          stroke={`url(#${gradId})`}
          strokeWidth="1.9"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        <circle cx="36" cy="11.8" r="1.7" fill={`url(#${gradId})`} />
        <circle cx="23.5" cy="15.5" r="1.2" fill={`url(#${gradId})`} />
        <circle cx="48.5" cy="15.5" r="1.2" fill={`url(#${gradId})`} />

        {/* Subtle Hairline Divider */}
        <line
          x1="21"
          y1="38.5"
          x2="51"
          y2="38.5"
          stroke={`url(#${gradId})`}
          strokeOpacity="0.55"
          strokeWidth="0.9"
        />

        {/* Sculpted Serif Monogram */}
        <text
          x="36"
          y="55.5"
          textAnchor="middle"
          fontFamily="Cormorant Garamond, Georgia, serif"
          fontSize="19"
          fontWeight="700"
          letterSpacing="3"
          fill={monoColor}
        >
          JB
        </text>
      </svg>

      {!compact && (
        <span className="flex flex-col leading-none">
          <span className={`font-display text-[22px] font-semibold tracking-[0.17em] ${textColor}`}>
            JOY <span className="text-[#C6A25A] italic font-medium">&amp;</span> BITHI
          </span>
          <span className={`text-[9.5px] tracking-[0.26em] uppercase mt-1 font-medium ${subColor}`}>
            A Brand Made With Love
          </span>
        </span>
      )}
    </span>
  );
};
