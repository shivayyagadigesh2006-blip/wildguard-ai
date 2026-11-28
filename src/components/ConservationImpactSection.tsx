import { useState } from 'react';
import { motion } from 'motion/react';
import { ArrowUpRight } from 'lucide-react';
import { WILDLIFE_STORIES } from '../data/wildlifeCatalog';

interface ConservationImpactSectionProps {
  onOpenDashboard?: () => void;
}

const EASE = [0.16, 1, 0.3, 1] as const;

const IMPACT_THEMES = [
  {
    index: '01',
    title: 'Observe biodiversity.',
    description:
      'Transform scattered camera-trap frames and forest audio sweeps into structured, searchable ecological records across seasons.',
  },
  {
    index: '02',
    title: 'Understand animal behavior.',
    description:
      'Pair species classification outputs with Gemini ethological knowledge to recognize foraging shifts, nocturnal transit, and vigilance cues.',
  },
  {
    index: '03',
    title: 'Support conservation decisions.',
    description:
      'Equip field biologists and reserve planners with clear habitat corridor context to prioritize peaceful coexistence and landscape connectivity.',
  },
];

export function ConservationImpactSection({
  onOpenDashboard,
}: ConservationImpactSectionProps) {
  const [imgError, setImgError] = useState(false);
  const elephantImage = WILDLIFE_STORIES[1].imageUrl;

  return (
    <section
      id="conservation"
      className="bg-[#F3F0E5] text-[#102A20] py-16 lg:py-24 overflow-hidden"
    >
      <div className="max-w-7xl mx-auto px-6 lg:px-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-stretch">
          <motion.div
            initial={{ opacity: 0, x: -18 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true, amount: 'some' }}
            transition={{ duration: 0.65, ease: EASE }}
            className="lg:col-span-6 relative overflow-hidden min-h-[380px] bg-[#102A20]"
          >
            {!imgError ? (
              <img
                src={elephantImage}
                alt="Asian elephant standing in misty dawn rainforest corridor"
                referrerPolicy="no-referrer"
                loading="lazy"
                onError={() => setImgError(true)}
                className="w-full h-full object-cover transition-transform duration-700 hover:scale-105"
              />
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-[#102A20] to-[#526B45]" />
            )}
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-[#091711]/75 via-transparent to-transparent"
            />
            <p className="absolute bottom-6 left-6 right-6 text-xs tracking-wide text-[#F3F0E5]">
              <span className="italic font-serif text-sm text-[#D6AC63]">
                Elephas maximus
              </span>
              <span className="mx-2 text-[#D7CEB8]/60">·</span>
              <span>Non-invasive corridor observation at first light</span>
            </p>
          </motion.div>

          <div className="lg:col-span-6 flex flex-col justify-between py-2">
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 'some' }}
              transition={{ duration: 0.6, ease: EASE }}
            >
              <p className="text-xs font-medium tracking-[0.22em] uppercase text-[#526B45] mb-4">
                Conservation Philosophy
              </p>
              <h2 className="font-serif text-4xl sm:text-5xl lg:text-6xl font-medium leading-[1.06] text-[#102A20] mb-6">
                Technology in Service of the Wild.
              </h2>
              <p className="text-base leading-relaxed text-[#102A20]/80 max-w-xl mb-10">
                Artificial intelligence is most meaningful when it listens quietly to the
                forest. WildGuard AI is designed to assist researchers, park rangers, and
                environmental storytellers without disturbing the habitats they safeguard.
              </p>
            </motion.div>

            <div className="divide-y divide-[#102A20]/15 border-t border-b border-[#102A20]/15">
              {IMPACT_THEMES.map((theme, idx) => (
                <motion.div
                  key={theme.index}
                  initial={{ opacity: 0, y: 14 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 'some' }}
                  transition={{ duration: 0.5, delay: idx * 0.08, ease: EASE }}
                  className="py-5 flex gap-5 items-start"
                >
                  <span className="font-mono text-xs text-[#526B45] pt-1">
                    {theme.index}
                  </span>
                  <div>
                    <h3 className="font-serif text-2xl font-medium text-[#102A20] mb-1">
                      {theme.title}
                    </h3>
                    <p className="text-sm leading-relaxed text-[#102A20]/75">
                      {theme.description}
                    </p>
                  </div>
                </motion.div>
              ))}
            </div>

            {onOpenDashboard && (
              <div className="mt-8">
                <motion.button
                  type="button"
                  whileHover={{ y: -2 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={onOpenDashboard}
                  className="inline-flex items-center gap-2 px-6 py-3 text-sm font-medium bg-[#102A20] text-[#FAFAF5] hover:bg-[#1a3e30] rounded-sm transition-colors cursor-pointer"
                >
                  <span>Open Live Camera Observatory</span>
                  <ArrowUpRight className="w-4 h-4 text-[#D6AC63]" />
                </motion.button>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

