import React, { useMemo, useState } from 'react';
import {
  Camera,
  ChevronRight,
  Flag,
  Infinity as InfinityIcon,
  MapPin,
  Settings,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Star,
  Sun,
  Wrench,
  X,
} from 'lucide-react';
import { CarSpec } from '../game/cars';
import { MinimapTrackData } from '../game/desertScene';
import { formatPrecisionTime } from '../game/formatters';
import { MapConfig, MAP_CATALOG, MapId } from '../game/maps';
import { RACE_MODES } from '../game/modes/modeManager';
import { xpRequiredForLevel } from '../game/storage/saveSchema';
import {
  ChaseCameraPreset,
  DifficultyLevel,
  MapBiomeGroup,
  RaceMode,
  TimeOfDay,
  WeatherType,
} from '../game/types';

interface TitleScreenProps {
  activeMap: MapConfig;
  activeSpec: CarSpec;
  selectedMapId: MapId;
  selectedColor: number;
  selectedMode: RaceMode;
  selectedLaps: number;
  selectedDifficulty: DifficultyLevel;
  selectedTimeOfDay: TimeOfDay;
  selectedWeather: WeatherType;
  cameraPreset?: ChaseCameraPreset;
  randomRoutes: boolean;
  routeVariantLabel: string;
  driverLevel: number;
  driverXp?: number;
  driverTitle?: string;
  credits: number;
  trackMinimapData?: MinimapTrackData | null;
  bestLapRecord?: number | null;
  onSelectMap: (mapId: MapId, e: React.MouseEvent<HTMLButtonElement>) => void;
  onSelectMode: (mode: RaceMode, e: React.MouseEvent<HTMLButtonElement>) => void;
  onSelectLaps: (laps: number, e: React.MouseEvent<HTMLButtonElement>) => void;
  onSelectDifficulty: (diff: DifficultyLevel, e: React.MouseEvent<HTMLButtonElement>) => void;
  onSelectTimeOfDay: (tod: TimeOfDay, e: React.MouseEvent<HTMLButtonElement>) => void;
  onSelectWeather: (weather: WeatherType, e: React.MouseEvent<HTMLButtonElement>) => void;
  onSelectCameraPreset?: (preset: ChaseCameraPreset) => void;
  onToggleRandomRoutes: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onRollRoute: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onOpenGarage: (e?: React.MouseEvent<HTMLButtonElement>) => void;
  onOpenCareer: (e?: React.MouseEvent<HTMLButtonElement>) => void;
  onOpenSettings: (e?: React.MouseEvent<HTMLButtonElement>) => void;
  onStartRace: (e?: React.MouseEvent<HTMLButtonElement>) => void;
}

const DIFFICULTIES: Array<{ id: DifficultyLevel; label: string; stars: number }> = [
  { id: 'rookie', label: 'Rookie', stars: 1 },
  { id: 'pro', label: 'Pro', stars: 2 },
  { id: 'ace', label: 'Ace', stars: 4 },
  { id: 'legend', label: 'Legend', stars: 5 },
];

const TIMES_OF_DAY: Array<{ id: TimeOfDay; label: string; clock: string }> = [
  { id: 'auto', label: 'Default', clock: 'AUTO' },
  { id: 'dawn', label: 'Dawn', clock: '06:30' },
  { id: 'noon', label: 'Noon', clock: '12:00' },
  { id: 'sunset', label: 'Sunset', clock: '15:30' },
  { id: 'night', label: 'Night', clock: '22:00' },
];

const WEATHERS: Array<{ id: WeatherType; label: string }> = [
  { id: 'auto', label: 'Auto' },
  { id: 'clear', label: 'Clear' },
  { id: 'sandstorm', label: 'Dust' },
  { id: 'rain', label: 'Rain' },
  { id: 'snow', label: 'Snow' },
];

const CAM_OPTIONS: Array<{ id: ChaseCameraPreset; label: string }> = [
  { id: 'chase', label: 'Chase' },
  { id: 'far', label: 'Far' },
  { id: 'hood', label: 'Hood' },
  { id: 'cockpit', label: 'Cockpit' },
  { id: 'bumper', label: 'Bumper' },
  { id: 'cinematic', label: 'Cinema' },
];

const BIOME_FILTERS: Array<{ id: MapBiomeGroup | 'all'; label: string }> = [
  { id: 'all', label: 'All (24)' },
  { id: 'cartoon', label: 'LEGO' },
  { id: 'f1', label: 'F1 GP' },
  { id: 'desert', label: 'Desert' },
  { id: 'coastal', label: 'Coast' },
  { id: 'mountain', label: 'Mtn' },
  { id: 'forest', label: 'Forest' },
  { id: 'rural', label: 'Rural' },
  { id: 'snow', label: 'Snow' },
  { id: 'urban', label: 'Indust.' },
];

const V51_CHANGES = [
  'v5.8 Road-Blended Stunts, Loop Bots & 3D Loop Camera: Replaced floating untextured stunt shells with road-matched asphalt decks, tapered solid undersides/fascia, and low-profile tapered guardrails; made apex curbs continuous & flush while clearing curbs, crosswalks, stripes, and studs out of stunt entries.',
  'Full 3D Loop-de-Loop Traversal & Loop-Aware Camera: Switched loop-de-loops to true 3D arc-length coupling so both player and AI bots smoothly complete full 360° loops without stalling or getting stuck, and updated all camera presets (chase, far, hood, cockpit, bumper, cinematic) to track the car’s 3D tangent/normal inside loops.',
  'v5.7 Instant Start Race & Stability Fix: Eliminated the 3.5s car-rig rebuild stall on Start Race by caching car rig signatures, stopped redundant quality/framebuffer reallocations on unrelated setting changes, gave medium post-processing its own Effect instances, and restored Standard Drift as the default physics engine (auto-migrating v5.6 profiles) while keeping Jolt WASM fixed and selectable as Beta.',
  'v5.6 GPU Fill-Rate & Quality Tier Fix: Added real per-tier DPR/composer scaling (Low 1.0x, Medium 1.25x, High up to 2.0x), bypassed the HalfFloat composer/SMAA/bloom/optics completely on Low tier, disabled SMAA on Medium, scaled shadow maps (1024/512/off), and skipped half-res fog sheets on Low.',
  'Scene Stats Caching & Sky Clipping Fix: Gated full estimateSceneStats() scene traversals behind F3 perf overlay visibility (every 24 frames), and raised camera/fog far plane from 1150 to 2200 so the 1400-radius sky dome never clips.',
  'v5.5 Continuous Stunts & Jolt Primary Solver: Fixed loop-de-loop C0/C1 entry/exit continuity, unified half-pipe cross-section mesh & Jolt WASM triangle colliders, elevated river water gating, and safe-anchor instant respawn (R).',
  'Orthonormal Car & Camera Orientation: Eliminated upside-down heading flips and antiparallel camera singularities, added Horizon-Locked stunt camera comfort toggle, and added live stunt entry speed gates & HUD signifiers.',
  'v5.5 Rendering & VFX Pipeline: Added merged SpeedOpticsEffect (radial blur, heat haze distortion, subtle depth-of-field), additive boost pads, HalfFloat HDR + ACES Filmic tone mapping, instancing, PBR/metalness maps, shadow mapping, and particle/vapor/debris destruction.',
];

function getMapBiome(mp: MapConfig): MapBiomeGroup {
  switch (mp.id) {
    case 'red-canyon':
    case 'golden-dunes':
    case 'amber-mesa':
    case 'kalahari-desert':
    case 'vermilion-gorge':
      return 'desert';
    case 'obsidian-coast':
    case 'jade-harbor':
    case 'pacific-highway':
      return 'coastal';
    case 'cloudpeak-pass':
      return 'mountain';
    case 'emerald-valley':
    case 'redwood-canopy':
      return 'forest';
    case 'verdant-wasteland':
    case 'golden-farmland':
    case 'willow-countryside':
      return 'rural';
    case 'alpine-circuit':
    case 'frostveil-tundra':
      return 'snow';
    case 'neon-district':
    case 'iron-foundry':
      return 'urban';
    case 'lego-brick-town':
    case 'toy-block-canyon':
    case 'toon-sunshine-island':
      return 'cartoon';
    case 'monza-carousel-f1':
    case 'apex-ring-f1':
    case 'marina-night-gp-f1':
      return 'f1';
    default:
      return 'desert';
  }
}

function getBiomeBannerGradient(mp: MapConfig): string {
  const b = getMapBiome(mp);
  if (b === 'desert') return 'linear-gradient(100deg, rgba(24,30,40,0) 0%, rgba(180,95,40,0.42) 58%, rgba(120,58,28,0.68) 100%)';
  if (b === 'coastal') return 'linear-gradient(100deg, rgba(24,30,40,0) 0%, rgba(30,115,155,0.42) 58%, rgba(16,65,105,0.68) 100%)';
  if (b === 'snow') return 'linear-gradient(100deg, rgba(24,30,40,0) 0%, rgba(125,165,205,0.38) 58%, rgba(55,90,145,0.62) 100%)';
  if (b === 'forest') return 'linear-gradient(100deg, rgba(24,30,40,0) 0%, rgba(38,118,74,0.42) 58%, rgba(16,68,42,0.68) 100%)';
  if (b === 'rural') return 'linear-gradient(100deg, rgba(24,30,40,0) 0%, rgba(155,130,48,0.4) 58%, rgba(92,78,24,0.65) 100%)';
  if (b === 'urban') return 'linear-gradient(100deg, rgba(24,30,40,0) 0%, rgba(138,52,148,0.42) 58%, rgba(28,88,155,0.68) 100%)';
  if (b === 'cartoon') return 'linear-gradient(100deg, rgba(24,30,40,0) 0%, rgba(235,68,68,0.38) 45%, rgba(37,99,235,0.58) 100%)';
  if (b === 'f1') return 'linear-gradient(100deg, rgba(24,30,40,0) 0%, rgba(220,38,38,0.42) 55%, rgba(30,38,52,0.78) 100%)';
  return 'linear-gradient(100deg, rgba(24,30,40,0) 0%, rgba(95,110,140,0.42) 58%, rgba(42,54,78,0.68) 100%)';
}

function hexFromInt(n: number): string {
  return `#${Math.max(0, n).toString(16).padStart(6, '0')}`;
}

function TrackPreviewSvg({ data }: { data: MinimapTrackData | null | undefined }) {
  if (!data || data.mainLoop.length < 3) {
    return (
      <div className="flex h-full w-full items-center justify-center text-xs text-slate-400">
        Loading track…
      </div>
    );
  }
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const pt of data.mainLoop) {
    if (pt.x < minX) minX = pt.x;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.z < minZ) minZ = pt.z;
    if (pt.z > maxZ) maxZ = pt.z;
  }
  if (data.roundabouts) {
    for (const rb of data.roundabouts) {
      if (rb.x - rb.outerRadius < minX) minX = rb.x - rb.outerRadius;
      if (rb.x + rb.outerRadius > maxX) maxX = rb.x + rb.outerRadius;
      if (rb.z - rb.outerRadius < minZ) minZ = rb.z - rb.outerRadius;
      if (rb.z + rb.outerRadius > maxZ) maxZ = rb.z + rb.outerRadius;
    }
  }
  const vw = 210;
  const vh = 175;
  const pad = 20;
  const spanX = Math.max(1, maxX - minX);
  const spanZ = Math.max(1, maxZ - minZ);
  const scale = Math.min((vw - pad * 2) / spanX, (vh - pad * 2) / spanZ);
  const ox = (vw - spanX * scale) * 0.5;
  const oy = (vh - spanZ * scale) * 0.5;
  const tx = (x: number) => ox + (x - minX) * scale;
  const ty = (z: number) => oy + (z - minZ) * scale;

  const d =
    data.mainLoop
      .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${tx(pt.x).toFixed(1)} ${ty(pt.z).toFixed(1)}`)
      .join(' ') + ' Z';

  const s1Idx = Math.floor(data.mainLoop.length * 0.08);
  const s2Idx = Math.floor(data.mainLoop.length * 0.5);
  const pStart = data.mainLoop[0];
  const pNext = data.mainLoop[Math.min(data.mainLoop.length - 1, 2)];
  const arrowAngle = (Math.atan2(ty(pNext.z) - ty(pStart.z), tx(pNext.x) - tx(pStart.x)) * 180) / Math.PI;
  const s1 = data.mainLoop[s1Idx];
  const s2 = data.mainLoop[s2Idx];

  return (
    <svg viewBox={`0 0 ${vw} ${vh}`} className="h-full w-full">
      {/* Subtle tactical grid */}
      {[42, 84, 126, 168].map((gx) => (
        <line key={`x-${gx}`} x1={gx} y1={0} x2={gx} y2={vh} stroke="rgba(255,255,255,0.045)" strokeWidth="1" />
      ))}
      {[35, 70, 105, 140].map((gy) => (
        <line key={`y-${gy}`} x1={0} y1={gy} x2={vw} y2={gy} stroke="rgba(255,255,255,0.045)" strokeWidth="1" />
      ))}

      {/* Main circuit outer crisp stroke + dark interior lane */}
      <path d={d} fill="none" stroke="rgba(241,245,249,0.9)" strokeWidth="8" strokeLinejoin="round" strokeLinecap="round" />
      <path d={d} fill="none" stroke="#242c3a" strokeWidth="4.8" strokeLinejoin="round" strokeLinecap="round" />

      {/* Roundabouts */}
      {data.roundabouts?.map((rb, idx) => (
        <g key={idx}>
          <circle
            cx={tx(rb.x)}
            cy={ty(rb.z)}
            r={Math.max(5, ((rb.outerRadius + rb.islandRadius) * 0.5) * scale)}
            fill="none"
            stroke="rgba(226,232,240,0.8)"
            strokeWidth={Math.max(2.5, (rb.outerRadius - rb.islandRadius) * scale)}
          />
          <circle
            cx={tx(rb.x)}
            cy={ty(rb.z)}
            r={Math.max(2.2, rb.islandRadius * scale)}
            fill="#141a24"
            stroke="#38bdf8"
            strokeWidth="1.2"
          />
        </g>
      ))}

      {/* Shortcut dashed line */}
      {data.shortcutPath.length > 1 && (
        <path
          d={data.shortcutPath
            .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${tx(pt.x).toFixed(1)} ${ty(pt.z).toFixed(1)}`)
            .join(' ')}
          fill="none"
          stroke="#fbbf24"
          strokeWidth="2"
          strokeDasharray="4 3"
        />
      )}

      {/* Sector S1 / S2 dots */}
      {s1 && (
        <g>
          <circle cx={tx(s1.x)} cy={ty(s1.z)} r="4" fill="#38bdf8" stroke="#ffffff" strokeWidth="1.2" />
          <text x={tx(s1.x) + 7} y={ty(s1.z) + 4} fill="#e2e8f0" fontSize="9.5" fontWeight="700" className="font-display">
            S1
          </text>
        </g>
      )}
      {s2 && (
        <g>
          <circle cx={tx(s2.x)} cy={ty(s2.z)} r="4" fill="#f8fafc" stroke="#1e293b" strokeWidth="1.2" />
          <text x={tx(s2.x) + 7} y={ty(s2.z) + 3} fill="#e2e8f0" fontSize="9.5" fontWeight="700" className="font-display">
            S2
          </text>
        </g>
      )}

      {/* Start directional orange arrow */}
      <g transform={`translate(${tx(pStart.x)}, ${ty(pStart.z)}) rotate(${arrowAngle + 90})`}>
        <polygon points="0,-9 6.5,5.5 0,2.5 -6.5,5.5" fill="#f97316" stroke="#ffffff" strokeWidth="1.4" />
      </g>
    </svg>
  );
}

function ElevationSparkline({ profile }: { profile?: number[] }) {
  const pts = profile && profile.length >= 4 ? profile : [0, 0.5, 0.2, 0.9, 0.4, 1.1, 0.3, 0.6];
  const min = Math.min(...pts);
  const max = Math.max(...pts);
  const span = Math.max(0.01, max - min);
  const w = 220;
  const h = 34;
  const coords = pts.map((v, i) => {
    const x = (i / (pts.length - 1)) * w;
    const y = h - 4 - ((v - min) / span) * (h - 10);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const line = coords.join(' ');
  const fill = `0,${h} ${line} ${w},${h}`;

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-8 w-full" preserveAspectRatio="none">
      <defs>
        <linearGradient id="sdElevFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#f97316" stopOpacity="0.34" />
          <stop offset="100%" stopColor="#f97316" stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={fill} fill="url(#sdElevFill)" />
      <polyline points={line} fill="none" stroke="#fb923c" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

export function TitleScreen({
  activeMap,
  activeSpec,
  selectedMapId,
  selectedColor,
  selectedMode,
  selectedLaps,
  selectedDifficulty,
  selectedTimeOfDay,
  selectedWeather,
  cameraPreset,
  randomRoutes,
  routeVariantLabel,
  driverLevel,
  driverXp = 0,
  driverTitle = 'Paddock Newcomer',
  trackMinimapData,
  bestLapRecord,
  onSelectMap,
  onSelectMode,
  onSelectLaps,
  onSelectDifficulty,
  onSelectTimeOfDay,
  onSelectWeather,
  onSelectCameraPreset,
  onToggleRandomRoutes,
  onRollRoute,
  onOpenGarage,
  onOpenCareer,
  onOpenSettings,
  onStartRace,
}: TitleScreenProps) {
  const [biomeFilter, setBiomeFilter] = useState<MapBiomeGroup | 'all'>('all');
  const [showEnvControls, setShowEnvControls] = useState(false);
  const [showChangelog, setShowChangelog] = useState(false);

  const activeMode = RACE_MODES.find((m) => m.id === selectedMode) ?? RACE_MODES[0];
  const filteredMaps = useMemo(
    () =>
      biomeFilter === 'all'
        ? MAP_CATALOG
        : MAP_CATALOG.filter((m) => getMapBiome(m) === biomeFilter),
    [biomeFilter],
  );

  // Driver XP bar %
  const lvlStart = xpRequiredForLevel(driverLevel);
  const lvlNext = xpRequiredForLevel(driverLevel + 1);
  const xpPct = Math.max(8, Math.min(100, ((driverXp - lvlStart) / Math.max(1, lvlNext - lvlStart)) * 100));

  const diffObj = DIFFICULTIES.find((d) => d.id === selectedDifficulty) ?? DIFFICULTIES[1];
  const todObj = TIMES_OF_DAY.find((t) => t.id === selectedTimeOfDay) ?? TIMES_OF_DAY[0];
  const weatherLabel = WEATHERS.find((w) => w.id === selectedWeather)?.label ?? 'Auto';
  const lengthStr = trackMinimapData?.totalLengthKm
    ? `${trackMinimapData.totalLengthKm.toFixed(2)} KM`
    : activeMap.lengthLabel;
  const roundaboutCount = trackMinimapData?.roundabouts?.length ?? 1;

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-4 sm:p-5">
      {/* Top Floating Brand & Profile Bar */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <h1 className="font-display hud-shadow text-3xl leading-none font-extrabold tracking-tight text-white sm:text-[44px]">
              SALMON <span className="text-white">DRIFT</span>
            </h1>
            <button
              type="button"
              data-testid="open-changelog-btn"
              onClick={() => setShowChangelog(true)}
              className="pointer-events-auto flex cursor-pointer items-center gap-1 rounded-md border border-orange-400/50 bg-orange-500/20 px-2.5 py-1 font-display text-[11px] font-extrabold tracking-[0.14em] text-orange-300 uppercase backdrop-blur-md transition hover:border-orange-300 hover:bg-orange-500/30"
            >
              <Sparkles className="h-3 w-3" />
              <span>V5.8</span>
            </button>
          </div>
          <p className="hud-shadow mt-1.5 flex items-center gap-1.5 truncate text-[11px] font-semibold tracking-[0.12em] text-slate-200/95 uppercase sm:text-xs">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-orange-400" />
            <span className="truncate">
              {activeMap.name} · {routeVariantLabel} · {activeMap.surfaceLabel}
            </span>
          </p>
        </div>

        <div className="pointer-events-auto flex shrink-0 flex-col items-end gap-1.5">
          <div className="flex items-center gap-2">
            {/* Driver XP & Credits Pill */}
            <button
              type="button"
              data-testid="open-career-btn"
              onClick={onOpenCareer}
              className="flex cursor-pointer flex-col gap-1 rounded-lg border border-white/15 bg-[#18202c]/82 px-3.5 py-2 text-left backdrop-blur-md transition hover:border-white/30"
            >
              <div className="flex items-center gap-2 text-[10px] font-bold tracking-[0.1em] text-amber-300 uppercase">
                <span>LVL {driverLevel}</span>
                <span className="text-white/35">·</span>
                <span className="max-w-[140px] truncate text-slate-200">{driverTitle}</span>
              </div>
              <div className="flex items-center gap-2.5">
                <div className="font-display flex items-center gap-1 text-xs leading-none font-bold text-white">
                  <InfinityIcon className="h-3.5 w-3.5 text-cyan-300" />
                  <span>CR</span>
                </div>
                <div className="h-1.5 w-24 overflow-hidden rounded-full bg-white/12 sm:w-28">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#f97316] to-[#fbbf24]"
                    style={{ width: `${xpPct.toFixed(1)}%` }}
                  />
                </div>
              </div>
            </button>

            <button
              type="button"
              data-testid="open-settings-btn"
              onClick={onOpenSettings}
              className="flex h-[52px] cursor-pointer items-center gap-2 rounded-lg border border-white/15 bg-[#18202c]/82 px-3.5 text-xs font-bold tracking-[0.1em] text-slate-100 uppercase backdrop-blur-md transition hover:border-white/30"
            >
              <Settings className="h-4 w-4 text-slate-200" />
              <span className="hidden sm:inline">SETTINGS</span>
            </button>
          </div>

          <div className="rounded-full border border-white/12 bg-[#141a24]/75 px-3 py-0.5 font-display text-[9.5px] font-bold tracking-[0.12em] text-slate-300 uppercase backdrop-blur-sm">
            <span className="mr-1.5 inline-block h-1.5 w-1.5 rounded-full bg-emerald-400 align-middle" />
            {MAP_CATALOG.length} Circuits · 26 Cars
          </div>
        </div>
      </div>

      {/* Main Command Deck */}
      <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-1.5">
        <div className="animate-glass-in pointer-events-auto flex max-h-[73vh] w-full flex-col rounded-2xl border border-white/16 bg-[#18202c]/84 p-3.5 shadow-[0_28px_72px_rgba(0,0,0,0.62),inset_0_1px_0_rgba(255,255,255,0.16)] backdrop-blur-xl sm:p-4">
          {/* Row 1: Full-Width 7 Mode Selector Tabs */}
          <div
            className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 lg:grid-cols-7"
            role="group"
            aria-label="Race mode"
          >
            {RACE_MODES.map((m) => {
              const active = m.id === selectedMode;
              return (
                <button
                  key={m.id}
                  type="button"
                  data-testid={`mode-btn-${m.id}`}
                  onClick={(e) => onSelectMode(m.id, e)}
                  className={`relative min-w-0 cursor-pointer overflow-hidden rounded-lg border px-2.5 py-2 text-left transition-all ${
                    active
                      ? 'border-orange-300/70 bg-gradient-to-b from-[#ff6a1a] to-[#ea580c] text-white shadow-[0_6px_20px_rgba(249,115,22,0.38)]'
                      : 'border-white/10 bg-[#222a38]/75 text-slate-200 hover:border-white/25 hover:bg-[#2a3445]'
                  }`}
                >
                  {active && (
                    <Flag className="pointer-events-none absolute -top-0.5 -right-0.5 h-6 w-6 text-white/25" />
                  )}
                  <div className="font-display truncate text-[12px] leading-tight font-extrabold uppercase">
                    {m.name}
                  </div>
                  <div
                    className={`truncate text-[9px] font-semibold tracking-wider uppercase ${
                      active ? 'text-orange-50/90' : 'text-slate-400'
                    }`}
                  >
                    {m.shortTag}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Two-Column Body: Track List (Left) | Track Preview Panel (Right) */}
          <div className="mt-3 grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-[1.08fr_0.92fr]">
            {/* Left Column: Filters + Controls + Vertical Map List */}
            <div className="flex min-h-0 flex-col gap-2">
              {/* Biome Filter Bar */}
              <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                {BIOME_FILTERS.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setBiomeFilter(b.id)}
                    className={`shrink-0 cursor-pointer rounded-md border px-2 py-1 font-display text-[9.5px] font-bold tracking-[0.04em] uppercase transition-all ${
                      biomeFilter === b.id
                        ? 'border-orange-300/70 bg-gradient-to-b from-[#ff6a1a] to-[#ea580c] text-white'
                        : 'border-white/10 bg-[#202736]/80 text-slate-300 hover:border-white/25 hover:text-white'
                    }`}
                  >
                    {b.label}
                  </button>
                ))}
              </div>

              {/* Laps + AI Difficulty Strip */}
              <div className="flex flex-wrap items-center gap-3">
                {selectedMode !== 'elimination' && selectedMode !== 'sprint-race' && (
                  <div className="flex items-center gap-1">
                    <span className="mr-1 text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                      LAPS:
                    </span>
                    {[1, 2, 3, 5].map((lap) => (
                      <button
                        key={lap}
                        type="button"
                        data-testid={`laps-btn-${lap}`}
                        onClick={(e) => onSelectLaps(lap, e)}
                        className={`font-display h-6.5 min-w-6.5 cursor-pointer rounded-md border px-2 text-[11px] font-bold transition-all ${
                          selectedLaps === lap
                            ? 'border-orange-300/60 bg-orange-500/22 text-orange-200'
                            : 'border-white/10 bg-[#202736]/75 text-slate-300 hover:border-white/25'
                        }`}
                      >
                        {lap}
                      </button>
                    ))}
                  </div>
                )}

                <div className="flex items-center gap-1">
                  <span className="mr-1 text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                    AI:
                  </span>
                  {DIFFICULTIES.map((diff) => (
                    <button
                      key={diff.id}
                      type="button"
                      data-testid={`diff-btn-${diff.id}`}
                      onClick={(e) => onSelectDifficulty(diff.id, e)}
                      className={`h-6.5 cursor-pointer rounded-md border px-2.5 text-[11px] font-bold transition-all ${
                        selectedDifficulty === diff.id
                          ? 'border-orange-300/70 bg-gradient-to-b from-[#ff6a1a] to-[#ea580c] text-white'
                          : 'border-white/10 bg-[#202736]/75 text-slate-300 hover:border-white/25'
                      }`}
                    >
                      {diff.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Vertical Scrollable Track List */}
              <div className="glass-scroll flex max-h-[270px] min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto pr-1 sm:max-h-[304px]">
                {filteredMaps.map((mp) => {
                  const active = mp.id === selectedMapId;
                  return (
                    <button
                      key={mp.id}
                      type="button"
                      data-testid={`map-btn-${mp.id}`}
                      onClick={(e) => onSelectMap(mp.id, e)}
                      className={`relative flex min-h-[52px] w-full shrink-0 cursor-pointer items-center justify-between overflow-hidden rounded-lg border px-3 py-2 text-left transition-all ${
                        active
                          ? 'border-orange-400 bg-[#232b3b] shadow-[0_0_16px_rgba(249,115,22,0.2)]'
                          : 'border-white/10 bg-[#1e2533]/80 hover:border-white/25'
                      }`}
                    >
                      {/* Biome artwork tint fading in on the right */}
                      <div
                        className="pointer-events-none absolute inset-y-0 right-0 w-[62%]"
                        style={{ background: getBiomeBannerGradient(mp) }}
                      />

                      <div className="relative z-10 flex min-w-0 items-center gap-2">
                        {active && (
                          <span className="h-4 w-1 rounded-full bg-orange-400 shadow-[0_0_8px_#f97316]" />
                        )}
                        <div className="min-w-0">
                          <div className="font-display truncate text-sm leading-tight font-extrabold tracking-wide text-white uppercase">
                            {mp.name}
                          </div>
                          <div className="truncate text-[9.5px] font-semibold tracking-wider text-slate-300/85 uppercase">
                            {mp.badge} · {mp.lengthLabel}
                          </div>
                        </div>
                      </div>

                      <div className="relative z-10 flex shrink-0 items-center gap-2 pl-2">
                        {active && (
                          <span className="rounded bg-orange-500 px-1.5 py-0.5 font-display text-[9px] font-extrabold tracking-wider text-white uppercase">
                            SELECTED
                          </span>
                        )}
                        <span className="rounded border border-white/20 bg-black/45 px-2 py-0.5 font-display text-[9px] font-bold tracking-wider text-slate-100 uppercase backdrop-blur-sm">
                          {mp.surfaceLabel}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Right Column: Live Track Preview Card */}
            <div className="hidden min-h-0 flex-col justify-between gap-2.5 lg:flex">
              <div className="flex flex-1 flex-col justify-between rounded-xl border border-white/12 bg-[#121721]/82 p-3.5">
                {/* Preview Title */}
                <div>
                  <div className="text-[9.5px] font-bold tracking-[0.16em] text-slate-400 uppercase">
                    TRACK PREVIEW:
                  </div>
                  <div className="font-display truncate text-xl leading-tight font-extrabold tracking-wide text-white uppercase">
                    {activeMap.name}
                  </div>
                </div>

                {/* Split Row: SVG Map Preview (Left) | Biome Card + 2x3 Specs (Right) */}
                <div className="mt-2 grid flex-1 grid-cols-[1.05fr_0.95fr] gap-3">
                  {/* Left: Circuit Outline + Elevation Sparkline */}
                  <div className="flex flex-col justify-between">
                    <div className="h-[160px] w-full">
                      <TrackPreviewSvg data={trackMinimapData} />
                    </div>
                    <div className="mt-1 border-t border-white/10 pt-1">
                      <ElevationSparkline profile={trackMinimapData?.elevationProfile} />
                    </div>
                  </div>

                  {/* Right: Biome Showcase Banner + 2x3 Track Stats */}
                  <div className="flex flex-col justify-between gap-2">
                    <div
                      className="relative flex h-[92px] flex-col justify-end overflow-hidden rounded-lg border border-white/15 p-2.5"
                      style={{
                        background: `${getBiomeBannerGradient(activeMap)}, linear-gradient(145deg, ${hexFromInt(activeMap.skyMidColor ?? 0x263246)}, ${hexFromInt(activeMap.fogColor ?? 0x151c28)})`,
                      }}
                    >
                      <div className="text-[8.5px] font-bold tracking-[0.14em] text-amber-200 uppercase">
                        {activeMap.badge}
                      </div>
                      <div className="font-display truncate text-xs font-extrabold text-white uppercase">
                        {roundaboutCount}× 360° ROUNDABOUT{roundaboutCount > 1 ? 'S' : ''}
                      </div>
                      <div className="truncate text-[9px] font-semibold text-slate-200/90 uppercase">
                        {routeVariantLabel} · {activeMap.surfaceLabel}
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-x-2 gap-y-2 border-t border-white/10 pt-2">
                      <div>
                        <div className="text-[8.5px] font-bold tracking-wider text-slate-400 uppercase">LENGTH</div>
                        <div className="font-display text-xs font-bold text-white">{lengthStr}</div>
                      </div>
                      <div>
                        <div className="text-[8.5px] font-bold tracking-wider text-slate-400 uppercase">SECTORS</div>
                        <div className="font-display text-xs font-bold text-white">3</div>
                      </div>
                      <div>
                        <div className="text-[8.5px] font-bold tracking-wider text-slate-400 uppercase">LAP REC</div>
                        <div className="font-display text-xs font-bold text-cyan-200 tabular-nums">
                          {bestLapRecord ? formatPrecisionTime(bestLapRecord) : '--:--.--'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[8.5px] font-bold tracking-wider text-slate-400 uppercase">SKY</div>
                        <div className="font-display truncate text-[11px] font-bold text-white uppercase">
                          {todObj.label}
                        </div>
                      </div>
                      <div>
                        <div className="text-[8.5px] font-bold tracking-wider text-slate-400 uppercase">WEATHER</div>
                        <div className="font-display truncate text-[11px] font-bold text-white uppercase">
                          {weatherLabel}
                        </div>
                      </div>
                      <div>
                        <div className="text-[8.5px] font-bold tracking-wider text-slate-400 uppercase">DIFFICULTY</div>
                        <div className="flex items-center gap-0.5 pt-0.5">
                          {[1, 2, 3, 4, 5].map((s) => (
                            <Star
                              key={s}
                              className={`h-2.5 w-2.5 ${
                                s <= diffObj.stars ? 'fill-amber-400 text-amber-400' : 'text-slate-600'
                              }`}
                            />
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* 3 Compact Preview Action Buttons */}
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  data-testid="toggle-random-routes-btn"
                  aria-pressed={randomRoutes}
                  onClick={onToggleRandomRoutes}
                  className={`flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-lg border font-display text-[10.5px] font-bold uppercase transition ${
                    randomRoutes
                      ? 'border-emerald-400/55 bg-emerald-500/18 text-emerald-200'
                      : 'border-white/14 bg-[#202736]/80 text-slate-200 hover:border-white/28'
                  }`}
                >
                  <Shuffle className="h-3 w-3" />
                  <span>{randomRoutes ? 'RANDOM' : 'FIXED'}</span>
                </button>
                <button
                  type="button"
                  data-testid="roll-route-btn"
                  onClick={onRollRoute}
                  className="flex h-8 cursor-pointer items-center justify-center gap-1.5 truncate rounded-lg border border-white/14 bg-[#202736]/80 px-2 font-display text-[10.5px] font-bold text-amber-200 uppercase transition hover:border-amber-300/50"
                >
                  <SlidersHorizontal className="h-3 w-3 shrink-0" />
                  <span className="truncate">{routeVariantLabel}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowEnvControls((v) => !v)}
                  className={`flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-lg border font-display text-[10.5px] font-bold uppercase transition ${
                    showEnvControls
                      ? 'border-orange-300/60 bg-orange-500/20 text-orange-100'
                      : 'border-white/14 bg-[#202736]/80 text-slate-200 hover:border-white/28'
                  }`}
                >
                  <Sun className="h-3 w-3" />
                  <span>SKY &amp; CAM</span>
                </button>
              </div>
            </div>
          </div>

          {/* Expandable Environment & Camera Strip */}
          {showEnvControls && (
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2.5 border-t border-white/10 pt-2.5">
              <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Time of day">
                <span className="mr-1 text-[10px] font-bold tracking-wider text-slate-400 uppercase">Sky</span>
                {TIMES_OF_DAY.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    data-testid={`tod-btn-${t.id}`}
                    onClick={(e) => onSelectTimeOfDay(t.id, e)}
                    className={`h-6 cursor-pointer rounded-md px-2 text-[10px] font-semibold ${
                      selectedTimeOfDay === t.id
                        ? 'border border-cyan-300/60 bg-cyan-400/20 text-cyan-100'
                        : 'border border-white/10 bg-white/5 text-slate-300'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Weather">
                <span className="mr-1 text-[10px] font-bold tracking-wider text-slate-400 uppercase">Weather</span>
                {WEATHERS.map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    data-testid={`weather-btn-${w.id}`}
                    onClick={(e) => onSelectWeather(w.id, e)}
                    className={`h-6 cursor-pointer rounded-md px-2 text-[10px] font-semibold ${
                      selectedWeather === w.id
                        ? 'border border-amber-300/60 bg-amber-400/20 text-amber-100'
                        : 'border border-white/10 bg-white/5 text-slate-300'
                    }`}
                  >
                    {w.label}
                  </button>
                ))}
              </div>
              {onSelectCameraPreset && (
                <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Camera">
                  <Camera className="mr-0.5 h-3 w-3 text-slate-400" />
                  {CAM_OPTIONS.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => onSelectCameraPreset(c.id)}
                      className={`h-6 cursor-pointer rounded-md px-2 text-[10px] font-semibold ${
                        cameraPreset === c.id
                          ? 'border border-white/40 bg-white/18 text-white'
                          : 'border border-white/10 bg-white/5 text-slate-300'
                      }`}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Footer: Active Car + Garage / Tune + Bold Chamfered START RACE CTA */}
          <div className="mt-3 flex shrink-0 flex-col gap-2.5 border-t border-white/10 pt-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <span
                className="h-8 w-8 shrink-0 rounded-full border-2 border-white/35 shadow-[0_0_12px_rgba(0,0,0,0.5)]"
                style={{ backgroundColor: `#${selectedColor.toString(16).padStart(6, '0')}` }}
              />
              <div className="min-w-0">
                <div className="font-display truncate text-lg leading-none font-extrabold text-white uppercase">
                  {activeSpec.name}
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] font-semibold tracking-[0.08em] text-slate-300 uppercase">
                  <span>CLASS: {activeSpec.classLabel}</span>
                  <span className="text-white/25">|</span>
                  <span>{activeSpec.drivetrain}</span>
                  <span className="text-white/25">|</span>
                  <span>{activeSpec.massKg} KG</span>
                  <span className="text-white/25">|</span>
                  <span>SPEED: {activeSpec.speedStat}</span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                data-testid="open-garage-btn"
                onClick={onOpenGarage}
                className="flex h-11 cursor-pointer items-center gap-2 rounded-lg border border-white/16 bg-[#202736]/85 px-4 font-display text-xs font-bold tracking-[0.08em] text-slate-100 uppercase transition hover:border-white/35 hover:bg-[#2a3446]"
              >
                <Wrench className="h-4 w-4 text-slate-200" />
                <span>Garage · 26 Cars</span>
              </button>
              <button
                type="button"
                onClick={onOpenGarage}
                className="hidden h-11 cursor-pointer items-center gap-2 rounded-lg border border-white/16 bg-[#202736]/85 px-4 font-display text-xs font-bold tracking-[0.08em] text-slate-100 uppercase transition hover:border-white/35 hover:bg-[#2a3446] sm:flex"
              >
                <Settings className="h-4 w-4 text-slate-200" />
                <span>Upgrade / Tune</span>
              </button>
              <button
                type="button"
                data-start="true"
                onClick={onStartRace}
                className="font-display flex h-11 cursor-pointer items-center gap-2.5 rounded-lg border border-orange-300/70 bg-gradient-to-b from-[#ff6a1a] to-[#ea580c] px-6 text-left text-white shadow-[0_8px_28px_rgba(249,115,22,0.48),inset_0_1px_0_rgba(255,255,255,0.35)] transition hover:brightness-110"
              >
                <div className="flex flex-col leading-none">
                  <span className="text-base font-extrabold tracking-[0.1em] uppercase">START RACE</span>
                  <span className="mt-0.5 truncate text-[8.5px] font-bold tracking-[0.1em] text-orange-100/90 uppercase">
                    {activeMap.name} · {selectedLaps} LAP{selectedLaps > 1 ? 'S' : ''}
                  </span>
                </div>
                <ChevronRight className="h-5 w-5" />
              </button>
            </div>
          </div>
        </div>

        <p className="hud-shadow text-center text-[10.5px] font-semibold tracking-wide text-slate-200/90">
          Navigation: Click Track · [Enter] Start · [C] Camera · [P] Pause · {activeMode.description}
        </p>
      </div>

      {/* v5.8 Changelog Modal */}
      {showChangelog && (
        <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Salmon Drift v5.8 Changes"
            className="glass-panel-strong animate-glass-in flex max-h-[85vh] w-full max-w-xl flex-col gap-4 overflow-hidden rounded-2xl p-5 select-text sm:p-6"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div>
                <span className="text-xs font-semibold tracking-[0.16em] text-amber-300 uppercase">
                  Release Notes
                </span>
                <h2 className="font-display mt-0.5 text-2xl font-bold text-white">
                  Salmon Drift v5.8
                </h2>
              </div>
              <button
                type="button"
                data-testid="close-changelog-btn"
                onClick={() => setShowChangelog(false)}
                className="glass-btn flex cursor-pointer items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-200"
              >
                <X className="h-4 w-4" />
                <span>Close</span>
              </button>
            </div>
            <ul className="glass-scroll space-y-2.5 overflow-y-auto pr-1 text-xs leading-relaxed text-slate-200 sm:text-sm">
              {V51_CHANGES.map((item, idx) => {
                const [lead, ...rest] = item.split(':');
                return (
                  <li key={idx} className="rounded-xl border border-white/8 bg-white/4 px-3.5 py-2.5">
                    <span className="font-bold text-amber-300">{lead}:</span>
                    <span className="text-slate-200">{rest.join(':')}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
