interface BrandLogoProps {
  className?: string;
  size?: number;
  showWordmark?: boolean;
}

export function BrandLogo({ className = '', size = 32, showWordmark = true }: BrandLogoProps) {
  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        {/* Outer Shield Crest */}
        <path
          d="M20 3L34 8.2V19.6C34 28.1 28 34.9 20 37.5C12 34.9 6 28.1 6 19.6V8.2L20 3Z"
          fill="#191919"
          stroke="#F5D547"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        {/* Fingerprint / Waveform Core Arcs */}
        <path
          d="M14 14.5C14 11.46 16.69 9 20 9C23.31 9 26 11.46 26 14.5V20.5"
          stroke="#FFFFFF"
          strokeWidth="1.75"
          strokeLinecap="round"
        />
        <path
          d="M17 16V22.5C17 24.43 18.34 26 20 26C21.66 26 23 24.43 23 22.5V16"
          stroke="#F5D547"
          strokeWidth="1.85"
          strokeLinecap="round"
        />
        {/* Central Acoustic / Hash Stem */}
        <path
          d="M20 13.5V22.5"
          stroke="#F5D547"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <path
          d="M11.5 18.5C11.5 23.8 14.7 28.4 20 30.8C22.4 29.7 24.4 28.1 25.9 26"
          stroke="#A3A3A3"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </svg>
      {showWordmark && (
        <span className="font-display font-bold tracking-tight text-white text-lg whitespace-nowrap">
          Creator<span className="text-[#F5D547]">Shield</span>
        </span>
      )}
    </span>
  );
}
