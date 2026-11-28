import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  Camera,
  CameraOff,
  Loader2,
  RefreshCw,
  Scan,
  Search,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import type {
  LiveDetectionResult,
  MonitoringRecord,
  ObservationLocation,
  SpeciesFilterKey,
} from '../types/wildlife';
import { WildlifeLocationMap } from './WildlifeLocationMap';
import {
  buildTelemetrySummary,
  filterAnalysisRecords,
  formatConfidenceLabel,
  parseLiveDetectionResponse,
  validateMediaFile,
} from '../utils/wildlifeAnalytics';
import { apiUrl } from '../utils/api';

type InputMode = 'camera' | 'upload';

interface MonitoringDashboardProps {
  records: MonitoringRecord[];
  onAddRecord: (record: MonitoringRecord) => void;
  detection: LiveDetectionResult | null;
  onDetectionResult: (result: LiveDetectionResult | null) => void;
  historyError: string | null;
  historyLoading: boolean;
  hasMoreHistory: boolean;
  onLoadMoreHistory: () => void;
}

export function MonitoringDashboard({
  records,
  onAddRecord,
  detection,
  onDetectionResult,
  historyError,
  historyLoading,
  hasMoreHistory,
  onLoadMoreHistory,
}: MonitoringDashboardProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const captureCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const inFlightRef = useRef(false);
  const locationRequestRef = useRef<Promise<ObservationLocation | null> | null>(null);
  const browserLocationRef = useRef<ObservationLocation | null>(null);

  const [inputMode, setInputMode] = useState<InputMode>('camera');
  const [categoryFilter, setCategoryFilter] = useState<SpeciesFilterKey>('all');
  const [historySearch, setHistorySearch] = useState('');

  // Live Camera state
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [autoDetectEnabled, setAutoDetectEnabled] = useState(false);

  // Upload state
  const [dragOver, setDragOver] = useState(false);
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [uploadedPreviewUrl, setUploadedPreviewUrl] = useState<string | null>(null);
  const [uploadedBase64, setUploadedBase64] = useState<string | null>(null);
  const [uploadedMimeType, setUploadedMimeType] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);

  // Detection & Gemini Briefing state
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [persistenceNotice, setPersistenceNotice] = useState<string | null>(null);
  const [browserLocation, setBrowserLocation] = useState<ObservationLocation | null>(null);
  const [locationStatus, setLocationStatus] = useState<
    'idle' | 'requesting' | 'ready' | 'unavailable'
  >('idle');
  const [locationError, setLocationError] = useState<string | null>(null);

  const summary = useMemo(() => buildTelemetrySummary(records), [records]);
  const filteredRecords = useMemo(
    () => filterAnalysisRecords(records, categoryFilter, historySearch),
    [records, categoryFilter, historySearch]
  );

  const requestBrowserLocation = useCallback((force = false) => {
    const previousLocation = browserLocationRef.current;
    if (
      !force &&
      previousLocation &&
      Date.now() - Date.parse(previousLocation.capturedAt) < 60_000
    ) {
      return Promise.resolve(previousLocation);
    }
    if (locationRequestRef.current) return locationRequestRef.current;
    if (!navigator.geolocation) {
      const message = 'This browser does not support geolocation.';
      setLocationStatus('unavailable');
      setLocationError(message);
      return Promise.resolve(null);
    }

    setLocationStatus('requesting');
    setLocationError(null);
    const locationRequest = new Promise<ObservationLocation | null>((resolve) => {
      try {
        navigator.geolocation.getCurrentPosition(
          (position) => {
            const location: ObservationLocation = {
              latitude: position.coords.latitude,
              longitude: position.coords.longitude,
              accuracyMeters: position.coords.accuracy,
              capturedAt: new Date().toISOString(),
            };
            browserLocationRef.current = location;
            setBrowserLocation(location);
            setLocationStatus('ready');
            setLocationError(null);
            resolve(location);
          },
          (error) => {
            const message =
              error.code === error.PERMISSION_DENIED
                ? 'Location permission was denied. Allow location access in your browser to map detections.'
                : error.code === error.TIMEOUT
                  ? 'Browser GPS timed out. Try enabling location again.'
                  : 'Your browser could not determine a location. Check device location settings.';
            setLocationStatus('unavailable');
            setLocationError(message);
            resolve(null);
          },
          { enableHighAccuracy: true, maximumAge: 30_000, timeout: 10_000 }
        );
      } catch (error) {
        setLocationStatus('unavailable');
        setLocationError(
          error instanceof Error ? error.message : 'Unable to request browser GPS.'
        );
        resolve(null);
      }
    });
    locationRequestRef.current = locationRequest;
    void locationRequest.then(() => {
      if (locationRequestRef.current === locationRequest) {
        locationRequestRef.current = null;
      }
    });
    return locationRequest;
  }, []);

  const stopCamera = useCallback(() => {
    setAutoDetectEnabled(false);
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  const startCamera = useCallback(
    async (requestedFacing: 'environment' | 'user' = facingMode) => {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError(
          'Live camera capture is not supported in this browser environment. Switch to Upload Wildlife Image to analyze a frame.'
        );
        return;
      }

      stopCamera();
      setCameraStarting(true);
      setCameraError(null);

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: requestedFacing },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setCameraActive(true);
        void requestBrowserLocation();
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'Camera access was denied or no camera device was found.';
        setCameraError(
          `Unable to access live camera (${message}). Grant camera permission or use Upload Wildlife Image.`
        );
        setCameraActive(false);
      } finally {
        setCameraStarting(false);
      }
    },
    [facingMode, requestBrowserLocation, stopCamera]
  );

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const runVisualDetection = useCallback(
    async (
      imageBase64: string,
      mimeType: string,
      sourceType: 'camera' | 'upload'
    ) => {
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      setIsAnalyzing(true);
      setApiError(null);
      setPersistenceNotice(null);

      try {
        const currentLocation = browserLocationRef.current;
        const location =
          currentLocation &&
          Date.now() - Date.parse(currentLocation.capturedAt) < 60_000
            ? currentLocation
            : null;
        const response = await fetch(apiUrl('/api/wildlife/detect'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageBase64,
            mimeType,
            sourceType,
            ...(location ? { location } : {}),
          }),
        });

        const payload = await response.json();
        if (!response.ok) {
          throw new Error(
            payload?.error || `Detection request failed with status ${response.status}`
          );
        }

        const result = parseLiveDetectionResponse(JSON.stringify(payload.detection));
        if (!result) {
          throw new Error('Detection service returned an invalid animal result.');
        }
        onDetectionResult(result);

        if (result.animalDetected) {
          setPersistenceNotice(
            payload.persistence?.saved
              ? 'Detection, image, and available GPS location saved to MongoDB.'
              : payload.persistence?.message ||
                  'Detection succeeded, but its data was not saved to MongoDB.'
          );
          const timestampLabel = new Date(
            payload.detectedAt ?? Date.now()
          ).toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          });
          const observationId =
            payload.persistence?.observationId ?? `obs-${Date.now()}`;
          const addObservationRecords = (location: ObservationLocation | null) => {
            for (const [index, animal] of result.animals.entries()) {
              const newRecord: MonitoringRecord = {
                id: `${observationId}-${index}`,
                observationId,
                species: animal.commonName,
                scientificName: animal.scientificName || 'Taxon identified via vision',
                category: animal.category,
                sourceType: sourceType === 'camera' ? 'Live Camera' : 'Image Upload',
                behaviorLabel: animal.observedActivity || 'Observed in Frame',
                confidence: animal.confidence,
                timestampLabel,
                summary: animal.primaryBehaviorSummary,
                iucnStatus: animal.iucnStatus || 'Status Pending',
                animalDetails: animal,
                ...(typeof payload.persistence?.imageUrl === 'string'
                  ? { imageUrl: apiUrl(payload.persistence.imageUrl) }
                  : {}),
                ...(typeof payload.modelName === 'string'
                  ? { modelName: payload.modelName }
                  : {}),
                ...(typeof payload.geminiModel === 'string'
                  ? { geminiModel: payload.geminiModel }
                  : {}),
                ...(location ? { location } : {}),
              };
              onAddRecord(newRecord);
            }
          };

          const currentLocation = browserLocationRef.current;
          if (
            currentLocation &&
            Date.now() - Date.parse(currentLocation.capturedAt) < 60_000
          ) {
            addObservationRecords(currentLocation);
          } else {
            void requestBrowserLocation().then(addObservationRecords);
          }
        }
      } catch (err) {
        setApiError(
          err instanceof Error
            ? err.message
            : 'Unable to run visual wildlife detection.'
        );
      } finally {
        inFlightRef.current = false;
        setIsAnalyzing(false);
      }
    },
    [onAddRecord, onDetectionResult, requestBrowserLocation]
  );

  const captureCameraFrameAndDetect = useCallback(() => {
    const video = videoRef.current;
    const canvas = captureCanvasRef.current;
    if (!video || !canvas || !cameraActive) return;
    if (video.videoWidth === 0 || video.videoHeight === 0) return;

    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    void runVisualDetection(dataUrl, 'image/jpeg', 'camera');
  }, [cameraActive, runVisualDetection]);

  // Continuous live auto-detection loop when camera + autoDetect are active
  useEffect(() => {
    if (!cameraActive || !autoDetectEnabled) return;
    captureCameraFrameAndDetect();
    const intervalId = window.setInterval(() => {
      captureCameraFrameAndDetect();
    }, 3000);
    return () => window.clearInterval(intervalId);
  }, [cameraActive, autoDetectEnabled, captureCameraFrameAndDetect]);

  const handleFileSelected = (file: File | undefined) => {
    if (!file) return;
    setFileError(null);
    const check = validateMediaFile({
      name: file.name,
      type: file.type,
      size: file.size,
    });

    if (!check.valid) {
      setFileError(check.error ?? 'Invalid wildlife image.');
      return;
    }

    void requestBrowserLocation();
    setUploadedFileName(file.name);
    setUploadedMimeType(file.type);
    onDetectionResult(null);

    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : null;
      setUploadedPreviewUrl(result);
      setUploadedBase64(result);
      if (result) {
        void runVisualDetection(result, file.type, 'upload');
      }
    };
    reader.readAsDataURL(file);
  };

  const clearUploadedFile = () => {
    setUploadedFileName(null);
    setUploadedPreviewUrl(null);
    setUploadedBase64(null);
    setUploadedMimeType(null);
    setFileError(null);
    onDetectionResult(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const switchMode = (nextMode: InputMode) => {
    setInputMode(nextMode);
    if (nextMode === 'upload') {
      stopCamera();
    }
  };

  const renderBoundingBox = () => {
    if (!detection || !detection.animalDetected) return null;
    return detection.animals.map((animal, index) => {
      const { ymin, xmin, ymax, xmax } = animal.detectionBox;
      const width = xmax - xmin;
      const height = ymax - ymin;
      if (width <= 15 || height <= 15) return null;

      const badgeInside = ymin < 90;
      return (
        <motion.div
          key={`${animal.commonName}-${index}`}
          aria-label={`Detected ${animal.commonName} bounding region`}
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
          style={{
            top: `${ymin / 10}%`,
            left: `${xmin / 10}%`,
            width: `${width / 10}%`,
            height: `${height / 10}%`,
          }}
          className="pointer-events-none absolute border border-[#D6AC63]/70 shadow-[0_0_0_1px_rgba(9,23,17,0.8)] animate-reticle-lock"
        >
          <span className="absolute -top-[2px] -left-[2px] w-3 h-3 border-t-2 border-l-2 border-[#D6AC63]" />
          <span className="absolute -top-[2px] -right-[2px] w-3 h-3 border-t-2 border-r-2 border-[#D6AC63]" />
          <span className="absolute -bottom-[2px] -left-[2px] w-3 h-3 border-b-2 border-l-2 border-[#D6AC63]" />
          <span className="absolute -bottom-[2px] -right-[2px] w-3 h-3 border-b-2 border-r-2 border-[#D6AC63]" />
          <div
            className={`absolute left-0 bg-[#D6AC63] text-[#091711] px-2 py-0.5 text-[11px] font-mono font-medium whitespace-nowrap ${
              badgeInside ? 'top-1 left-1' : '-top-6'
            }`}
          >
            {animal.commonName} · {animal.confidence.toFixed(1)}%
          </div>
        </motion.div>
      );
    });
  };

  return (
    <section
      id="dashboard"
      className="bg-[#091711] text-[#FAFAF5] py-12 lg:py-16"
    >
      <div className="max-w-7xl mx-auto px-6 lg:px-10">
        {/* Section Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-10 border-b border-[#D7CEB8]/15">
          <div className="max-w-2xl">
            <p className="text-xs font-medium tracking-[0.22em] uppercase text-[#D6AC63] mb-3">
              Live Conservation Observatory
            </p>
            <h2 className="font-serif text-4xl sm:text-5xl font-medium leading-tight text-[#FAFAF5]">
              Live Camera Detection &amp; Gemini Behavior Intelligence
            </h2>
          </div>

          <p className="text-xs text-[#D7CEB8]/85 max-w-md leading-relaxed">
            Animals are detected automatically from your live camera feed or uploaded
            wildlife frames—never manually typed—and enriched with Gemini behavioral and
            conservation insights.
          </p>
        </div>

        {/* 4-Column Live Session KPI Strip (No demo data; starts at 0) */}
        <div className="mt-10 grid grid-cols-2 lg:grid-cols-4 gap-px bg-[#D7CEB8]/12 border border-[#D7CEB8]/12">
          <motion.div
            whileHover={{ y: -2 }}
            transition={{ duration: 0.25 }}
            className="bg-[#102A20]/70 p-6 transition-colors hover:bg-[#102A20]/90"
          >
            <p className="text-xs text-[#D7CEB8]/75 mb-2">Total Live Detections</p>
            <p className="font-mono text-3xl sm:text-4xl font-medium tabular-nums text-[#FAFAF5]">
              {summary.totalDetections}
            </p>
            <p className="mt-1.5 text-xs text-[#81966A]">Recorded in current session</p>
          </motion.div>

          <motion.div
            whileHover={{ y: -2 }}
            transition={{ duration: 0.25 }}
            className="bg-[#102A20]/70 p-6 transition-colors hover:bg-[#102A20]/90"
          >
            <p className="text-xs text-[#D7CEB8]/75 mb-2">Species Identified</p>
            <p className="font-mono text-3xl sm:text-4xl font-medium tabular-nums text-[#FAFAF5]">
              {summary.uniqueSpeciesCount}
            </p>
            <p className="mt-1.5 text-xs text-[#81966A]">Distinct detected taxa</p>
          </motion.div>

          <motion.div
            whileHover={{ y: -2 }}
            transition={{ duration: 0.25 }}
            className="bg-[#102A20]/70 p-6 transition-colors hover:bg-[#102A20]/90"
          >
            <p className="text-xs text-[#D7CEB8]/75 mb-2">Live Camera Detections</p>
            <p className="font-mono text-3xl sm:text-4xl font-medium tabular-nums text-[#FAFAF5]">
              {summary.liveCameraDetections}
            </p>
            <p className="mt-1.5 text-xs text-[#81966A]">Via optical webcam stream</p>
          </motion.div>

          <motion.div
            whileHover={{ y: -2 }}
            transition={{ duration: 0.25 }}
            className="bg-[#102A20]/70 p-6 transition-colors hover:bg-[#102A20]/90"
          >
            <p className="text-xs text-[#D7CEB8]/75 mb-2">Mean Confidence</p>
            <p className="font-mono text-3xl sm:text-4xl font-medium tabular-nums text-[#D6AC63]">
              {summary.totalDetections > 0 ? `${summary.averageConfidence.toFixed(1)}%` : '—'}
            </p>
            <p className="mt-1.5 text-xs text-[#81966A]">
              {summary.totalDetections > 0 ? 'Vision classification average' : 'Awaiting first frame'}
            </p>
          </motion.div>
        </div>

        {/* Main Workspace Split: Left = Live Camera / Image Upload, Right = Gemini Detection & Behavior Brief */}
        <div className="mt-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Column: Live Camera Feed or Frame Upload */}
          <div className="lg:col-span-6 bg-[#102A20]/55 border border-[#D7CEB8]/15 p-6 sm:p-8 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h3 className="font-serif text-2xl sm:text-3xl font-medium text-[#FAFAF5]">
                  Visual Sensor Input
                </h3>
                <p className="text-xs text-[#D7CEB8]/80 mt-0.5">
                  Stream from a live camera or drop a wildlife photograph for automatic
                  detection.
                </p>
              </div>

              <div
                role="tablist"
                aria-label="Visual detection input source"
                className="flex items-center gap-1 p-1 bg-[#091711] border border-[#D7CEB8]/15"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={inputMode === 'camera'}
                  onClick={() => switchMode('camera')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    inputMode === 'camera'
                      ? 'bg-[#D6AC63] text-[#091711]'
                      : 'text-[#D7CEB8] hover:text-[#FAFAF5]'
                  }`}
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>Live Camera</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={inputMode === 'upload'}
                  onClick={() => switchMode('upload')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    inputMode === 'upload'
                      ? 'bg-[#D6AC63] text-[#091711]'
                      : 'text-[#D7CEB8] hover:text-[#FAFAF5]'
                  }`}
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload Image</span>
                </button>
              </div>
            </div>

            {inputMode === 'camera' ? (
              <div className="space-y-4">
                <div className="relative aspect-video w-full bg-[#091711] border border-[#D7CEB8]/20 overflow-hidden flex items-center justify-center">
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className={`w-full h-full object-cover ${
                      cameraActive ? 'block' : 'hidden'
                    }`}
                  />
                  <canvas ref={captureCanvasRef} className="hidden" />

                  {cameraActive && renderBoundingBox()}

                  {cameraActive && isAnalyzing && (
                    <div
                      aria-hidden="true"
                      className="absolute inset-x-0 h-1 bg-gradient-to-r from-transparent via-[#D6AC63] to-transparent animate-scan-sweep pointer-events-none"
                    />
                  )}

                  {!cameraActive && (
                    <div className="p-6 text-center max-w-sm">
                      <CameraOff className="w-8 h-8 text-[#D6AC63] mx-auto mb-3" />
                      <p className="text-sm font-medium text-[#FAFAF5] mb-1">
                        {cameraStarting ? 'Initializing Camera Stream...' : 'Live Camera Standby'}
                      </p>
                      <p className="text-xs text-[#D7CEB8]/75 leading-relaxed">
                        Start your device camera to scan wildlife or test frames live with
                        automatic species classification and, when supported by the model,
                        bounding-box localization.
                      </p>
                    </div>
                  )}
                </div>

                {cameraError && (
                  <p role="alert" className="text-xs text-rose-300 leading-relaxed">
                    {cameraError}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-3">
                  {!cameraActive ? (
                    <button
                      type="button"
                      disabled={cameraStarting}
                      onClick={() => void startCamera(facingMode)}
                      className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-medium bg-[#D6AC63] text-[#091711] hover:bg-[#e1bc79] disabled:opacity-60 rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {cameraStarting ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Camera className="w-4 h-4" />
                      )}
                      <span>{cameraStarting ? 'Starting Camera...' : 'Start Live Camera'}</span>
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={isAnalyzing}
                        onClick={captureCameraFrameAndDetect}
                        className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-medium bg-[#D6AC63] text-[#091711] hover:bg-[#e1bc79] disabled:opacity-60 rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {isAnalyzing ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Scan className="w-4 h-4" />
                        )}
                        <span>
                          {isAnalyzing ? 'Detecting Animal...' : 'Capture & Detect Frame'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setAutoDetectEnabled((prev) => !prev)}
                        className={`inline-flex items-center gap-2 px-4 py-3 text-xs font-medium border rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          autoDetectEnabled
                            ? 'border-[#D6AC63] bg-[#D6AC63]/15 text-[#D6AC63]'
                            : 'border-[#D7CEB8]/25 text-[#D7CEB8] hover:border-[#D6AC63]/60'
                        }`}
                      >
                        <span>
                          {autoDetectEnabled ? 'Auto-Detect On (3s)' : 'Auto-Detect Off'}
                        </span>
                      </button>

                      <button
                        type="button"
                        aria-label="Switch camera lens"
                        onClick={() => {
                          const next = facingMode === 'environment' ? 'user' : 'environment';
                          setFacingMode(next);
                          void startCamera(next);
                        }}
                        className="inline-flex items-center justify-center p-3 border border-[#D7CEB8]/25 text-[#D7CEB8] hover:text-[#FAFAF5] hover:border-[#D6AC63]/60 rounded-sm transition-colors cursor-pointer"
                      >
                        <RefreshCw className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={stopCamera}
                        className="inline-flex items-center gap-1.5 px-4 py-3 text-xs font-medium border border-[#D7CEB8]/25 text-[#D7CEB8] hover:text-rose-200 hover:border-rose-400/50 rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <CameraOff className="w-3.5 h-3.5" />
                        <span>Stop</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOver(true);
                  }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOver(false);
                    handleFileSelected(e.dataTransfer.files?.[0]);
                  }}
                  className={`relative border border-dashed transition-colors p-5 text-center ${
                    dragOver
                      ? 'border-[#D6AC63] bg-[#D6AC63]/10'
                      : 'border-[#D7CEB8]/30 bg-[#091711]/70 hover:border-[#D6AC63]/60'
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    id="wildlife-media-input"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => handleFileSelected(e.target.files?.[0])}
                    className="sr-only"
                  />

                  {uploadedPreviewUrl ? (
                    <div className="space-y-3">
                      <div className="w-full min-h-[240px] max-h-[380px] bg-[#091711] flex items-center justify-center overflow-hidden p-1">
                        <div className="relative inline-block max-w-full">
                          <img
                            src={uploadedPreviewUrl}
                            alt="Uploaded wildlife observation frame"
                            className="block max-h-[368px] w-auto max-w-full h-auto"
                          />
                          {renderBoundingBox()}
                          {isAnalyzing && (
                            <div
                              aria-hidden="true"
                              className="absolute inset-x-0 h-1 bg-gradient-to-r from-transparent via-[#D6AC63] to-transparent animate-scan-sweep pointer-events-none"
                            />
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 text-xs text-[#D7CEB8]">
                        <span className="truncate font-mono">{uploadedFileName}</span>
                        <button
                          type="button"
                          onClick={clearUploadedFile}
                          aria-label="Remove uploaded wildlife file"
                          className="inline-flex items-center gap-1 text-[#D6AC63] hover:text-[#FAFAF5] cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>Clear</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <label
                      htmlFor="wildlife-media-input"
                      className="flex flex-col items-center justify-center py-12 cursor-pointer"
                    >
                      <Upload className="w-7 h-7 text-[#D6AC63] mb-3" />
                      <span className="text-sm font-medium text-[#FAFAF5]">
                        Drop wildlife photograph or click to browse
                      </span>
                      <span className="text-xs text-[#D7CEB8]/70 mt-1">
                        JPG, PNG, or WEBP · Automatic species detection on upload
                      </span>
                    </label>
                  )}
                </div>

                {fileError && (
                  <p role="alert" className="text-xs text-rose-300">
                    {fileError}
                  </p>
                )}

                {uploadedBase64 && (
                  <button
                    type="button"
                    disabled={isAnalyzing}
                    onClick={() =>
                      void runVisualDetection(
                        uploadedBase64,
                        uploadedMimeType ?? 'image/jpeg',
                        'upload'
                      )
                    }
                    className="w-full inline-flex items-center justify-center gap-2.5 px-6 py-3 text-sm font-medium bg-[#D6AC63] text-[#091711] hover:bg-[#e1bc79] disabled:opacity-60 rounded-sm transition-colors cursor-pointer"
                  >
                    {isAnalyzing ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Detecting Animal &amp; Querying Behavior...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-4 h-4" />
                        <span>Re-Run Visual Detection &amp; Briefing</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Right Column: Live Automated Detection & Gemini Behavior Brief */}
          <div className="lg:col-span-6 bg-[#102A20]/45 border border-[#D7CEB8]/15 p-6 sm:p-8 min-h-[460px] flex flex-col justify-between">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-3 pb-5 border-b border-[#D7CEB8]/12">
                <div>
                  <p className="text-xs font-mono uppercase tracking-wider text-[#D6AC63]">
                    Automated Visual Detection &amp; Ethology
                  </p>
                  <h3 className="font-serif text-2xl sm:text-3xl font-medium text-[#FAFAF5] mt-1">
                    {detection
                      ? detection.animalDetected
                        ? detection.animals.length > 1
                          ? `${detection.animals.length} Animals Detected`
                          : detection.commonName
                        : 'No Wildlife Detected in Frame'
                      : 'Awaiting Camera or Frame Input'}
                  </h3>
                </div>

                {detection && detection.animalDetected && (
                  <p className="text-xs text-[#D7CEB8] text-right">
                    {detection.animals.length > 1 ? (
                      <span>{detection.animals.length} individual detections</span>
                    ) : (
                      <>
                        <span className="italic font-serif text-sm text-[#D6AC63]">
                          {detection.scientificName}
                        </span>
                        <span aria-hidden="true" className="mx-2 text-[#D7CEB8]/40">
                          ·
                        </span>
                        <span className="font-mono tabular-nums">
                          {detection.confidence.toFixed(1)}%
                        </span>
                      </>
                    )}
                  </p>
                )}
              </div>

              {apiError && (
                <div
                  role="alert"
                  className="mt-6 p-4 border border-rose-400/40 bg-rose-950/35 text-sm text-rose-200"
                >
                  <p className="font-medium text-rose-100 mb-1">
                    Detection Service Notice
                  </p>
                  <p className="text-xs leading-relaxed">{apiError}</p>
                </div>
              )}

              {persistenceNotice && (
                <p
                  role="status"
                  className="mt-4 border border-[#D6AC63]/30 bg-[#D6AC63]/10 px-4 py-3 text-xs text-[#E8D6A9]"
                >
                  {persistenceNotice}
                </p>
              )}

              <AnimatePresence mode="wait">
                {isAnalyzing && (
                  <motion.div
                    key="analyzing"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.25 }}
                    className="py-16 flex flex-col items-center justify-center text-center"
                  >
                    <Loader2 className="w-7 h-7 text-[#D6AC63] animate-spin mb-3" />
                    <p className="text-sm text-[#FAFAF5]">
                      Inspecting visual frame for animals and synthesizing behavior...
                    </p>
                    <p className="text-xs text-[#D7CEB8]/70 mt-1">
                      Running multimodal animal detection and Gemini knowledge analysis.
                    </p>
                  </motion.div>
                )}

                {!isAnalyzing && detection && !detection.animalDetected && (
                  <motion.div
                    key="none-detected"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.25 }}
                    className="py-12 space-y-3"
                  >
                    <p className="text-sm text-[#F3F0E5]">
                      No animal was clearly visible in the analyzed frame.
                    </p>
                    <p className="text-xs text-[#D7CEB8]/80 leading-relaxed">
                      Position an animal clearly within the live camera frame or upload a
                      wildlife photograph to trigger species identification and Gemini
                      behavior insights.
                    </p>
                  </motion.div>
                )}

                {!isAnalyzing && detection && detection.animalDetected && (
                  <motion.div
                    key={`detected-${detection.animals.length}-${detection.commonName}`}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                    className="mt-6 space-y-6"
                  >
                    {detection.animals.map((animal, index) => (
                      <article
                        key={`${animal.commonName}-${index}`}
                        className="border border-[#D7CEB8]/15 bg-[#091711]/45 p-4 sm:p-5 space-y-4"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <h4 className="font-serif text-xl text-[#FAFAF5]">
                              {animal.commonName}
                            </h4>
                            <p className="text-xs italic text-[#D6AC63]">
                              {animal.scientificName}
                            </p>
                          </div>
                          <span className="font-mono text-sm text-[#D6AC63]">
                            {animal.confidence.toFixed(1)}%
                          </span>
                        </div>
                        <p className="text-xs text-[#81966A]">
                          {animal.observedActivity} · {animal.iucnStatus} · {animal.habitatBiome}
                        </p>
                        <p className="text-sm leading-relaxed text-[#F3F0E5]">
                          {animal.primaryBehaviorSummary}
                        </p>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div>
                            <h5 className="text-xs font-medium tracking-wider uppercase text-[#D6AC63] mb-2">
                              Behavior
                            </h5>
                            <ul className="space-y-1.5 text-xs text-[#D7CEB8] leading-relaxed">
                              {animal.behaviorKeyPoints.map((point, pointIndex) => (
                                <li key={pointIndex}>· {point}</li>
                              ))}
                            </ul>
                          </div>
                          <div>
                            <h5 className="text-xs font-medium tracking-wider uppercase text-[#D6AC63] mb-2">
                              Ecology &amp; Habitat
                            </h5>
                            <ul className="space-y-1.5 text-xs text-[#D7CEB8] leading-relaxed">
                              {animal.ecologicalKnowledgePoints.map((point, pointIndex) => (
                                <li key={pointIndex}>· {point}</li>
                              ))}
                            </ul>
                          </div>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-[#D7CEB8]/12">
                          <div>
                            <p className="text-xs font-medium text-[#FAFAF5] mb-1">
                              Acoustic &amp; Movement Signals
                            </p>
                            <p className="text-xs leading-relaxed text-[#D7CEB8]/85">
                              {animal.acousticAndMovementSignals}
                            </p>
                          </div>
                          <div>
                            <p className="text-xs font-medium text-[#FAFAF5] mb-1">
                              Conservation Guidance
                            </p>
                            <p className="text-xs leading-relaxed text-[#D7CEB8]/85">
                              {animal.conservationInsight}
                            </p>
                          </div>
                        </div>
                      </article>
                    ))}
                  </motion.div>
                )}

                {!isAnalyzing && !detection && !apiError && (
                  <motion.div
                    key="idle-standby"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.25 }}
                    className="py-12 space-y-5"
                  >
                    <p className="text-sm leading-relaxed text-[#D7CEB8]">
                      Start the live camera or drop a wildlife photograph on the left. Once
                      an animal is detected in the frame, WildGuard AI classifies the species,
                      draws a region when the model supports localization, and populates
                      Gemini behavioral and ecological insights here.
                    </p>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>

        <WildlifeLocationMap
          records={records}
          currentLocation={browserLocation}
          locationStatus={locationStatus}
          locationError={locationError}
          onRequestLocation={requestBrowserLocation}
        />

        {/* Live Session Analysis History (Zero demo rows) */}
        <div className="mt-10 bg-[#102A20]/35 border border-[#D7CEB8]/15 p-6 sm:p-8">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-[#D7CEB8]/12">
            <div className="flex items-center gap-3">
              <Activity className="w-5 h-5 text-[#D6AC63]" />
              <div>
                <h3 className="font-serif text-2xl text-[#FAFAF5]">
                  Live Detection History
                </h3>
                <p className="text-xs text-[#D7CEB8]/75">
                  Saved species, behavior details, images, and available GPS observations.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#D7CEB8]/60 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  aria-label="Search detection history"
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  placeholder="Filter detected species..."
                  className="pl-8 pr-3 py-1.5 text-xs bg-[#091711] border border-[#D7CEB8]/25 text-[#FAFAF5] placeholder:text-[#D7CEB8]/45 focus:outline-none focus:border-[#D6AC63]"
                />
              </div>

              <div className="flex items-center gap-1 p-1 bg-[#091711] border border-[#D7CEB8]/15">
                {(['all', 'carnivore', 'herbivore', 'avian', 'other'] as SpeciesFilterKey[]).map(
                  (key) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setCategoryFilter(key)}
                      className={`px-2.5 py-1 text-xs capitalize transition-colors cursor-pointer ${
                        categoryFilter === key
                          ? 'bg-[#D6AC63] text-[#091711] font-medium'
                          : 'text-[#D7CEB8] hover:text-[#FAFAF5]'
                      }`}
                    >
                      {key}
                    </button>
                  )
                )}
              </div>
            </div>
          </div>

          {historyError && (
            <p
              role="alert"
              className="mt-5 border border-rose-400/40 bg-rose-950/35 px-4 py-3 text-xs text-rose-200"
            >
              Unable to load saved detection history: {historyError}
            </p>
          )}

          <div className="divide-y divide-[#D7CEB8]/10">
            {filteredRecords.length === 0 ? (
              <p className="py-10 text-sm text-[#D7CEB8]/75 text-center">
                {historyLoading
                  ? 'Loading saved wildlife detections...'
                  : records.length === 0
                  ? 'No wildlife detections recorded yet. Start the live camera or upload a wildlife image above.'
                  : 'No live detections match the current filter.'}
              </p>
            ) : (
              filteredRecords.map((rec) => {
                const conf = formatConfidenceLabel(rec.confidence);
                return (
                  <div
                    key={rec.id}
                    className="py-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-center text-sm"
                  >
                    <div className="md:col-span-4">
                      <p className="font-medium text-[#FAFAF5]">{rec.species}</p>
                      <p className="text-xs text-[#D7CEB8]/70">
                        <span className="italic font-serif">{rec.scientificName}</span>
                        <span className="mx-1.5">·</span>
                        <span>{rec.iucnStatus}</span>
                      </p>
                    </div>

                    <div className="md:col-span-3 text-xs text-[#D7CEB8]">
                      <span className="text-[#FAFAF5]">{rec.behaviorLabel}</span>
                      <span className="mx-1.5 text-[#D7CEB8]/40">·</span>
                      <span>{rec.sourceType}</span>
                    </div>

                    <div className="md:col-span-3 text-xs text-[#D7CEB8]/80 truncate">
                      {rec.summary}
                    </div>

                    <div className="md:col-span-2 flex items-center md:justify-end gap-3 text-xs font-mono tabular-nums">
                      <span className="text-[#D6AC63]">{conf.formatted}</span>
                      <span className="text-[#D7CEB8]/60">{rec.timestampLabel}</span>
                    </div>

                    {(rec.animalDetails || rec.imageUrl) && (
                      <details className="md:col-span-12 border border-[#D7CEB8]/15 bg-[#091711]/35 px-4 py-3">
                        <summary className="cursor-pointer text-xs text-[#D6AC63]">
                          View complete saved record
                        </summary>
                        <div className="mt-4 grid gap-4 md:grid-cols-[minmax(0,240px)_1fr]">
                          {rec.imageUrl && (
                            <img
                              src={rec.imageUrl}
                              alt={`Saved wildlife frame containing ${rec.species}`}
                              loading="lazy"
                              className="w-full max-h-64 object-contain bg-black/30"
                            />
                          )}
                          <div className="space-y-3 text-xs text-[#D7CEB8]">
                            {rec.animalDetails && (
                              <>
                                <p>
                                  <span className="text-[#FAFAF5]">Habitat:</span>{' '}
                                  {rec.animalDetails.habitatBiome || 'Not provided'}
                                </p>
                                <p>
                                  <span className="text-[#FAFAF5]">Behavior:</span>{' '}
                                  {rec.animalDetails.primaryBehaviorSummary || 'Not provided'}
                                </p>
                                <p>
                                  <span className="text-[#FAFAF5]">Signals:</span>{' '}
                                  {rec.animalDetails.acousticAndMovementSignals || 'Not provided'}
                                </p>
                                <p>
                                  <span className="text-[#FAFAF5]">Conservation:</span>{' '}
                                  {rec.animalDetails.conservationInsight || 'Not provided'}
                                </p>
                                <p>
                                  <span className="text-[#FAFAF5]">Behavior points:</span>{' '}
                                  {rec.animalDetails.behaviorKeyPoints.join(' · ') || 'None'}
                                </p>
                                <p>
                                  <span className="text-[#FAFAF5]">Ecology:</span>{' '}
                                  {rec.animalDetails.ecologicalKnowledgePoints.join(' · ') ||
                                    'None'}
                                </p>
                                <p>
                                  <span className="text-[#FAFAF5]">Detection box:</span>{' '}
                                  {JSON.stringify(rec.animalDetails.detectionBox)}
                                </p>
                              </>
                            )}
                            {(rec.modelName || rec.geminiModel) && (
                              <p>
                                <span className="text-[#FAFAF5]">Models:</span>{' '}
                                {[rec.modelName, rec.geminiModel].filter(Boolean).join(' · ')}
                              </p>
                            )}
                            {rec.location && (
                              <p>
                                <span className="text-[#FAFAF5]">GPS:</span>{' '}
                                {rec.location.latitude.toFixed(6)},{' '}
                                {rec.location.longitude.toFixed(6)} ±{' '}
                                {Math.round(rec.location.accuracyMeters)} m
                              </p>
                            )}
                          </div>
                        </div>
                      </details>
                    )}
                  </div>
                );
              })
            )}
          </div>
          {hasMoreHistory && (
            <button
              type="button"
              onClick={onLoadMoreHistory}
              disabled={historyLoading}
              className="mt-5 w-full border border-[#D7CEB8]/20 px-4 py-3 text-xs text-[#D6AC63] hover:bg-[#D6AC63]/10 disabled:cursor-wait disabled:opacity-60"
            >
              {historyLoading ? 'Loading detections...' : 'Load older detections'}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
