import { useState } from 'react';
import { ArrowDownRight, Compass } from 'lucide-react';
import { motion } from 'motion/react';
import { HERO_IMAGE_PATH } from '../data/wildlifeCatalog';

interface HeroSectionProps {
  onExploreIntelligence: () => void;
  onDiscoverMission: () => void;
}

const PARTICLES = [
  { left: '12%', top: '68%', delay: '0s', size: 'w-1 h-1' },
  { left: '24%', top: '76%', delay: '2.5s', size: 'w-1.5 h-1.5' },
  { left: '39%', top: '62%', delay: '4.2s', size: 'w-1 h-1' },
  { left: '54%', top: '72%', delay: '1.4s', size: 'w-1.5 h-1.5' },
  { left: '68%', top: '64%', delay: '3.6s', size: 'w-1 h-1' },
  { left: '81%', top: '75%', delay: '5.1s', size: 'w-1.5 h-1.5' },
  { left: '90%', top: '58%', delay: '0.8s', size: 'w-1 h-1' },
  { left: '18%', top: '52%', delay: '3.1s', size: 'w-1 h-1' },
  { left: '62%', top: '48%', delay: '1.9s', size: 'w-1.5 h-1.5' },
];

const EASE_CINEMATIC: [number, number, number, number] = [0.16, 1, 0.3, 1];

export function HeroSection({
  onExploreIntelligence,
  onDiscoverMission,
}: HeroSectionProps) {
  const [imgError, setImgError] = useState(false);

  return (
    <section
      id="overview"
      className="relative min-h-screen w-full overflow-hidden flex items-end bg-[#091711]"
    >
      {/* Full-bleed wildlife photograph with slow documentary zoom */}
      <div className="absolute inset-0 overflow-hidden">
        {!imgError ? (
          <img
            src={HERO_IMAGE_PATH}
            alt="Bengal tiger emerging through misty tropical rainforest dawn sunbeams"
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="w-full h-full object-cover object-center animate-hero-zoom select-none"
          />
        ) : (
          <div
            aria-hidden="true"
            className="w-full h-full bg-gradient-to-br from-[#102A20] via-[#091711] to-[#1a3a2a]"
          />
        )}

        {/* Cinematic layered gradient scrim for >= 4.5:1 text contrast */}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#091711] via-[#091711]/55 to-[#091711]/30"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#091711]/85 via-[#091711]/35 to-transparent"
        />

        {/* Atmospheric drifting mist */}
        <div
          aria-hidden="true"
          className="absolute -inset-x-10 bottom-0 h-2/3 bg-gradient-to-t from-[#102A20]/50 via-[#526B45]/10 to-transparent blur-2xl animate-mist-drift pointer-events-none"
        />

        {/* Subtle drifting golden dawn dust motes */}
        <div aria-hidden="true" className="absolute inset-0 pointer-events-none">
          {PARTICLES.map((p, idx) => (
            <span
              key={idx}
              style={{ left: p.left, top: p.top, animationDelay: p.delay }}
              className={`absolute ${p.size} rounded-full bg-[#D6AC63]/70 animate-particle`}
            />
          ))}
        </div>
      </div>

      {/* Foreground editorial storytelling copy */}
      <div className="relative z-10 max-w-7xl mx-auto w-full px-6 lg:px-10 pt-32 pb-20 md:pb-24">
        <div className="max-w-3xl">
          <motion.p
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.65, delay: 0.05, ease: EASE_CINEMATIC }}
            className="text-xs sm:text-[13px] font-medium tracking-[0.26em] uppercase text-[#D6AC63] mb-6"
          >
            Intelligence for a Wilder World
          </motion.p>

          <motion.h1
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.85, delay: 0.14, ease: EASE_CINEMATIC }}
            className="font-serif text-5xl sm:text-6xl lg:text-[5.25rem] font-medium leading-[1.02] tracking-tight text-[#FAFAF5] mb-7"
          >
            Discover the Wild.
            <br />
            <span className="italic font-normal text-[#F3F0E5]">Protect Its Future.</span>
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.75, delay: 0.28, ease: EASE_CINEMATIC }}
            className="text-base sm:text-lg lg:text-xl leading-relaxed text-[#D7CEB8] max-w-xl mb-10 font-light"
          >
            Multimodal artificial intelligence transforming wildlife observation into
            actionable conservation intelligence.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 0.38, ease: EASE_CINEMATIC }}
            className="flex flex-wrap items-center gap-4"
          >
            <motion.button
              type="button"
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.98 }}
              onClick={onExploreIntelligence}
              className="group inline-flex items-center gap-3 px-7 py-3.5 text-sm font-medium tracking-wide bg-[#D6AC63] text-[#091711] hover:bg-[#e1bc79] rounded-sm transition-colors duration-200 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FAFAF5]"
            >
              <span>Explore Wildlife Intelligence</span>
              <ArrowDownRight className="w-4 h-4 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:translate-y-0.5" />
            </motion.button>

            <motion.button
              type="button"
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.98 }}
              onClick={onDiscoverMission}
              className="group inline-flex items-center gap-2.5 px-7 py-3.5 text-sm font-medium tracking-wide text-[#FAFAF5] border border-[#D7CEB8]/35 bg-[#091711]/45 hover:border-[#D6AC63] hover:text-[#D6AC63] rounded-sm transition-colors duration-200 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D6AC63]"
            >
              <Compass className="w-4 h-4 text-[#D6AC63] transition-transform duration-500 group-hover:rotate-45" />
              <span>Discover Our Mission</span>
            </motion.button>
          </motion.div>
        </div>

        {/* Subtle animated scroll indicator */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.8, delay: 0.55 }}
          className="hidden md:flex items-center gap-4 mt-16 text-xs tracking-[0.2em] uppercase text-[#D7CEB8]/80"
        >
          <div className="relative w-[1px] h-10 bg-[#D7CEB8]/25 overflow-hidden">
            <div className="absolute inset-x-0 top-0 h-1/2 bg-[#D6AC63] animate-scroll-line" />
          </div>
          <span>Scroll into the canopy</span>
        </motion.div>
      </div>
    </section>
  );
}

