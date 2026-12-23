import { useState } from 'react';
import { Film } from 'lucide-react';

interface MediaThumbProps {
  src: string;
  alt: string;
  className?: string;
}

export function MediaThumb({ src, alt, className = '' }: MediaThumbProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#1f1f1f] to-[#121212] border border-white/10 text-[#A3A3A3] ${className}`}
        role="img"
        aria-label={alt}
      >
        <Film className="w-6 h-6 text-[#F5D547] mb-1.5" />
        <span className="text-xs text-[#A3A3A3] px-2 text-center line-clamp-1">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover bg-[#141414] ${className}`}
    />
  );
}
