import React, { useId } from 'react';

interface BrandLogoProps {
  variant?: 'light' | 'dark';
  compact?: boolean;
  customLogoUrl?: string;
  brandName?: string;
  tagline?: string;
}

function renderStyledBrandName(rawName: string) {
  const clean = (rawName || 'JOY & BITHI').trim();
  const ampIdx = clean.indexOf('&');
  if (ampIdx === -1) {
    return <span>{clean}</span>;
  }
  const left = clean.slice(0, ampIdx).trim();
  const right = clean.slice(ampIdx + 1).trim();
  return (
    <>
      <span>{left}</span>{' '}
      <span className="text-[#C6A25A] italic font-medium font-display">&amp;</span>{' '}
      <span>{right}</span>
    </>
  );
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  variant = 'light',
  compact = false,
  customLogoUrl,
  brandName = 'JOY & BITHI',
  tagline = 'A Brand Made With Love',
}) => {
  const uid = useId().replace(/:/g, '');
  const gradId = `jbGold_${uid}`;
  const shineId = `jbShine_${uid}`;
  const isDark = variant === 'dark';
  const textColor = isDark ? 'text-[#FAF8F4]' : 'text-[#141414]';
  const subColor = isDark ? 'text-[#D6B676]' : 'text-[#7A6332]';
  const sealBg = isDark ? '#141414' : '#FAF8F4';
  const monoColor = isDark ? '#FAF8F4' : '#141414';

  if (customLogoUrl) {
    return (
      <span className="inline-flex items-center gap-3 whitespace-nowrap shrink-0 select-none">
        <img
          src={customLogoUrl}
          alt={brandName}
          referrerPolicy="no-referrer"
          className="h-10 w-auto object-contain rounded"
        />
        <span className="flex flex-col leading-none">
          <span className={`font-display text-xl sm:text-[22px] font-semibold tracking-[0.16em] ${textColor}`}>
            {renderStyledBrandName(brandName)}
          </span>
          {!compact && tagline && (
            <span className={`text-[9px] tracking-[0.26em] uppercase mt-1 font-medium ${subColor}`}>
              {tagline}
            </span>
          )}
        </span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-3.5 whitespace-nowrap shrink-0 select-none group">
      {/* Bespoke Couture Crown & Sculpted JB Atelier Crest */}
      <svg
        width="44"
        height="44"
        viewBox="0 0 76 76"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0 transition-transform duration-300 group-hover:scale-[1.03]"
      >
        <defs>
          <linearGradient id={gradId} x1="8" y1="6" x2="68" y2="70" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#F4E2B6" />
            <stop offset="48%" stopColor="#C6A25A" />
            <stop offset="100%" stopColor="#8B692A" />
          </linearGradient>
          <linearGradient id={shineId} x1="16" y1="12" x2="60" y2="62" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFF5D6" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#C6A25A" stopOpacity="0.7" />
          </linearGradient>
        </defs>

        {/* Outer Luxury Crest Seal */}
        <rect
          x="2.5"
          y="2.5"
          width="71"
          height="71"
          rx="15"
          fill={sealBg}
          stroke={`url(#${gradId})`}
          strokeWidth="1.65"
        />
        {/* Inner Fine Fillet */}
        <rect
          x="7"
          y="7"
          width="62"
          height="62"
          rx="11"
          stroke={`url(#${gradId})`}
          strokeOpacity="0.45"
          strokeWidth="0.9"
        />

        {/* Delicate Diamond Corner Accents */}
        <path d="M12.5 14.5L14.5 12.5L16.5 14.5L14.5 16.5Z" fill={`url(#${gradId})`} fillOpacity="0.65" />
        <path d="M59.5 14.5L61.5 12.5L63.5 14.5L61.5 16.5Z" fill={`url(#${gradId})`} fillOpacity="0.65" />

        {/* Five-Point Atelier Crown */}
        <path
          d="M21 29L25.2 19L32.2 24.5L38 15L43.8 24.5L50.8 19L55 29L51.2 35.2H24.8L21 29Z"
          stroke={`url(#${shineId})`}
          strokeWidth="1.95"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        <circle cx="38" cy="11.8" r="1.8" fill={`url(#${shineId})`} />
        <circle cx="25.2" cy="16.2" r="1.25" fill={`url(#${gradId})`} />
        <circle cx="50.8" cy="16.2" r="1.25" fill={`url(#${gradId})`} />

        {/* Ornamental Hairline Divider with Center Diamond */}
        <line
          x1="21"
          y1="39.5"
          x2="34.5"
          y2="39.5"
          stroke={`url(#${gradId})`}
          strokeOpacity="0.6"
          strokeWidth="0.9"
        />
        <path d="M38 37.5L40 39.5L38 41.5L36 39.5Z" fill={`url(#${gradId})`} />
        <line
          x1="41.5"
          y1="39.5"
          x2="55"
          y2="39.5"
          stroke={`url(#${gradId})`}
          strokeOpacity="0.6"
          strokeWidth="0.9"
        />

        {/* Sculpted Serif Monogram */}
        <text
          x="38"
          y="58.5"
          textAnchor="middle"
          fontFamily="Cormorant Garamond, Georgia, serif"
          fontSize="20.5"
          fontWeight="700"
          letterSpacing="3.2"
          fill={monoColor}
        >
          JB
        </text>
      </svg>

      {!compact && (
        <span className="flex flex-col leading-none">
          <span className={`font-display text-[21px] sm:text-[23px] font-semibold tracking-[0.17em] ${textColor}`}>
            {renderStyledBrandName(brandName)}
          </span>
          {tagline && (
            <span className={`text-[9px] tracking-[0.27em] uppercase mt-1.5 font-medium ${subColor}`}>
              {tagline}
            </span>
          )}
        </span>
      )}
    </span>
  );
};
