import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowUpRight, Leaf } from 'lucide-react';
import { WILDLIFE_STORIES } from '../data/wildlifeCatalog';
import type { SpeciesFilterKey, WildlifeStory } from '../types/wildlife';
import { GlobalSpeciesAtlas } from './GlobalSpeciesAtlas';

interface StorytellingSectionProps {
  onOpenObservatory: () => void;
}

const EASE = [0.16, 1, 0.3, 1] as const;

const FILTERS: Array<{ key: SpeciesFilterKey; label: string }> = [
  { key: 'all', label: 'All Species' },
  { key: 'carnivore', label: 'Apex Carnivores' },
  { key: 'herbivore', label: 'Megafauna & Grazers' },
  { key: 'avian', label: 'Canopy Avian' },
];

function StoryCard({
  story,
  index,
  total,
  onOpenObservatory,
}: {
  story: WildlifeStory;
  index: number;
  total: number;
  onOpenObservatory: () => void;
}) {
  const [imgError, setImgError] = useState(false);
  const isWide = index === 1 || index === 3;
  const singleResult = total === 1;

  return (
    <motion.article
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.45, delay: Math.min(index * 0.06, 0.22), ease: EASE }}
      className={`group ${
        singleResult
          ? 'lg:col-span-8 lg:col-start-3'
          : isWide
          ? 'lg:col-span-7'
          : 'lg:col-span-5'
      } ${!singleResult && index === 1 ? 'lg:mt-16' : ''} ${
        !singleResult && index === 4 ? 'lg:col-start-4 lg:col-span-6' : ''
      }`}
    >
      <div className="relative overflow-hidden bg-[#102A20]">
        <div className={`${story.aspectClass} w-full overflow-hidden`}>
          {!imgError ? (
            <img
              src={story.imageUrl}
              alt={`${story.commonName} (${story.scientificName}) in natural habitat`}
              referrerPolicy="no-referrer"
              loading="lazy"
              onError={() => setImgError(true)}
              className="w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-105"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-[#102A20] to-[#091711] text-[#D7CEB8] p-8 text-center">
              <Leaf className="w-8 h-8 text-[#D6AC63] mb-3" />
              <p className="font-serif text-2xl">{story.commonName}</p>
            </div>
          )}
        </div>

        {/* Measured bottom contrast gradient for overlapping editorial caption */}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#091711]/90 via-[#091711]/25 to-transparent pointer-events-none"
        />

        <div className="absolute bottom-0 inset-x-0 p-6 sm:p-8 text-[#FAFAF5]">
          <p className="text-xs tracking-wider text-[#D7CEB8] mb-2">
            <span className="italic font-serif text-sm text-[#D6AC63]">
              {story.scientificName}
            </span>
            <span aria-hidden="true" className="mx-2 text-[#D7CEB8]/50">
              ·
            </span>
            <span>{story.region}</span>
          </p>
          <h3 className="font-serif text-2xl sm:text-3xl font-medium leading-tight text-[#FAFAF5]">
            {story.commonName}
          </h3>
        </div>
      </div>

      {/* Asymmetric overlapping editorial prose block */}
      <div className="pt-5 pb-4 border-b border-[#102A20]/15">
        <div className="flex items-baseline justify-between gap-4 mb-2">
          <h4 className="font-serif text-xl sm:text-2xl font-medium text-[#102A20]">
            {story.storyHeadline}
          </h4>
          <span className="text-xs text-[#526B45] shrink-0 font-medium">
            {story.conservationStatus}
          </span>
        </div>

        <p className="text-[15px] leading-relaxed text-[#102A20]/80 mb-3 max-w-2xl">
          {story.storyExcerpt}
        </p>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <p className="text-xs text-[#526B45] italic max-w-md">
            Field note: {story.conservationFact}
          </p>
          <button
            type="button"
            onClick={onOpenObservatory}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#102A20] hover:text-[#526B45] border-b border-[#102A20]/30 hover:border-[#526B45] pb-0.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Open Live Detection</span>
            <ArrowUpRight className="w-3.5 h-3.5 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
          </button>
        </div>
      </div>
    </motion.article>
  );
}

export function StorytellingSection({
  onOpenObservatory,
}: StorytellingSectionProps) {
  const [activeFilter, setActiveFilter] = useState<SpeciesFilterKey>('all');

  const filteredStories =
    activeFilter === 'all'
      ? WILDLIFE_STORIES
      : WILDLIFE_STORIES.filter((s) => s.category === activeFilter);

  return (
    <section
      id="storytelling"
      className="bg-[#F3F0E5] text-[#102A20] py-16 lg:py-24"
    >
      <div className="max-w-7xl mx-auto px-6 lg:px-10">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, ease: EASE }}
          className="flex flex-col lg:flex-row lg:items-end justify-between gap-8 pb-12 border-b border-[#102A20]/15"
        >
          <div className="max-w-2xl">
            <p className="text-xs font-medium tracking-[0.22em] uppercase text-[#526B45] mb-4">
              Field Ethnography &amp; Ecology
            </p>
            <h2 className="font-serif text-4xl sm:text-5xl lg:text-6xl font-medium leading-[1.06] text-[#102A20]">
              Every Wild Life Tells a Story.
            </h2>
          </div>

          <div className="flex flex-col items-start lg:items-end gap-4">
            <p className="text-sm sm:text-base text-[#102A20]/75 max-w-md lg:text-right leading-relaxed">
              From solitary tigers along misty bamboo trails to hornbills nesting high
              in emergent crowns, non-invasive observation turns fleeting glimpses into
              lasting stewardship.
            </p>

            {/* Functional interactive filter controls */}
            <div
              role="group"
              aria-label="Filter wildlife stories by ecological guild"
              className="flex flex-wrap items-center gap-1 p-1 bg-[#D7CEB8]/45 rounded-sm"
            >
              {FILTERS.map((filter) => {
                const active = activeFilter === filter.key;
                return (
                  <button
                    key={filter.key}
                    type="button"
                    onClick={() => setActiveFilter(filter.key)}
                    className={`relative px-3.5 py-2 text-xs font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'text-[#FAFAF5]'
                        : 'text-[#102A20]/75 hover:text-[#102A20]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="story-filter-active"
                        transition={{ type: 'spring', stiffness: 400, damping: 32 }}
                        className="absolute inset-0 bg-[#102A20] rounded-sm"
                      />
                    )}
                    <span className="relative z-10">{filter.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </motion.div>

        <AnimatePresence mode="wait">
          <motion.div
            key={activeFilter}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.25, ease: EASE }}
            className="mt-14 grid grid-cols-1 lg:grid-cols-12 gap-x-10 gap-y-16 items-start"
          >
            {filteredStories.map((story, idx) => (
              <StoryCard
                key={story.id}
                story={story}
                index={idx}
                total={filteredStories.length}
                onOpenObservatory={onOpenObservatory}
              />
            ))}
          </motion.div>
        </AnimatePresence>

        <GlobalSpeciesAtlas onOpenObservatory={onOpenObservatory} />
      </div>
    </section>
  );
}
