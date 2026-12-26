import React from 'react';
import { CarSpec } from '../game/cars';
import { MapConfig, MAP_CATALOG, MapId } from '../game/maps';
import { RACE_MODES } from '../game/modes/modeManager';
import { DifficultyLevel, RaceMode, TimeOfDay, WeatherType } from '../game/types';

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
  randomRoutes: boolean;
  routeVariantLabel: string;
  driverLevel: number;
  credits: number;
  onSelectMap: (mapId: MapId, e: React.MouseEvent<HTMLButtonElement>) => void;
  onSelectMode: (mode: RaceMode, e: React.MouseEvent<HTMLButtonElement>) => void;
  onSelectLaps: (laps: number, e: React.MouseEvent<HTMLButtonElement>) => void;
  onSelectDifficulty: (diff: DifficultyLevel, e: React.MouseEvent<HTMLButtonElement>) => void;
  onSelectTimeOfDay: (tod: TimeOfDay, e: React.MouseEvent<HTMLButtonElement>) => void;
  onSelectWeather: (weather: WeatherType, e: React.MouseEvent<HTMLButtonElement>) => void;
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
  randomRoutes,
  routeVariantLabel,
  driverLevel,
  credits,
  onSelectMap,
  onSelectMode,
  onSelectLaps,
  onSelectDifficulty,
  onSelectTimeOfDay,
  onSelectWeather,
  onToggleRandomRoutes,
  onRollRoute,
  onOpenGarage,
  onOpenCareer,
  onOpenSettings,
  onStartRace,
}: TitleScreenProps) {
  const activeMode = RACE_MODES.find((m) => m.id === selectedMode) ?? RACE_MODES[0];

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-4 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-hud hud-shadow text-3xl leading-none font-extrabold tracking-wide text-[#d8dde8] italic sm:text-5xl">
            SALMON <span className="text-[#ff6414]">DRIFT</span>
            <span className="ml-2 align-middle text-sm font-bold tracking-[0.2em] text-amber-300/90 not-italic sm:text-base">
              V2.2.2
            </span>
          </h1>
          <p className="hud-shadow mt-1 truncate text-[11px] font-bold tracking-[0.18em] text-amber-200/90 uppercase sm:text-sm sm:tracking-[0.2em]">
            {activeMap.name} · {routeVariantLabel} · {activeMap.subtitle}
          </p>
        </div>
        <div className="pointer-events-auto flex shrink-0 flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            data-testid="open-settings-btn"
            onClick={onOpenSettings}
            className="forza-btn cursor-pointer rounded-xl border border-white/18 bg-[#0f141e]/85 px-3 py-2 font-hud text-sm font-extrabold tracking-wider text-slate-200 italic hover:border-cyan-300/60 sm:px-3.5 sm:text-base"
          >
            SETTINGS
          </button>
          <button
            type="button"
            data-testid="open-career-btn"
            onClick={onOpenCareer}
            className="forza-btn cursor-pointer rounded-xl border border-white/18 bg-[#0f141e]/85 px-3 py-1.5 text-right hover:border-amber-300/60 sm:px-3.5 sm:py-2"
          >
            <div className="text-[9px] font-bold tracking-[0.16em] text-amber-300/90 uppercase sm:text-[10px]">
              LVL {driverLevel} · CAREER
            </div>
            <div className="font-hud text-base leading-tight font-extrabold text-[#d8dde8] italic sm:text-lg">
              {credits.toLocaleString()} CR
            </div>
          </button>
        </div>
      </div>

      <div className="flex flex-col items-center gap-2">
        <div className="forza-panel pointer-events-auto flex max-h-[74vh] w-full max-w-6xl flex-col rounded-2xl p-3 sm:max-h-none sm:p-4">
          <div className="min-h-0 flex-1 overflow-y-auto pr-0.5 sm:overflow-visible sm:pr-0">
            {/* Event Mode, Laps & Difficulty Row */}
          <div className="mb-2.5 flex flex-col gap-2 border-b border-white/10 pb-2.5 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Race mode">
              {RACE_MODES.map((m) => {
                const active = m.id === selectedMode;
                return (
                  <button
                    key={m.id}
                    type="button"
                    data-testid={`mode-btn-${m.id}`}
                    onClick={(e) => onSelectMode(m.id, e)}
                    className={`forza-btn cursor-pointer rounded-lg border px-2.5 py-1.5 text-left ${
                      active
                        ? 'border-[#ff6414] bg-[#ff6414]/25 text-[#ece8e1]'
                        : 'border-white/12 bg-white/5 text-slate-300 hover:border-white/30'
                    }`}
                  >
                    <div className="font-hud text-sm leading-none font-extrabold tracking-wide italic sm:text-base">
                      {m.name}
                    </div>
                    <div className="mt-0.5 text-[9px] font-bold tracking-wider text-amber-300/85 uppercase">
                      {m.shortTag}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {selectedMode !== 'elimination' && (
                <div className="flex items-center gap-1">
                  <span className="mr-1 text-[10px] font-bold tracking-wider text-slate-300 uppercase">
                    Laps
                  </span>
                  {[1, 2, 3, 5].map((lap) => (
                    <button
                      key={lap}
                      type="button"
                      data-testid={`laps-btn-${lap}`}
                      onClick={(e) => onSelectLaps(lap, e)}
                      className={`forza-btn h-7 min-w-7 cursor-pointer rounded-md border px-2 text-xs font-extrabold ${
                        selectedLaps === lap
                          ? 'border-[#ff6414] bg-[#ff6414]/25 text-[#d8dde8]'
                          : 'border-white/12 bg-white/5 text-slate-300 hover:border-white/30'
                      }`}
                    >
                      {lap}
                    </button>
                  ))}
                </div>
              )}

              <div className="flex items-center gap-1">
                <span className="mr-1 text-[10px] font-bold tracking-wider text-slate-300 uppercase">
                  AI
                </span>
                {DIFFICULTIES.map((diff) => (
                  <button
                    key={diff.id}
                    type="button"
                    data-testid={`diff-btn-${diff.id}`}
                    onClick={(e) => onSelectDifficulty(diff.id, e)}
                    className={`forza-btn h-7 cursor-pointer rounded-md border px-2 text-[11px] font-bold uppercase ${
                      selectedDifficulty === diff.id
                        ? 'border-amber-300/80 bg-amber-400/20 text-amber-200'
                        : 'border-white/12 bg-white/5 text-slate-300 hover:border-white/30'
                    }`}
                  >
                    {diff.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {MAP_CATALOG.map((mp) => {
              const active = mp.id === selectedMapId;
              return (
                <button
                  key={mp.id}
                  type="button"
                  data-testid={`map-btn-${mp.id}`}
                  onClick={(e) => onSelectMap(mp.id, e)}
                  className={`forza-btn cursor-pointer rounded-xl border px-3 py-2 text-left ${
                    active
                      ? 'border-[#ff6414] bg-[#ff6414]/20'
                      : 'border-white/12 bg-white/5 hover:border-white/35'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-[10px] font-bold tracking-wider text-amber-300">
                      {mp.badge}
                    </span>
                    <span className="shrink-0 text-[10px] font-bold tracking-wider text-slate-300">
                      {mp.lengthLabel}
                    </span>
                  </div>
                  <div className="font-hud mt-0.5 truncate text-lg leading-tight font-extrabold tracking-wide text-[#d8dde8] italic">
                    {mp.name}
                  </div>
                  <div className="mt-0.5 truncate text-[11px] text-slate-300">{mp.surfaceLabel}</div>
                </button>
              );
            })}
          </div>

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2">
            <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Time of day">
              <span className="mr-1 text-[10px] font-bold tracking-wider text-slate-300 uppercase">
                Sky
              </span>
              {TIMES_OF_DAY.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  data-testid={`tod-btn-${t.id}`}
                  onClick={(e) => onSelectTimeOfDay(t.id, e)}
                  className={`forza-btn h-6 cursor-pointer rounded-md border px-2 text-[10px] font-bold uppercase ${
                    selectedTimeOfDay === t.id
                      ? 'border-cyan-300/80 bg-cyan-400/20 text-cyan-100'
                      : 'border-white/12 bg-white/5 text-slate-300 hover:border-white/30'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Weather">
              <span className="mr-1 text-[10px] font-bold tracking-wider text-slate-300 uppercase">
                Weather
              </span>
              {WEATHERS.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  data-testid={`weather-btn-${w.id}`}
                  onClick={(e) => onSelectWeather(w.id, e)}
                  className={`forza-btn h-6 cursor-pointer rounded-md border px-2 text-[10px] font-bold uppercase ${
                    selectedWeather === w.id
                      ? 'border-amber-300/80 bg-amber-400/20 text-amber-100'
                      : 'border-white/12 bg-white/5 text-slate-300 hover:border-white/30'
                  }`}
                >
                  {w.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Route variant">
              <span className="mr-0.5 text-[10px] font-bold tracking-wider text-slate-300 uppercase">
                Route
              </span>
              <button
                type="button"
                data-testid="toggle-random-routes-btn"
                aria-pressed={randomRoutes}
                onClick={onToggleRandomRoutes}
                className={`forza-btn h-6 cursor-pointer rounded-md border px-2 text-[10px] font-bold uppercase ${
                  randomRoutes
                    ? 'border-emerald-400/80 bg-emerald-500/20 text-emerald-100'
                    : 'border-white/12 bg-white/5 text-slate-300 hover:border-white/30'
                }`}
              >
                {randomRoutes ? 'Random: On' : 'Random: Off'}
              </button>
              <button
                type="button"
                data-testid="roll-route-btn"
                onClick={onRollRoute}
                className="forza-btn h-6 cursor-pointer rounded-md border border-amber-300/60 bg-amber-400/15 px-2 text-[10px] font-bold text-amber-100 uppercase hover:bg-amber-400/25"
              >
                Roll · {routeVariantLabel}
              </button>
            </div>
          </div>
          </div>

          <div className="mt-2.5 flex shrink-0 flex-col gap-2.5 border-t border-white/10 pt-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <span
                className="h-5 w-5 shrink-0 rounded-full border-2 border-[#d8dde8]/65"
                style={{ backgroundColor: `#${selectedColor.toString(16).padStart(6, '0')}` }}
              />
              <div>
                <div className="text-[11px] font-bold tracking-[0.18em] text-amber-300/90 uppercase">
                  {activeSpec.classLabel} · {activeSpec.drivetrain} · {activeSpec.tagline}
                </div>
                <div className="font-hud text-lg leading-tight font-extrabold text-[#d8dde8] italic sm:text-xl">
                  {activeSpec.name}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                data-testid="open-garage-btn"
                onClick={onOpenGarage}
                className="forza-btn cursor-pointer rounded-xl border border-amber-300/45 bg-amber-400/15 px-5 py-2.5 font-hud text-xl font-extrabold tracking-wider text-amber-200/90 italic hover:bg-amber-400/25"
              >
                3D GARAGE
              </button>
              <button
                type="button"
                data-start="true"
                onClick={onStartRace}
                className="forza-btn cursor-pointer rounded-xl bg-[#ff6414] px-8 py-2.5 font-hud text-2xl font-extrabold tracking-wider text-[#ece8e1] italic hover:bg-[#ff7a33]"
              >
                RACE
              </button>
            </div>
          </div>
        </div>

        <p className="hud-shadow text-center text-[11px] font-bold tracking-widest text-[#d8dde8]/85 uppercase sm:text-xs">
          {activeMode.description} · WASD / Arrows Drive · Space Boost · P Pause · R Restart
        </p>
      </div>
    </div>
  );
}
