import { useEffect, useState } from 'react';
import { Menu, X } from 'lucide-react';
import type { AppRoute } from '../utils/navigation';

interface NavbarProps {
  currentRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
}

const NAV_LINKS: Array<{ label: string; route: AppRoute }> = [
  { label: 'Overview', route: '/' },
  { label: 'AI Monitoring', route: '/ai-monitoring' },
  { label: 'Species', route: '/species' },
  { label: 'Conservation', route: '/conservation' },
];

export function Navbar({ currentRoute, onNavigate }: NavbarProps) {
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 36);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const handleRouteClick = (
    e: React.MouseEvent<HTMLAnchorElement>,
    route: AppRoute
  ) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
      return;
    }
    e.preventDefault();
    setMobileOpen(false);
    onNavigate(route);
  };

  const solidHeader = currentRoute !== '/' || scrolled || mobileOpen;

  return (
    <header
      className={`fixed top-0 left-0 right-0 z-50 transition-colors duration-300 ${
        solidHeader
          ? 'bg-[#091711]/95 border-b border-[#D7CEB8]/12'
          : 'bg-gradient-to-b from-[#091711]/85 to-transparent'
      }`}
    >
      <div className="max-w-7xl mx-auto px-6 lg:px-10 h-16 md:h-20 flex items-center justify-between gap-8">
        {/* Zone 1: Single text element wordmark */}
        <a
          href="/"
          onClick={(e) => handleRouteClick(e, '/')}
          className="font-serif text-xl sm:text-2xl font-semibold tracking-tight text-[#FAFAF5] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D6AC63]"
        >
          WildGuard AI
        </a>

        {/* Zone 2: 4 concise single-line text nav links */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-8 text-sm font-normal text-[#D7CEB8]"
        >
          {NAV_LINKS.map((link) => {
            const isActive = currentRoute === link.route;
            return (
              <a
                key={link.route}
                href={link.route}
                aria-current={isActive ? 'page' : undefined}
                onClick={(e) => handleRouteClick(e, link.route)}
                className={`relative py-1 whitespace-nowrap shrink-0 transition-colors duration-200 after:content-[''] after:absolute after:left-0 after:bottom-0 after:h-[1px] after:bg-[#D6AC63] after:transition-all after:duration-200 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D6AC63] ${
                  isActive
                    ? 'text-[#FAFAF5] after:w-full'
                    : 'text-[#D7CEB8] hover:text-[#FAFAF5] after:w-0 hover:after:w-full'
                }`}
              >
                {link.label}
              </a>
            );
          })}
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              onNavigate('/dashboard');
            }}
            aria-current={currentRoute === '/dashboard' ? 'page' : undefined}
            className={`hidden sm:inline-flex items-center justify-center px-5 py-2.5 text-xs font-medium tracking-wide rounded-sm transition-colors duration-200 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FAFAF5] ${
              currentRoute === '/dashboard'
                ? 'bg-[#FAFAF5] text-[#091711]'
                : 'text-[#091711] bg-[#D6AC63] hover:bg-[#e1bc79]'
            }`}
          >
            Launch Dashboard
          </button>

          <button
            type="button"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((prev) => !prev)}
            className="md:hidden inline-flex items-center justify-center w-11 h-11 text-[#FAFAF5] border border-[#D7CEB8]/20 rounded-sm hover:border-[#D6AC63]/60 transition-colors cursor-pointer"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <div className="md:hidden bg-[#091711] border-t border-[#D7CEB8]/12 px-6 py-6">
          <nav aria-label="Mobile navigation" className="flex flex-col gap-4">
            {NAV_LINKS.map((link) => {
              const isActive = currentRoute === link.route;
              return (
                <a
                  key={link.route}
                  href={link.route}
                  aria-current={isActive ? 'page' : undefined}
                  onClick={(e) => handleRouteClick(e, link.route)}
                  className={`py-2 text-base font-medium border-b border-[#D7CEB8]/10 transition-colors ${
                    isActive
                      ? 'text-[#D6AC63]'
                      : 'text-[#F3F0E5] hover:text-[#D6AC63]'
                  }`}
                >
                  {link.label}
                </a>
              );
            })}
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onNavigate('/dashboard');
              }}
              className="mt-2 w-full py-3 text-sm font-medium text-[#091711] bg-[#D6AC63] hover:bg-[#e1bc79] rounded-sm transition-colors cursor-pointer"
            >
              Launch Dashboard
            </button>
          </nav>
        </div>
      )}
    </header>
  );
}

