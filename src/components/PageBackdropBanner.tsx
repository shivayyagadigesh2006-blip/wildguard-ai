import { useState } from 'react';
import { motion } from 'motion/react';

interface PageBackdropBannerProps {
  imageUrl: string;
  imageAlt: string;
  eyebrow: string;
  title: string;
  subtitle: string;
  photoCreditScientific: string;
  photoCreditRegion: string;
  compact?: boolean;
}

const EASE_CINEMATIC: [number, number, number, number] = [0.16, 1, 0.3, 1];

export function PageBackdropBanner({
  imageUrl,
  imageAlt,
  eyebrow,
  title,
  subtitle,
  photoCreditScientific,
  photoCreditRegion,
  compact = false,
}: PageBackdropBannerProps) {
  const [imgError, setImgError] = useState(false);

  return (
    <section
      className={`relative w-full overflow-hidden bg-[#091711] text-[#FAFAF5] ${
        compact ? 'pt-28 pb-12 lg:pt-32 lg:pb-14' : 'pt-32 pb-16 lg:pt-40 lg:pb-24'
      }`}
    >
      {/* Unique page background photograph with Ken Burns slow motion */}
      <div className="absolute inset-0 overflow-hidden">
        {!imgError ? (
          <img
            src={imageUrl}
            alt={imageAlt}
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="w-full h-full object-cover object-center opacity-65 animate-banner-kenburns select-none"
          />
        ) : (
          <div
            aria-hidden="true"
            className="w-full h-full bg-gradient-to-br from-[#102A20] via-[#091711] to-[#1a3a2a]"
          />
        )}

        {/* Cinematic dark gradient overlay ensuring >= 4.5:1 text legibility */}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#091711] via-[#091711]/72 to-[#091711]/60"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#091711]/92 via-[#091711]/60 to-transparent"
        />
        <div
          aria-hidden="true"
          className="absolute -inset-x-10 bottom-0 h-1/2 bg-gradient-to-t from-[#102A20]/45 via-transparent to-transparent blur-2xl animate-mist-drift pointer-events-none"
        />
      </div>

      <div className="relative z-10 max-w-7xl mx-auto px-6 lg:px-10">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-3xl">
            <motion.p
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, ease: EASE_CINEMATIC }}
              className="text-xs font-medium tracking-[0.24em] uppercase text-[#D6AC63] mb-3"
            >
              {eyebrow}
            </motion.p>
            <motion.h1
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.65, delay: 0.08, ease: EASE_CINEMATIC }}
              className="font-serif text-4xl sm:text-5xl lg:text-6xl font-medium leading-[1.06] text-[#FAFAF5] mb-4"
            >
              {title}
            </motion.h1>
            <motion.p
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.65, delay: 0.16, ease: EASE_CINEMATIC }}
              className="text-sm sm:text-base text-[#D7CEB8] max-w-2xl leading-relaxed"
            >
              {subtitle}
            </motion.p>
          </div>

          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.7, delay: 0.25 }}
            className="text-xs text-[#D7CEB8]/85 lg:text-right shrink-0"
          >
            <span className="italic font-serif text-sm text-[#D6AC63]">
              {photoCreditScientific}
            </span>
            <span aria-hidden="true" className="mx-2 text-[#D7CEB8]/45">
              ·
            </span>
            <span>{photoCreditRegion}</span>
          </motion.p>
        </div>
      </div>
    </section>
  );
}

