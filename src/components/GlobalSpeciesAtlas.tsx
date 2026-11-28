import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowUpRight,
  BookOpen,
  Globe,
  Loader2,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  AtlasGuildKey,
  GlobalSpeciesEntry,
  SpeciesMonograph,
} from '../types/wildlife';
import { apiUrl } from '../utils/api';

interface GlobalSpeciesAtlasProps {
  onOpenObservatory: () => void;
}

const EASE = [0.16, 1, 0.3, 1] as const;

const ATLAS_GUILDS: Array<{ key: AtlasGuildKey; label: string }> = [
  { key: 'all', label: 'All Animalia' },
  { key: 'mammals', label: 'Mammals' },
  { key: 'birds', label: 'Birds' },
  { key: 'reptiles', label: 'Reptiles' },
  { key: 'amphibians', label: 'Amphibians' },
  { key: 'marine', label: 'Fish & Marine' },
  { key: 'insects', label: 'Insects' },
  { key: 'arachnids', label: 'Arachnids' },
  { key: 'molluscs', label: 'Molluscs' },
];

const GLOBAL_DISCOVERY_PROMPTS = [
  'Snow Leopard',
  'Blue Whale',
  'Komodo Dragon',
  'Emperor Penguin',
  'Giant Panda',
  'Axolotl',
  'Peregrine Falcon',
  'Octopus',
  'Monarch Butterfly',
  'Red Kangaroo',
];

function SpeciesAtlasCard({
  entry,
  index,
  isSelected,
  onSelect,
}: {
  entry: GlobalSpeciesEntry;
  index: number;
  isSelected: boolean;
  onSelect: (entry: GlobalSpeciesEntry) => void;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <motion.button
      type="button"
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: Math.min((index % 12) * 0.03, 0.28), ease: EASE }}
      whileHover={{ y: -3 }}
      whileTap={{ scale: 0.99 }}
      onClick={() => onSelect(entry)}
      className={`group text-left bg-[#FAFAF5] border transition-colors duration-300 overflow-hidden flex flex-col justify-between cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#102A20] ${
        isSelected
          ? 'border-[#102A20] ring-1 ring-[#102A20] shadow-lg'
          : 'border-[#102A20]/12 hover:border-[#526B45]/60 hover:shadow-md'
      }`}
    >
      <div>
        <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#102A20]">
          {entry.photoUrl && !imgFailed ? (
            <img
              src={entry.photoUrl}
              alt={`${entry.commonName} (${entry.scientificName})`}
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center bg-gradient-to-br from-[#102A20] to-[#091711] text-[#D7CEB8]">
              <Globe className="w-6 h-6 text-[#D6AC63] mb-2" />
              <span className="font-serif text-sm italic">{entry.scientificName}</span>
            </div>
          )}

          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-[#091711]/75 via-transparent to-transparent pointer-events-none"
          />
          <span className="absolute bottom-2.5 left-3 text-[11px] font-mono uppercase tracking-wider text-[#D6AC63]">
            {entry.taxonomicClass}
          </span>
        </div>

        <div className="p-4">
          <h4 className="font-serif text-xl font-medium text-[#102A20] leading-snug group-hover:text-[#526B45] transition-colors">
            {entry.commonName}
          </h4>
          <p className="text-xs italic font-serif text-[#526B45] mt-0.5 truncate">
            {entry.scientificName}
          </p>
        </div>
      </div>

      <div className="px-4 pb-4 pt-2 border-t border-[#102A20]/8 flex items-center justify-between gap-2 text-[11px] text-[#102A20]/70">
        <span className="truncate">{entry.conservationStatus}</span>
        {entry.observationsCount > 0 && (
          <span className="font-mono tabular-nums shrink-0 text-[#526B45]">
            {entry.observationsCount.toLocaleString()} obs
          </span>
        )}
      </div>
    </motion.button>
  );
}

export function GlobalSpeciesAtlas({ onOpenObservatory }: GlobalSpeciesAtlasProps) {
  const [guild, setGuild] = useState<AtlasGuildKey>('all');
  const [searchInput, setSearchInput] = useState('');
  const [activeQuery, setActiveQuery] = useState('');
  const [page, setPage] = useState(1);
  const [speciesList, setSpeciesList] = useState<GlobalSpeciesEntry[]>([]);
  const [totalResults, setTotalResults] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedSpecies, setSelectedSpecies] = useState<GlobalSpeciesEntry | null>(null);
  const [monograph, setMonograph] = useState<SpeciesMonograph | null>(null);
  const [monographLoading, setMonographLoading] = useState(false);
  const [monographError, setMonographError] = useState<string | null>(null);

  const fetchAtlas = useCallback(
    async (nextGuild: AtlasGuildKey, nextQuery: string, nextPage: number, append: boolean) => {
      if (append) {
        setLoadingMore(true);
      } else {
        setLoading(true);
      }
      setError(null);

      try {
        const params = new URLSearchParams();
        params.set('guild', nextGuild);
        params.set('page', String(nextPage));
        if (nextQuery.trim()) {
          params.set('q', nextQuery.trim());
        }

        const response = await fetch(apiUrl(`/api/species/atlas?${params.toString()}`));
        const payload = (await response.json()) as {
          species?: GlobalSpeciesEntry[];
          totalResults?: number;
          error?: string;
        };

        if (!response.ok) {
          throw new Error(payload.error || 'Failed to load global species atlas.');
        }

        const incoming = payload.species ?? [];
        setTotalResults(payload.totalResults ?? incoming.length);
        setSpeciesList((prev) => {
          if (!append) return incoming;
          const existingIds = new Set(prev.map((item) => item.id));
          return [...prev, ...incoming.filter((item) => !existingIds.has(item.id))];
        });
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to connect to global biodiversity atlas.'
        );
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    []
  );

  useEffect(() => {
    void fetchAtlas(guild, activeQuery, 1, false);
  }, [guild, activeQuery, fetchAtlas]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    setActiveQuery(searchInput.trim());
  };

  const handleSelectGuild = (nextGuild: AtlasGuildKey) => {
    setGuild(nextGuild);
    setPage(1);
  };

  const handleQuickDiscovery = (term: string) => {
    setSearchInput(term);
    setGuild('all');
    setPage(1);
    setActiveQuery(term);
  };

  const handleClearSearch = () => {
    setSearchInput('');
    setActiveQuery('');
    setPage(1);
  };

  const handleLoadMore = () => {
    const nextPage = page + 1;
    setPage(nextPage);
    void fetchAtlas(guild, activeQuery, nextPage, true);
  };

  const handleInspectSpecies = async (entry: GlobalSpeciesEntry) => {
    setSelectedSpecies(entry);
    setMonograph(null);
    setMonographError(null);
    setMonographLoading(true);

    try {
      const response = await fetch(
        apiUrl(`/api/species/detail?name=${encodeURIComponent(entry.scientificName)}`)
      );
      const payload = (await response.json()) as SpeciesMonograph & { error?: string };
      if (!response.ok) {
        throw new Error(payload.error || 'Field summary unavailable for this species.');
      }
      setMonograph(payload);
    } catch (err) {
      setMonographError(
        err instanceof Error
          ? err.message
          : 'Unable to fetch species field summary.'
      );
    } finally {
      setMonographLoading(false);
    }
  };

  return (
    <div className="mt-24 pt-16 border-t border-[#102A20]/15">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-8">
        <div className="max-w-2xl">
          <p className="text-xs font-medium tracking-[0.22em] uppercase text-[#526B45] mb-3">
            Global Biodiversity Index · Live Taxonomic Directory
          </p>
          <h2 className="font-serif text-3xl sm:text-4xl lg:text-5xl font-medium text-[#102A20]">
            Explore Every Known Species on Earth.
          </h2>
        </div>

        <p className="text-sm text-[#102A20]/75 max-w-md leading-relaxed">
          Search across mammals, birds, reptiles, amphibians, marine life, insects, and
          arachnids worldwide—backed live by iNaturalist taxonomy and Wikipedia field
          monographs.
        </p>
      </div>

      {/* Search & Quick Global Discovery Controls */}
      <div className="bg-[#FAFAF5] border border-[#102A20]/12 p-5 sm:p-6 space-y-5">
        <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#526B45] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              aria-label="Search global wildlife species"
              placeholder="Search any species worldwide (e.g., Snow Leopard, Blue Whale, Komodo Dragon, Axolotl, Orca...)"
              className="w-full pl-10 pr-10 py-3 text-sm bg-[#F3F0E5]/70 border border-[#102A20]/20 text-[#102A20] placeholder:text-[#102A20]/45 focus:outline-none focus:border-[#102A20]"
            />
            {searchInput && (
              <button
                type="button"
                onClick={handleClearSearch}
                aria-label="Clear global species search"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#102A20]/50 hover:text-[#102A20] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <button
            type="submit"
            className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-medium bg-[#102A20] text-[#FAFAF5] hover:bg-[#193f30] rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Globe className="w-4 h-4 text-[#D6AC63]" />
            <span>Search Global Atlas</span>
          </button>
        </form>

        {/* Taxonomic Kingdom / Class Tabs */}
        <div
          role="group"
          aria-label="Filter global species atlas by animal class"
          className="flex flex-wrap items-center gap-1.5"
        >
          {ATLAS_GUILDS.map((item) => {
            const active = guild === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => handleSelectGuild(item.key)}
                className={`px-3.5 py-2 text-xs font-medium rounded-sm transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#102A20] text-[#FAFAF5]'
                    : 'bg-[#F3F0E5] text-[#102A20]/80 hover:bg-[#D7CEB8]/60 hover:text-[#102A20]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        {/* Quick World Species Explorers */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#102A20]/10 text-xs">
          <span className="text-[#526B45] font-medium flex items-center gap-1 mr-1">
            <Sparkles className="w-3.5 h-3.5 text-[#D6AC63]" />
            <span>Explore world wildlife:</span>
          </span>
          {GLOBAL_DISCOVERY_PROMPTS.map((term) => (
            <button
              key={term}
              type="button"
              onClick={() => handleQuickDiscovery(term)}
              className="px-2.5 py-1 border border-[#102A20]/15 bg-[#F3F0E5]/50 hover:border-[#102A20] text-[#102A20] transition-colors cursor-pointer"
            >
              {term}
            </button>
          ))}
        </div>
      </div>

      {/* Selected Species Live Field Monograph Panel */}
      <AnimatePresence mode="wait">
        {selectedSpecies && (
          <motion.div
            key={selectedSpecies.id}
            role="region"
            aria-label={`Field monograph for ${selectedSpecies.commonName}`}
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.35, ease: EASE }}
            className="mt-8 bg-[#102A20] text-[#FAFAF5] p-6 sm:p-8 border border-[#D6AC63]/35"
          >
            <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-[#D7CEB8]/15">
              <div>
                <p className="text-xs font-mono uppercase tracking-wider text-[#D6AC63]">
                  {selectedSpecies.taxonomicClass} · {selectedSpecies.conservationStatus}
                </p>
                <h3 className="font-serif text-3xl sm:text-4xl font-medium text-[#FAFAF5] mt-1">
                  {selectedSpecies.commonName}
                </h3>
                <p className="font-serif italic text-lg text-[#D7CEB8]">
                  {selectedSpecies.scientificName}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setSelectedSpecies(null)}
                aria-label="Close species field monograph"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border border-[#D7CEB8]/25 text-[#D7CEB8] hover:text-[#FAFAF5] hover:border-[#D6AC63] cursor-pointer transition-colors"
              >
                <X className="w-3.5 h-3.5" />
                <span>Close</span>
              </button>
            </div>

            <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-4 aspect-[4/3] overflow-hidden bg-[#091711]">
                {selectedSpecies.photoUrl || monograph?.thumbnailUrl ? (
                  <img
                    src={selectedSpecies.photoUrl ?? monograph?.thumbnailUrl ?? ''}
                    alt={selectedSpecies.commonName}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-[#D7CEB8]">
                    <Globe className="w-8 h-8 text-[#D6AC63]" />
                  </div>
                )}
              </div>

              <div className="lg:col-span-8 space-y-4">
                {monographLoading ? (
                  <div className="flex items-center gap-2.5 text-sm text-[#D7CEB8] py-4">
                    <Loader2 className="w-4 h-4 animate-spin text-[#D6AC63]" />
                    <span>Loading live field monograph...</span>
                  </div>
                ) : monographError ? (
                  <p className="text-sm text-[#D7CEB8]/85">{monographError}</p>
                ) : monograph ? (
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ duration: 0.3, ease: EASE }}
                    className="space-y-4"
                  >
                    <p className="text-xs uppercase tracking-wider text-[#81966A]">
                      {monograph.description}
                    </p>
                    <p className="text-base leading-relaxed text-[#F3F0E5]">
                      {monograph.extract}
                    </p>
                  </motion.div>
                ) : null}

                <div className="pt-3 flex flex-wrap items-center gap-4">
                  {(monograph?.articleUrl || selectedSpecies.wikipediaUrl) && (
                    <a
                      href={monograph?.articleUrl ?? selectedSpecies.wikipediaUrl ?? '#'}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[#D6AC63] hover:text-[#FAFAF5] border-b border-[#D6AC63]/40 pb-0.5"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      <span>Read Full Wikipedia Entry</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </a>
                  )}

                  <button
                    type="button"
                    onClick={onOpenObservatory}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#D6AC63] text-[#091711] hover:bg-[#e1bc79] rounded-sm transition-colors cursor-pointer"
                  >
                    <span>Detect Live in Observatory</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Results Header */}
      <div className="mt-8 flex items-center justify-between gap-4 text-xs text-[#526B45]">
        <span>
          {activeQuery
            ? `Showing global matches for "${activeQuery}"`
            : `Showing documented ${
                ATLAS_GUILDS.find((g) => g.key === guild)?.label ?? 'Animalia'
              } worldwide`}
          {totalResults > 0 ? ` · ${totalResults.toLocaleString()} indexed taxa` : ''}
        </span>
        {activeQuery && (
          <button
            type="button"
            onClick={handleClearSearch}
            className="underline hover:text-[#102A20] cursor-pointer"
          >
            Reset search
          </button>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="mt-6 p-4 border border-rose-700/30 bg-rose-50 text-sm text-rose-900"
        >
          {error}
        </div>
      )}

      {/* Species Grid */}
      {loading ? (
        <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div
              key={idx}
              className="h-72 bg-[#D7CEB8]/35 animate-pulse border border-[#102A20]/10"
            />
          ))}
        </div>
      ) : speciesList.length === 0 ? (
        <div className="mt-8 p-10 bg-[#FAFAF5] border border-[#102A20]/12 text-center">
          <p className="font-serif text-2xl text-[#102A20] mb-2">
            No matching species found in this guild.
          </p>
          <p className="text-sm text-[#102A20]/70 mb-4">
            Try switching to “All Animalia” or searching a common or scientific species
            name.
          </p>
          <button
            type="button"
            onClick={() => {
              setGuild('all');
              handleClearSearch();
            }}
            className="px-5 py-2.5 text-xs font-medium bg-[#102A20] text-[#FAFAF5] rounded-sm cursor-pointer"
          >
            Browse All Global Species
          </button>
        </div>
      ) : (
        <>
          <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {speciesList.map((entry, idx) => (
              <SpeciesAtlasCard
                key={entry.id}
                entry={entry}
                index={idx}
                isSelected={selectedSpecies?.id === entry.id}
                onSelect={(item) => void handleInspectSpecies(item)}
              />
            ))}
          </div>

          {!activeQuery && speciesList.length < totalResults && (
            <div className="mt-10 text-center">
              <button
                type="button"
                disabled={loadingMore}
                onClick={handleLoadMore}
                className="inline-flex items-center gap-2 px-7 py-3 text-sm font-medium bg-[#102A20] text-[#FAFAF5] hover:bg-[#1a3e30] disabled:opacity-60 rounded-sm transition-colors cursor-pointer"
              >
                {loadingMore ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-[#D6AC63]" />
                    <span>Loading More Species...</span>
                  </>
                ) : (
                  <span>Load More Global Species</span>
                )}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
