import type { AppRoute } from '../utils/navigation';

interface FooterProps {
  onNavigate: (route: AppRoute) => void;
}

const FOOTER_LINKS: Array<{ label: string; route: AppRoute }> = [
  { label: 'Overview', route: '/' },
  { label: 'Species Stories', route: '/species' },
  { label: 'AI Monitoring', route: '/ai-monitoring' },
  { label: 'Observatory', route: '/dashboard' },
  { label: 'Conservation', route: '/conservation' },
];

export function Footer({ onNavigate }: FooterProps) {
  const handleClick = (
    e: React.MouseEvent<HTMLAnchorElement>,
    route: AppRoute
  ) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
      return;
    }
    e.preventDefault();
    onNavigate(route);
  };

  return (
    <footer className="bg-gradient-to-b from-[#102A20] to-[#091711] text-[#D7CEB8] border-t border-[#D7CEB8]/15">
      <div className="max-w-7xl mx-auto px-6 lg:px-10 py-16 lg:py-20">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-10 pb-14 border-b border-[#D7CEB8]/15">
          <div className="md:col-span-5">
            <p className="font-serif text-3xl font-medium text-[#FAFAF5] mb-3">
              WildGuard AI
            </p>
            <p className="text-sm leading-relaxed text-[#D7CEB8]/80 max-w-sm">
              Where technology protects the wild. Built to pair non-invasive wildlife
              sensing and FastAPI computer-vision pipelines with Gemini ecological
              knowledge.
            </p>
          </div>

          <div className="md:col-span-2">
            <h4 className="text-xs font-medium uppercase tracking-[0.18em] text-[#D6AC63] mb-4">
              Navigation
            </h4>
            <ul className="space-y-2.5 text-sm">
              {FOOTER_LINKS.map((item) => (
                <li key={item.route}>
                  <a
                    href={item.route}
                    onClick={(e) => handleClick(e, item.route)}
                    className="hover:text-[#FAFAF5] transition-colors"
                  >
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          <div className="md:col-span-3">
            <h4 className="text-xs font-medium uppercase tracking-[0.18em] text-[#D6AC63] mb-4">
              AI Capabilities
            </h4>
            <ul className="space-y-2.5 text-sm text-[#D7CEB8]/85">
              <li>Animal Detection</li>
              <li>Species Classification</li>
              <li>Behavior Recognition</li>
              <li>Acoustic Intelligence</li>
              <li>Wildlife Knowledge Assistant</li>
            </ul>
          </div>

          <div className="md:col-span-2">
            <h4 className="text-xs font-medium uppercase tracking-[0.18em] text-[#D6AC63] mb-4">
              Architecture
            </h4>
            <p className="text-xs leading-relaxed text-[#D7CEB8]/75">
              Ready for Python FastAPI vision &amp; bioacoustic model endpoints alongside
              Gemini behavior intelligence.
            </p>
          </div>
        </div>

        <div className="pt-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <p className="font-serif italic text-lg sm:text-xl text-[#F3F0E5]">
            “The future of wildlife begins with understanding.”
          </p>
          <p className="text-xs text-[#D7CEB8]/60">
            WildGuard AI · Conservation Intelligence Platform
          </p>
        </div>
      </div>
    </footer>
  );
}

