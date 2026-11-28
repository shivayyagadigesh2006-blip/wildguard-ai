import { ArrowUpRight } from 'lucide-react';
import { motion } from 'motion/react';
import type { AppRoute } from '../utils/navigation';

interface OverviewDirectorySectionProps {
  onNavigate: (route: AppRoute) => void;
}

const EXPEDITION_PAGES: Array<{
  index: string;
  route: AppRoute;
  eyebrow: string;
  title: string;
  summary: string;
  cta: string;
}> = [
  {
    index: '01',
    route: '/ai-monitoring',
    eyebrow: 'Multimodal Systems & 3D Terrain',
    title: 'AI Monitoring & Bio-Telemetry',
    summary:
      'Explore the five-layer computer-vision and bioacoustic architecture alongside an interactive 3D rainforest corridor.',
    cta: 'Open AI Monitoring',
  },
  {
    index: '02',
    route: '/species',
    eyebrow: 'Field Ethnography',
    title: 'Species Stories',
    summary:
      'Step inside misty bamboo trails, elephant migration ridges, and emergent hornbill canopies with filterable species narratives.',
    cta: 'Explore Species',
  },
  {
    index: '03',
    route: '/dashboard',
    eyebrow: 'Real-Time Vision',
    title: 'Live Camera Observatory',
    summary:
      'Stream from a live device camera or upload field photographs for automated bounding-box detection and Gemini behavior briefings.',
    cta: 'Launch Dashboard',
  },
  {
    index: '04',
    route: '/conservation',
    eyebrow: 'Stewardship Philosophy',
    title: 'Conservation Mission',
    summary:
      'Discover how non-invasive wildlife observation supports field biologists, corridor connectivity, and peaceful coexistence.',
    cta: 'Read Conservation',
  },
];

const EASE_CINEMATIC: [number, number, number, number] = [0.16, 1, 0.3, 1];

export function OverviewDirectorySection({ onNavigate }: OverviewDirectorySectionProps) {
  return (
    <section className="bg-[#091711] text-[#FAFAF5] py-20 lg:py-28 border-t border-[#D7CEB8]/12">
      <div className="max-w-7xl mx-auto px-6 lg:px-10">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 'some' }}
          transition={{ duration: 0.65, ease: EASE_CINEMATIC }}
          className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-12 border-b border-[#D7CEB8]/15"
        >
          <div className="max-w-2xl">
            <p className="text-xs font-medium tracking-[0.22em] uppercase text-[#D6AC63] mb-3">
              Field Dispatch Index
            </p>
            <h2 className="font-serif text-4xl sm:text-5xl font-medium leading-tight text-[#FAFAF5]">
              Navigate the Conservation Observatory.
            </h2>
          </div>
          <p className="text-sm text-[#D7CEB8]/80 max-w-md leading-relaxed">
            Each discipline of WildGuard AI lives on its own dedicated page—from species
            storytelling and 3D habitat mapping to live camera detection.
          </p>
        </motion.div>

        <div className="mt-12 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-px bg-[#D7CEB8]/12 border border-[#D7CEB8]/12">
          {EXPEDITION_PAGES.map((item, idx) => (
            <motion.button
              key={item.route}
              type="button"
              initial={{ opacity: 0, y: 22 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 'some' }}
              transition={{ duration: 0.55, delay: idx * 0.08, ease: EASE_CINEMATIC }}
              whileHover={{ y: -3 }}
              whileTap={{ scale: 0.99 }}
              onClick={() => onNavigate(item.route)}
              className="group relative text-left bg-[#091711] hover:bg-[#102A20] p-7 flex flex-col justify-between min-h-[270px] transition-colors duration-300 cursor-pointer focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#D6AC63]"
            >
              <span
                aria-hidden="true"
                className="absolute top-0 left-0 right-0 h-[2px] bg-[#D6AC63] scale-x-0 group-hover:scale-x-100 origin-left transition-transform duration-300"
              />
              <div>
                <div className="flex items-center justify-between gap-3 mb-6">
                  <span className="font-mono text-xs text-[#D6AC63]">{item.index}</span>
                  <span className="text-[11px] uppercase tracking-[0.14em] text-[#81966A]">
                    {item.eyebrow}
                  </span>
                </div>
                <h3 className="font-serif text-2xl font-medium text-[#FAFAF5] mb-3 group-hover:text-[#D6AC63] transition-colors">
                  {item.title}
                </h3>
                <p className="text-sm leading-relaxed text-[#D7CEB8]/80">{item.summary}</p>
              </div>

              <span className="mt-8 inline-flex items-center gap-1.5 text-xs font-medium text-[#D6AC63] group-hover:text-[#FAFAF5] transition-colors">
                <span>{item.cta}</span>
                <ArrowUpRight className="w-3.5 h-3.5 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </span>
            </motion.button>
          ))}
        </div>
      </div>
    </section>
  );
}

