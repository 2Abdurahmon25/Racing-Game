import React, { useMemo, useState } from 'react';
import {
  Camera,
  ChevronRight,
  Compass,
  Gauge,
  Infinity as InfinityIcon,
  Settings,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Trophy,
  Wrench,
  X,
} from 'lucide-react';
import { CarSpec } from '../game/cars';
import { MapConfig, MAP_CATALOG, MapId } from '../game/maps';
import { RACE_MODES } from '../game/modes/modeManager';
import { ChaseCameraPreset, DifficultyLevel, MapBiomeGroup, RaceMode, TimeOfDay, WeatherType } from '../game/types';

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
  driverTitle?: string;
  credits: number;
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

const DIFFICULTIES: Array<{ id: DifficultyLevel; label: string }> = [
  { id: 'rookie', label: 'Rookie' },
  { id: 'pro', label: 'Pro' },
  { id: 'ace', label: 'Ace' },
  { id: 'legend', label: 'Legend' },
];

const TIMES_OF_DAY: Array<{ id: TimeOfDay; label: string }> = [
  { id: 'auto', label: 'Map' },
  { id: 'dawn', label: 'Dawn' },
  { id: 'noon', label: 'Noon' },
  { id: 'sunset', label: 'Dusk' },
  { id: 'night', label: 'Night' },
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
  { id: 'cartoon', label: 'LEGO & Toon' },
  { id: 'f1', label: 'F1 GP' },
  { id: 'desert', label: 'Desert' },
  { id: 'coastal', label: 'Coast' },
  { id: 'mountain', label: 'Mountain' },
  { id: 'forest', label: 'Forest' },
  { id: 'rural', label: 'Rural' },
  { id: 'snow', label: 'Snow' },
  { id: 'urban', label: 'Industrial' },
];

const V36_CHANGES = [
  'v3.6.3 New Race HUD: 1-for-1 motorsport layout with Position + Trophy card, Live Leaderboard strip, top-center Lap Timer capsule with dynamic status pill, Drift Score & multiplier bar, tactical grid Minimap with compass arrow, Telemetry card, large circular analog Tachometer with G-gear badge, and segmented Nitro [N2O] bar.',
  'Solid Object Collisions: Trees, palms, cacti, off-road rocks, buildings, brick arches, floodlight poles & roundabout islands are now physically solid with glancing bounce response.',
  '360° Circle Drive-Arounds on ALL 24 Maps: Every circuit now features at least one full drivable circular roundabout with curbs, dashed ring lanes, and a unique central monument (F1 tracks have two giant carousels!).',
  'Super-Random Routes: Expanded from 4 to 7 wild procedural modes (Chicane, Sweeper, Reverse, Alt Split, Hairpin, Switchback, Wild Chaos) with global stretch, twist & injected extra bends.',
  '3 New Cartoon / LEGO Maps: Bricktown GP (studded LEGO city & castle roundabout), Toy Block Canyon (colorful primary mesas), and Toon Island (striped lighthouse & umbrellas).',
  '3 New F1 Grand Prix Maps: Monza Carousel F1, Apex Ring F1, and Marina Night F1 with slick racing tarmac, continuous red/white FIA curbs, grandstands, floodlights & twin 360° carousels.',
  'Upgraded Vehicle Physics: Dual-zone Pacejka grip curve, counter-steer recovery, lift-off nose tuck, trail-brake bite, stronger speed-scaled aero downforce & buttery 360° carousel drift stability.',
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
    case 'verdant-wasteland':
    case 'redwood-canopy':
      return 'forest';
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
  }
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
  cameraPreset = 'chase',
  randomRoutes,
  routeVariantLabel,
  driverLevel,
  driverTitle = 'Paddock Newcomer',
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

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-4 sm:p-6">
      {/* Top Floating Brand & Profile Bar */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <h1 className="font-display hud-shadow text-3xl leading-none font-bold tracking-tight text-white sm:text-5xl">
              SALMON <span className="text-amber-400">DRIFT</span>
            </h1>
            <button
              type="button"
              data-testid="open-changelog-btn"
              onClick={() => setShowChangelog(true)}
              className="pointer-events-auto hud-glass flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 font-display text-[11px] font-bold tracking-[0.16em] text-amber-300 uppercase transition hover:border-amber-300/60 hover:text-amber-200"
            >
              <Sparkles className="h-3 w-3" />
              <span>v3.6.3</span>
            </button>
          </div>
          <p className="hud-shadow mt-1.5 flex items-center gap-1.5 truncate text-xs font-medium text-slate-200/90 sm:text-sm">
            <Compass className="h-3.5 w-3.5 shrink-0 text-amber-400/90" />
            <span className="truncate">
              {activeMap.name} · {routeVariantLabel} · {activeMap.surfaceLabel}
            </span>
          </p>
        </div>

        <div className="pointer-events-auto flex shrink-0 items-center gap-2">
          <button
            type="button"
            data-testid="open-settings-btn"
            onClick={onOpenSettings}
            className="hud-glass flex cursor-pointer items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-semibold tracking-wide text-slate-100 backdrop-blur-md transition hover:border-white/30"
          >
            <Settings className="h-4 w-4 text-slate-200" />
            <span className="hidden sm:inline">Settings</span>
          </button>
          <button
            type="button"
            data-testid="open-career-btn"
            onClick={onOpenCareer}
            className="hud-glass flex cursor-pointer items-center gap-2.5 rounded-xl px-3.5 py-2 text-left backdrop-blur-md transition hover:border-white/30"
          >
            <Trophy className="h-4 w-4 shrink-0 text-amber-400" />
            <div>
              <div className="text-[10px] font-semibold tracking-[0.12em] text-amber-300 uppercase">
                Lvl {driverLevel} · {driverTitle}
              </div>
              <div className="font-display flex items-center gap-1 text-sm leading-tight font-bold text-white">
                <InfinityIcon className="h-4 w-4 text-cyan-300" />
                <span>CR</span>
              </div>
            </div>
          </button>
        </div>
      </div>

      {/* Bottom Liquid-Glass Command Deck */}
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-2">
        <div className="glass-panel animate-glass-in pointer-events-auto flex max-h-[68vh] w-full flex-col rounded-2xl p-3.5 sm:p-4">
          {/* Mode Selector (full width, zero clipping) + Controls Strip */}
          <div className="flex flex-col gap-2 border-b border-white/10 pb-2.5">
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 lg:grid-cols-7" role="group" aria-label="Race mode">
              {RACE_MODES.map((m) => {
                const active = m.id === selectedMode;
                return (
                  <button
                    key={m.id}
                    type="button"
                    data-testid={`mode-btn-${m.id}`}
                    onClick={(e) => onSelectMode(m.id, e)}
                    className={`min-w-0 cursor-pointer rounded-xl px-2.5 py-1.5 text-left transition-all ${
                      active ? 'glass-card-active text-white' : 'glass-card text-slate-300 hover:text-white'
                    }`}
                  >
                    <div className="truncate text-xs leading-tight font-bold">{m.name}</div>
                    <div className="truncate text-[9px] font-medium tracking-wider text-amber-300/80 uppercase">
                      {m.shortTag}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2.5">
                {selectedMode !== 'elimination' && selectedMode !== 'sprint-race' && (
                  <div className="flex items-center gap-1">
                    <span className="mr-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                      Laps
                    </span>
                    {[1, 2, 3, 5].map((lap) => (
                      <button
                        key={lap}
                        type="button"
                        data-testid={`laps-btn-${lap}`}
                        onClick={(e) => onSelectLaps(lap, e)}
                        className={`font-display h-6.5 min-w-6.5 cursor-pointer rounded-lg px-2 text-[11px] font-bold transition-all ${
                          selectedLaps === lap ? 'glass-card-active text-amber-200' : 'glass-card text-slate-300'
                        }`}
                      >
                        {lap}
                      </button>
                    ))}
                  </div>
                )}

                <div className="flex items-center gap-1">
                  <span className="mr-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                    AI
                  </span>
                  {DIFFICULTIES.map((diff) => (
                    <button
                      key={diff.id}
                      type="button"
                      data-testid={`diff-btn-${diff.id}`}
                      onClick={(e) => onSelectDifficulty(diff.id, e)}
                      className={`h-6.5 cursor-pointer rounded-lg px-2.5 text-[11px] font-semibold transition-all ${
                        selectedDifficulty === diff.id
                          ? 'border border-cyan-300/60 bg-cyan-400/18 text-cyan-100'
                          : 'glass-card text-slate-300'
                      }`}
                    >
                      {diff.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  data-testid="toggle-random-routes-btn"
                  aria-pressed={randomRoutes}
                  onClick={onToggleRandomRoutes}
                  className={`flex h-6.5 cursor-pointer items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold transition-all ${
                    randomRoutes
                      ? 'border border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
                      : 'glass-card text-slate-300'
                  }`}
                >
                  <Shuffle className="h-3 w-3" />
                  {randomRoutes ? 'Random' : 'Fixed'}
                </button>
                <button
                  type="button"
                  data-testid="roll-route-btn"
                  onClick={onRollRoute}
                  className="glass-btn h-6.5 cursor-pointer rounded-lg px-2.5 text-[11px] font-semibold text-amber-200"
                >
                  {routeVariantLabel}
                </button>
                <button
                  type="button"
                  onClick={() => setShowEnvControls((v) => !v)}
                  className={`flex h-6.5 cursor-pointer items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold transition-all ${
                    showEnvControls ? 'bg-white/16 text-white' : 'glass-card text-slate-300'
                  }`}
                >
                  <SlidersHorizontal className="h-3 w-3" />
                  <span className="hidden sm:inline">Sky &amp; Cam</span>
                </button>
              </div>
            </div>
          </div>

          {/* Biome Filter Bar */}
          <div className="mt-2 flex items-center gap-1 overflow-x-auto pb-0.5">
            {BIOME_FILTERS.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => setBiomeFilter(b.id)}
                className={`shrink-0 cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-all ${
                  biomeFilter === b.id
                    ? 'bg-white/16 text-white'
                    : 'text-slate-400 hover:bg-white/8 hover:text-slate-200'
                }`}
              >
                {b.label}
              </button>
            ))}
          </div>

          {/* 18-Map Scrollable Grid */}
          <div className="glass-scroll mt-2.5 grid max-h-[168px] min-h-0 flex-1 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
            {filteredMaps.map((mp) => {
              const active = mp.id === selectedMapId;
              return (
                <button
                  key={mp.id}
                  type="button"
                  data-testid={`map-btn-${mp.id}`}
                  onClick={(e) => onSelectMap(mp.id, e)}
                  className={`cursor-pointer rounded-xl px-2.5 py-2 text-left transition-all ${
                    active ? 'glass-card-active' : 'glass-card'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate text-[8.5px] font-semibold tracking-[0.06em] text-amber-300/90 uppercase">
                      {mp.badge}
                    </span>
                    <span className="font-display shrink-0 text-[9.5px] font-medium text-slate-400">
                      {mp.lengthLabel}
                    </span>
                  </div>
                  <div className="mt-0.5 truncate text-xs font-bold text-white">{mp.name}</div>
                  <div className="truncate text-[10px] text-slate-400">{mp.surfaceLabel}</div>
                </button>
              );
            })}
          </div>

          {/* Expandable Environment & Camera Strip */}
          {showEnvControls && (
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2.5 border-t border-white/10 pt-2.5">
              <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Time of day">
                <span className="mr-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">Sky</span>
                {TIMES_OF_DAY.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    data-testid={`tod-btn-${t.id}`}
                    onClick={(e) => onSelectTimeOfDay(t.id, e)}
                    className={`h-6 cursor-pointer rounded-md px-2 text-[10px] font-semibold ${
                      selectedTimeOfDay === t.id
                        ? 'border border-cyan-300/60 bg-cyan-400/20 text-cyan-100'
                        : 'glass-card text-slate-300'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Weather">
                <span className="mr-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">Weather</span>
                {WEATHERS.map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    data-testid={`weather-btn-${w.id}`}
                    onClick={(e) => onSelectWeather(w.id, e)}
                    className={`h-6 cursor-pointer rounded-md px-2 text-[10px] font-semibold ${
                      selectedWeather === w.id
                        ? 'border border-amber-300/60 bg-amber-400/20 text-amber-100'
                        : 'glass-card text-slate-300'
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
                          : 'glass-card text-slate-300'
                      }`}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Footer: Active Car + Garage + Race CTA */}
          <div className="mt-3 flex shrink-0 flex-col gap-2.5 border-t border-white/10 pt-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <span
                className="h-7 w-7 shrink-0 rounded-full border border-white/40 shadow-inner"
                style={{ backgroundColor: `#${selectedColor.toString(16).padStart(6, '0')}` }}
              />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[10px] font-semibold tracking-[0.14em] text-amber-300/90 uppercase">
                  <Gauge className="h-3 w-3" />
                  <span>
                    {activeSpec.classLabel} · {activeSpec.drivetrain} · {activeSpec.massKg} kg
                  </span>
                </div>
                <div className="font-display truncate text-lg leading-tight font-bold text-white">
                  {activeSpec.name}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                data-testid="open-garage-btn"
                onClick={onOpenGarage}
                className="glass-btn flex cursor-pointer items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold text-slate-100"
              >
                <Wrench className="h-4 w-4 text-amber-300" />
                <span>Garage · 25 Cars</span>
              </button>
              <button
                type="button"
                data-start="true"
                onClick={onStartRace}
                className="glass-btn-primary font-display flex cursor-pointer items-center gap-1.5 rounded-xl px-7 py-2.5 text-base font-extrabold tracking-wider uppercase"
              >
                <span>Race</span>
                <ChevronRight className="h-5 w-5" />
              </button>
            </div>
          </div>
        </div>

        <p className="mx-auto rounded-lg bg-[#090d16]/55 px-3 py-1 text-center text-[11px] font-medium tracking-wide text-slate-200/90">
          {activeMode.description} · C Camera · P Pause · R Restart
        </p>
      </div>

      {/* v3.6.3 Changelog Modal */}
      {showChangelog && (
        <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm">
          <div
            role="dialog"
            aria-label="Salmon Drift v3.6.3 Changes"
            className="glass-panel-strong animate-glass-in flex max-h-[85vh] w-full max-w-xl flex-col gap-4 overflow-hidden rounded-2xl p-5 sm:p-6"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div>
                <span className="text-[10px] font-semibold tracking-[0.2em] text-amber-300 uppercase">
                  Release Notes
                </span>
                <h2 className="font-display mt-0.5 text-2xl font-bold text-white">
                  Salmon Drift v3.6.3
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
              {V36_CHANGES.map((item, idx) => {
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
