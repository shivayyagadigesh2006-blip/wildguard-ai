import { useState } from 'react';
import { motion } from 'motion/react';
import { AI_CAPABILITIES } from '../data/wildlifeCatalog';
import type { AICapability } from '../types/wildlife';

interface CapabilitiesSectionProps {
  onOpenDashboard: () => void;
}

const EASE = [0.16, 1, 0.3, 1] as const;

function CapabilityIcon({ iconKey }: { iconKey: AICapability['iconKey'] }) {
  switch (iconKey) {
    case 'detection':
      return (
        <svg viewBox="0 0 32 32" fill="none" className="w-7 h-7" aria-hidden="true">
          <path
            d="M4 10V6a2 2 0 0 1 2-2h4M22 4h4a2 2 0 0 1 2 2v4M28 22v4a2 2 0 0 1-2 2h-4M10 28H6a2 2 0 0 1-2-2v-4"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
          <circle cx="16" cy="16" r="5" stroke="#D6AC63" strokeWidth="1.4" />
          <circle cx="16" cy="16" r="1.5" fill="#D6AC63" />
        </svg>
      );
    case 'classification':
      return (
        <svg viewBox="0 0 32 32" fill="none" className="w-7 h-7" aria-hidden="true">
          <path
            d="M16 4l10 5.5v13L16 28 6 22.5v-13L16 4z"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <path
            d="M16 15.5L26 9.5M16 15.5L6 9.5M16 15.5V28"
            stroke="#D6AC63"
            strokeWidth="1.3"
          />
        </svg>
      );
    case 'behavior':
      return (
        <svg viewBox="0 0 32 32" fill="none" className="w-7 h-7" aria-hidden="true">
          <path
            d="M4 22c4-8 8-12 12-6s8 4 12-6"
            stroke="#D6AC63"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <circle cx="8" cy="15" r="2.2" stroke="currentColor" strokeWidth="1.3" />
          <circle cx="24" cy="12" r="2.2" stroke="currentColor" strokeWidth="1.3" />
          <path d="M4 27h24" stroke="currentColor" strokeWidth="1.2" opacity="0.45" />
        </svg>
      );
    case 'acoustic':
      return (
        <svg viewBox="0 0 32 32" fill="none" className="w-7 h-7" aria-hidden="true">
          <path
            d="M5 16h3M11 10v12M16 6v20M21 11v10M26 14v4"
            stroke="#D6AC63"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <circle cx="16" cy="16" r="12" stroke="currentColor" strokeWidth="1.1" opacity="0.3" />
        </svg>
      );
    case 'knowledge':
      return (
        <svg viewBox="0 0 32 32" fill="none" className="w-7 h-7" aria-hidden="true">
          <path
            d="M6 7.5C6 6.1 7.1 5 8.5 5H15v21H8.5C7.1 26 6 24.9 6 23.5V7.5zM26 7.5C26 6.1 24.9 5 23.5 5H17v21h6.5c1.4 0 2.5-1.1 2.5-2.5V7.5z"
            stroke="currentColor"
            strokeWidth="1.4"
          />
          <path
            d="M9.5 11h3M9.5 15h3M19.5 11h3M19.5 15h3"
            stroke="#D6AC63"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </svg>
      );
  }
}

export function CapabilitiesSection({ onOpenDashboard }: CapabilitiesSectionProps) {
  const [activeId, setActiveId] = useState<string>(AI_CAPABILITIES[2].id);
  const activeCapability = AI_CAPABILITIES.find((c) => c.id === activeId);

  return (
    <section
      id="ai-monitoring"
      className="relative bg-gradient-to-b from-[#102A20] via-[#0d2219] to-[#091711] text-[#FAFAF5] py-16 lg:py-20 overflow-hidden"
    >
      <div className="max-w-7xl mx-auto px-6 lg:px-10">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 'some' }}
          transition={{ duration: 0.55, ease: EASE }}
          className="flex flex-col lg:flex-row lg:items-end justify-between gap-8 pb-14 border-b border-[#D7CEB8]/15"
        >
          <div className="max-w-2xl">
            <p className="text-xs font-medium tracking-[0.22em] uppercase text-[#D6AC63] mb-4">
              Multimodal Architecture
            </p>
            <h2 className="font-serif text-4xl sm:text-5xl lg:text-6xl font-medium leading-[1.06] text-[#FAFAF5]">
              Nature, Observed Through Intelligence.
            </h2>
          </div>

          <p className="text-sm sm:text-base text-[#D7CEB8] max-w-md leading-relaxed">
            Five modular AI layers engineered to pair Python FastAPI computer-vision
            and bioacoustic inference models with live Gemini ethology synthesis.
          </p>
        </motion.div>

        {/* 5 Editorial Capability Panels */}
        <div className="mt-14 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-px bg-[#D7CEB8]/12 border border-[#D7CEB8]/12">
          {AI_CAPABILITIES.map((cap, idx) => {
            const isSelected = activeId === cap.id;
            return (
              <motion.button
                key={cap.id}
                type="button"
                initial={{ opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 'some' }}
                transition={{ duration: 0.5, delay: idx * 0.06, ease: EASE }}
                onMouseEnter={() => setActiveId(cap.id)}
                onFocus={() => setActiveId(cap.id)}
                onClick={() => setActiveId(cap.id)}
                className={`group relative overflow-hidden text-left p-7 transition-colors duration-300 flex flex-col justify-between min-h-[320px] cursor-pointer focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#D6AC63] ${
                  isSelected
                    ? 'bg-[#102A20]'
                    : 'bg-[#091711] hover:bg-[#0f261c]'
                }`}
              >
                {isSelected && (
                  <motion.div
                    layoutId="capability-active-accent"
                    transition={{ type: 'spring', stiffness: 360, damping: 32 }}
                    className="absolute top-0 inset-x-0 h-[2px] bg-[#D6AC63]"
                  />
                )}

                <div>
                  <div className="flex items-center justify-between gap-3 mb-8">
                    <span className="font-mono text-xs tabular-nums text-[#D6AC63]">
                      {cap.index}
                    </span>
                    <div className="text-[#D7CEB8] group-hover:text-[#FAFAF5] transition-transform duration-300 group-hover:scale-110">
                      <CapabilityIcon iconKey={cap.iconKey} />
                    </div>
                  </div>

                  <h3 className="font-serif text-2xl font-medium text-[#FAFAF5] mb-2 leading-snug">
                    {cap.title}
                  </h3>
                  <p className="text-xs text-[#81966A] mb-4">{cap.subtitle}</p>
                  <p className="text-sm leading-relaxed text-[#D7CEB8]/85">
                    {cap.description}
                  </p>
                </div>

                <div className="pt-6 mt-6 border-t border-[#D7CEB8]/12">
                  <p className="text-[11px] font-medium text-[#D6AC63] mb-1">
                    {cap.backendReadiness}
                  </p>
                  <p className="font-mono text-[11px] text-[#D7CEB8]/65">
                    {cap.endpointHint}
                  </p>
                </div>
              </motion.button>
            );
          })}
        </div>

        {/* Focused Capability Detail Bar */}
        <motion.div
          key={activeId}
          initial={{ opacity: 0.6, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, ease: EASE }}
          className="mt-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4 py-5 px-6 bg-[#091711]/80 border border-[#D7CEB8]/15"
        >
          <div className="text-sm text-[#D7CEB8]">
            <span className="text-[#FAFAF5] font-medium">
              {activeCapability?.title}:
            </span>{' '}
            <span>{activeCapability?.backendReadiness}</span>
          </div>
          <motion.button
            type="button"
            whileHover={{ x: 3 }}
            onClick={onOpenDashboard}
            className="text-xs font-medium text-[#D6AC63] hover:text-[#FAFAF5] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Test Gemini Behavior &amp; Knowledge Engine →
          </motion.button>
        </motion.div>
      </div>
    </section>
  );
}
