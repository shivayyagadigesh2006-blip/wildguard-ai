import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { Navbar } from './components/Navbar';
import { HeroSection } from './components/HeroSection';
import { OverviewDirectorySection } from './components/OverviewDirectorySection';
import { PageBackdropBanner } from './components/PageBackdropBanner';
import { SpeciesDatabase } from './components/SpeciesDatabase';
import { StorytellingSection } from './components/StorytellingSection';
import { CapabilitiesSection } from './components/CapabilitiesSection';
import { Habitat3DObservatory } from './components/Habitat3DObservatory';
import { MonitoringDashboard } from './components/MonitoringDashboard';
import { ConservationImpactSection } from './components/ConservationImpactSection';
import { Footer } from './components/Footer';
import { WILDLIFE_STORIES } from './data/wildlifeCatalog';
import type { LiveDetectionResult, MonitoringRecord } from './types/wildlife';
import { parsePersistedDetectionPage } from './utils/wildlifeAnalytics';
import { apiUrl } from './utils/api';
import {
  getPageTitle,
  resolveRoute,
  type AppRoute,
} from './utils/navigation';

function mergeRecords(
  current: MonitoringRecord[],
  incoming: MonitoringRecord[],
  prepend: boolean
): MonitoringRecord[] {
  const combined = prepend ? [...incoming, ...current] : [...current, ...incoming];
  const seen = new Set<string>();
  return combined.filter((record) => {
    if (seen.has(record.id)) return false;
    seen.add(record.id);
    return true;
  });
}

export default function App() {
  const [route, setRoute] = useState<AppRoute>(() =>
    resolveRoute(window.location.pathname, window.location.search)
  );
  const [records, setRecords] = useState<MonitoringRecord[]>([]);
  const [lastDetection, setLastDetection] = useState<LiveDetectionResult | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [nextHistoryCursor, setNextHistoryCursor] = useState<string | null>(null);

  const navigate = useCallback((nextRoute: AppRoute) => {
    if (window.location.pathname !== nextRoute || window.location.search) {
      window.history.pushState(null, '', nextRoute);
    }
    setRoute(nextRoute);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setRoute(resolveRoute(window.location.pathname, window.location.search));
      window.scrollTo({ top: 0, behavior: 'auto' });
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    document.title = getPageTitle(route);
  }, [route]);

  const loadSavedDetections = useCallback(
    async (cursor: string | null, prepend: boolean) => {
      setHistoryLoading(true);
      setHistoryError(null);
      try {
        const query = new URLSearchParams({ limit: '100' });
        if (cursor) query.set('cursor', cursor);
        const response = await fetch(
          apiUrl(`/api/wildlife/detections?${query.toString()}`)
        );
        const payload: unknown = await response.json();
        if (!response.ok) {
          const errorMessage =
            payload !== null &&
            typeof payload === 'object' &&
            'error' in payload &&
            typeof payload.error === 'string'
              ? payload.error
              : `Unable to load saved detections (HTTP ${response.status}).`;
          throw new Error(errorMessage);
        }

        const page = parsePersistedDetectionPage(payload);
        if (!page) {
          throw new Error('Detection history service returned an invalid response.');
        }
        setRecords((current) => mergeRecords(current, page.records, prepend));
        setNextHistoryCursor(page.nextCursor);
      } catch (error) {
        setHistoryError(
          error instanceof Error ? error.message : 'Unable to load saved detections.'
        );
      } finally {
        setHistoryLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (route === '/dashboard') {
      void loadSavedDetections(null, true);
    }
  }, [loadSavedDetections, route]);

  const handleLoadMoreDetections = useCallback(() => {
    if (nextHistoryCursor) {
      void loadSavedDetections(nextHistoryCursor, false);
    }
  }, [loadSavedDetections, nextHistoryCursor]);

  const handleAddRecord = useCallback((record: MonitoringRecord) => {
    setRecords((prev) => mergeRecords(prev, [record], true));
  }, []);

  const handleDetectionResult = useCallback((result: LiveDetectionResult | null) => {
    setLastDetection(result);
  }, []);

  // Distinct wildlife photography backdrops for each dedicated page
  const elephantBackdrop = WILDLIFE_STORIES[1].imageUrl;
  const leopardBackdrop = WILDLIFE_STORIES[2].imageUrl;
  const deerBackdrop = WILDLIFE_STORIES[3].imageUrl;
  const hornbillBackdrop = WILDLIFE_STORIES[4].imageUrl;

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-[#091711] text-[#FAFAF5] flex flex-col">
        <Navbar currentRoute={route} onNavigate={navigate} />

        <main className="flex-1">
          <AnimatePresence mode="wait">
            <motion.div
              key={route}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
            >
              {route === '/' && (
                <>
                  <HeroSection
                    onExploreIntelligence={() => navigate('/ai-monitoring')}
                    onDiscoverMission={() => navigate('/conservation')}
                  />
                  <OverviewDirectorySection onNavigate={navigate} />
                </>
              )}

              {route === '/ai-monitoring' && (
                <>
                  <PageBackdropBanner
                    imageUrl={leopardBackdrop}
                    imageAlt="Indian leopard resting on a mossy emerald rainforest branch"
                    eyebrow="AI Monitoring & Spatial Telemetry"
                    title="Observing the Canopy Without Intrusion."
                    subtitle="Five modular computer-vision and bioacoustic layers paired with a live 3D rainforest corridor observatory."
                    photoCreditScientific="Panthera pardus fusca"
                    photoCreditRegion="Satpura & Sahyadri Canopy"
                  />
                  <CapabilitiesSection onOpenDashboard={() => navigate('/dashboard')} />
                  <Habitat3DObservatory />
                </>
              )}

              {route === '/species' && (
                <>
                  <PageBackdropBanner
                    imageUrl={deerBackdrop}
                    imageAlt="Chital spotted deer grazing across a sunlit forest clearing"
                    eyebrow="Global Wildlife & Field Stories"
                    title="Every Species Across Earth’s Biomes."
                    subtitle="Explore our client-side searchable species database, flagship rainforest field stories, and a live global wildlife atlas spanning Earth’s taxonomic classes."
                    photoCreditScientific="Axis axis"
                    photoCreditRegion="Central Indian Sal Glades"
                  />
                  <SpeciesDatabase onOpenObservatory={() => navigate('/dashboard')} />
                  <StorytellingSection onOpenObservatory={() => navigate('/dashboard')} />
                </>
              )}

              {route === '/conservation' && (
                <>
                  <PageBackdropBanner
                    imageUrl={elephantBackdrop}
                    imageAlt="Asian elephant standing in a misty dawn rainforest corridor"
                    eyebrow="Conservation Mission & Stewardship"
                    title="Protecting Corridors Through Understanding."
                    subtitle="How non-invasive sensing, movement intelligence, and ecological context empower rangers and biologists in the field."
                    photoCreditScientific="Elephas maximus"
                    photoCreditRegion="Nilgiri Biosphere Corridor"
                  />
                  <ConservationImpactSection onOpenDashboard={() => navigate('/dashboard')} />
                </>
              )}

              {route === '/dashboard' && (
                <>
                  <PageBackdropBanner
                    imageUrl={hornbillBackdrop}
                    imageAlt="Great hornbill perched high in an emergent rainforest canopy"
                    eyebrow="Live Conservation Observatory"
                    title="Real-Time Camera & Visual Wildlife Detection."
                    subtitle="Stream from your live camera or upload field frames for automated bounding-box localization and Gemini behavioral synthesis."
                    photoCreditScientific="Buceros bicornis"
                    photoCreditRegion="Eastern Himalayan Rainforests"
                    compact
                  />
                  <MonitoringDashboard
                    records={records}
                    onAddRecord={handleAddRecord}
                    detection={lastDetection}
                    onDetectionResult={handleDetectionResult}
                    historyError={historyError}
                    historyLoading={historyLoading}
                    hasMoreHistory={nextHistoryCursor !== null}
                    onLoadMoreHistory={handleLoadMoreDetections}
                  />
                </>
              )}
            </motion.div>
          </AnimatePresence>
        </main>

        <Footer onNavigate={navigate} />
      </div>
    </MotionConfig>
  );
}
