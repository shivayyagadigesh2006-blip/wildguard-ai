import { useEffect, useMemo } from 'react';
import { CircleMarker, MapContainer, Popup, TileLayer, useMap } from 'react-leaflet';
import type { MonitoringRecord, ObservationLocation } from '../types/wildlife';
import { groupObservationLocations } from '../utils/wildlifeAnalytics';
import 'leaflet/dist/leaflet.css';

type MapPoint = [number, number];

interface WildlifeLocationMapProps {
  records: MonitoringRecord[];
  currentLocation: ObservationLocation | null;
  locationStatus: 'idle' | 'requesting' | 'ready' | 'unavailable';
  locationError: string | null;
  onRequestLocation: (force?: boolean) => Promise<ObservationLocation | null>;
}

function MapViewport({ center, zoom }: { center: MapPoint; zoom: number }) {
  const map = useMap();

  useEffect(() => {
    map.setView(center, zoom, { animate: true });
  }, [center, map, zoom]);

  return null;
}

export function WildlifeLocationMap({
  records,
  currentLocation,
  locationStatus,
  locationError,
  onRequestLocation,
}: WildlifeLocationMapProps) {
  const detectionGroups = useMemo(() => groupObservationLocations(records), [records]);

  const center: MapPoint = detectionGroups[0]?.position ?? (
    currentLocation
      ? [currentLocation.latitude, currentLocation.longitude]
      : [20, 0]
  );
  const zoom = detectionGroups.length > 0 || currentLocation ? 12 : 2;
  const hasCurrentDetection = detectionGroups.some(
    (group) =>
      group.position[0].toFixed(3) === currentLocation?.latitude.toFixed(3) &&
      group.position[1].toFixed(3) === currentLocation?.longitude.toFixed(3)
  );

  return (
    <section className="mt-10 border border-[#D7CEB8]/15 bg-[#102A20]/45 p-6 sm:p-8">
      <div className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-[#D6AC63]">
            Browser GPS · OpenStreetMap
          </p>
          <h3 className="mt-1 font-serif text-2xl text-[#FAFAF5]">
            Detected Animal Locations
          </h3>
          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-[#D7CEB8]/75">
            Sightings are pinned at your browser’s location. Nearby detections are grouped;
            GPS coordinates stay in this browser and are not sent to the detection API.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void onRequestLocation(true)}
          disabled={locationStatus === 'requesting'}
          className="inline-flex shrink-0 items-center justify-center gap-2 border border-[#D6AC63]/60 px-4 py-2 text-xs text-[#D6AC63] transition-colors hover:bg-[#D6AC63]/10 disabled:cursor-wait disabled:opacity-60"
        >
          {locationStatus === 'requesting'
            ? 'Getting browser GPS…'
            : locationStatus === 'ready'
              ? 'Refresh GPS'
              : 'Enable browser GPS'}
        </button>
      </div>

      {locationError && (
        <p role="status" className="mb-4 text-xs leading-relaxed text-amber-200">
          {locationError} Animal detection will continue, but detections without GPS will not
          appear on the map.
        </p>
      )}

      <div
        role="region"
        aria-label="Map of detected animal locations"
        className="relative z-0 h-[320px] overflow-hidden border border-[#D7CEB8]/20 sm:h-[400px]"
      >
        <MapContainer
          center={center}
          zoom={zoom}
          scrollWheelZoom
          className="h-full w-full bg-[#102A20]"
        >
          <MapViewport center={center} zoom={zoom} />
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          {detectionGroups.map((group) => (
            <CircleMarker
              key={group.key}
              center={group.position}
              radius={9}
              pathOptions={{
                color: '#091711',
                fillColor: '#D6AC63',
                fillOpacity: 0.95,
                weight: 2,
              }}
            >
              <Popup>
                <div className="space-y-1 text-sm">
                  <strong>{group.species.join(', ')}</strong>
                  <p>{group.observationCount} observation(s) at this location</p>
                  <p>Last detected: {group.latestTimestamp}</p>
                  <p>GPS accuracy: about {Math.round(group.accuracyMeters)} m</p>
                </div>
              </Popup>
            </CircleMarker>
          ))}
          {currentLocation && !hasCurrentDetection && (
            <CircleMarker
              center={[currentLocation.latitude, currentLocation.longitude]}
              radius={7}
              pathOptions={{
                color: '#091711',
                fillColor: '#69B7C7',
                fillOpacity: 0.9,
                weight: 2,
              }}
            >
              <Popup>Current browser location; no detection recorded here yet.</Popup>
            </CircleMarker>
          )}
        </MapContainer>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#D7CEB8]/65">
        <span>
          {detectionGroups.length
            ? `${detectionGroups.length} mapped location(s) from this session`
            : locationStatus === 'ready'
              ? 'GPS is ready; detected animals will be mapped here.'
              : 'Enable browser GPS to map new detections.'}
        </span>
        <span>Map tiles © OpenStreetMap contributors</span>
      </div>
    </section>
  );
}
