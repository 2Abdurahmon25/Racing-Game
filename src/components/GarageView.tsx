import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  Infinity as InfinityIcon,
  Paintbrush,
  Zap,
} from 'lucide-react';
import {
  CALIPER_COLORS,
  CAR_CATALOG,
  CAR_CATEGORIES,
  CarCategory,
  CarId,
  CarSpec,
  computeEffectiveCarStats,
  EXHAUST_STYLES,
  LIVERY_PATTERNS,
  PAINT_FINISHES,
  PAINT_SWATCHES,
  RIM_FINISHES,
  RimFinishId,
  SPOILER_STYLES,
  UNDERGLOW_OPTIONS,
  UPGRADE_DEFS,
  WHEEL_STYLES,
  WINDOW_TINTS,
} from '../game/cars';
import { MapConfig } from '../game/maps';
import {
  CarUpgrades,
  ExhaustStyle,
  GarageCameraPreset,
  LiveryPattern,
  PaintFinish,
  SpoilerStyle,
  UpgradeKey,
  WheelStyle,
  WindowTint,
} from '../game/types';
import { StatBar } from './StatBar';

interface GarageViewProps {
  activeSpec: CarSpec;
  activeMap: MapConfig;
  selectedCarId: CarId;
  selectedColor: number;
  selectedPaintFinish: PaintFinish;
  selectedRimFinish: RimFinishId;
  selectedWheelStyle: WheelStyle;
  selectedSpoilerStyle: SpoilerStyle;
  selectedLiveryPattern: LiveryPattern;
  selectedUnderglowColor: number | null;
  selectedWindowTint: WindowTint;
  selectedCaliperColor: number;
  selectedExhaustStyle: ExhaustStyle;
  upgrades: CarUpgrades;
  unlockedCars: CarId[];
  credits: number;
  driverLevel: number;
  onSelectCar: (carId: CarId, e: React.MouseEvent<HTMLButtonElement>) => void;
  onSelectColor: (color: number, e: React.MouseEvent<HTMLButtonElement>) => void;
  onSelectPaintFinish: (finish: PaintFinish, e: React.MouseEvent<HTMLButtonElement>) => void;
  onSelectRim: (rimId: RimFinishId, e: React.MouseEvent<HTMLButtonElement>) => void;
  onSelectWheelStyle: (style: WheelStyle, e: React.MouseEvent<HTMLButtonElement>) => void;
  onSelectSpoiler: (style: SpoilerStyle, e: React.MouseEvent<HTMLButtonElement>) => void;
  onSelectLivery: (pattern: LiveryPattern, e: React.MouseEvent<HTMLButtonElement>) => void;
  onSelectUnderglow: (color: number | null, e: React.MouseEvent<HTMLButtonElement>) => void;
  onSelectWindowTint: (tint: WindowTint, e: React.MouseEvent<HTMLButtonElement>) => void;
  onSelectCaliperColor: (color: number, e: React.MouseEvent<HTMLButtonElement>) => void;
  onSelectExhaustStyle: (style: ExhaustStyle, e: React.MouseEvent<HTMLButtonElement>) => void;
  onSetCameraPreset: (preset: GarageCameraPreset, e: React.MouseEvent<HTMLButtonElement>) => void;
  onUnlockCar: (carId: CarId, e: React.MouseEvent<HTMLButtonElement>) => void;
  onBuyUpgrade: (key: UpgradeKey, e: React.MouseEvent<HTMLButtonElement>) => void;
  onCloseGarage: (e?: React.MouseEvent<HTMLButtonElement>) => void;
  onStartRace: (e?: React.MouseEvent<HTMLButtonElement>) => void;
}

const CAMERA_PRESETS: Array<{ id: GarageCameraPreset; label: string }> = [
  { id: 'hero', label: 'Hero' },
  { id: 'front', label: 'Front' },
  { id: 'rear', label: 'Rear' },
  { id: 'wheel', label: 'Wheel' },
  { id: 'interior', label: 'Interior' },
  { id: 'top', label: 'Top' },
];

export function GarageView({
  activeSpec,
  activeMap,
  selectedCarId,
  selectedColor,
  selectedPaintFinish,
  selectedRimFinish,
  selectedWheelStyle,
  selectedSpoilerStyle,
  selectedLiveryPattern,
  selectedUnderglowColor,
  selectedWindowTint,
  selectedCaliperColor,
  selectedExhaustStyle,
  upgrades,
  driverLevel,
  onSelectCar,
  onSelectColor,
  onSelectPaintFinish,
  onSelectRim,
  onSelectWheelStyle,
  onSelectSpoiler,
  onSelectLivery,
  onSelectUnderglow,
  onSelectWindowTint,
  onSelectCaliperColor,
  onSelectExhaustStyle,
  onSetCameraPreset,
  onBuyUpgrade,
  onCloseGarage,
  onStartRace,
}: GarageViewProps) {
  const [tab, setTab] = useState<'visual' | 'tuning'>('visual');
  const [categoryFilter, setCategoryFilter] = useState<CarCategory | 'all'>('all');
  const [compareCarId, setCompareCarId] = useState<CarId | null>(null);
  const [activeCamPreset, setActiveCamPreset] = useState<GarageCameraPreset>('hero');

  const filteredCars = useMemo(
    () =>
      categoryFilter === 'all'
        ? CAR_CATALOG
        : CAR_CATALOG.filter((c) => c.category === categoryFilter),
    [categoryFilter],
  );

  const eff = computeEffectiveCarStats(activeSpec, upgrades);
  const effSpeed = Math.min(100, activeSpec.speedStat + eff.speedBonusBar);
  const effAccel = Math.min(100, activeSpec.accelStat + eff.accelBonusBar);
  const effHandle = Math.min(100, activeSpec.handlingStat + eff.handlingBonusBar);
  const effNitro = Math.min(100, activeSpec.nitroStat + eff.nitroBonusBar);

  const compareSpec = compareCarId ? CAR_CATALOG.find((c) => c.id === compareCarId) ?? null : null;

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-4 sm:p-6">
      {/* Top Row: Spec Card + Camera Presets */}
      <div className="flex items-start justify-between gap-4">
        <div className="glass-panel animate-glass-in pointer-events-auto w-full max-w-xs rounded-2xl p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-semibold tracking-[0.14em] text-amber-300/90 uppercase">
              {activeSpec.classLabel} · {activeSpec.drivetrain} · {activeSpec.massKg} kg
            </span>
            <span className="font-display flex items-center gap-1 text-xs font-bold text-cyan-300">
              <InfinityIcon className="h-3.5 w-3.5" />
              CR
            </span>
          </div>
          <h2 className="font-display mt-1 text-2xl leading-none font-bold text-white sm:text-[26px]">
            {activeSpec.name}
          </h2>
          <p className="mt-1 text-xs text-slate-300/85">{activeSpec.tagline}</p>

          <div className="mt-3 flex flex-col gap-2">
            <StatBar label="Speed" value={activeSpec.speedStat} bonus={eff.speedBonusBar} color="#f59e0b" />
            <StatBar label="Accel" value={activeSpec.accelStat} bonus={eff.accelBonusBar} color="#fb923c" />
            <StatBar label="Handle" value={activeSpec.handlingStat} bonus={eff.handlingBonusBar} color="#34d399" />
            <StatBar label="Nitro" value={activeSpec.nitroStat} bonus={eff.nitroBonusBar} color="#38bdf8" />
          </div>

          <div className="mt-3 border-t border-white/10 pt-2.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="garage-compare-select"
                className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase"
              >
                Compare
              </label>
              <select
                id="garage-compare-select"
                value={compareCarId ?? ''}
                onChange={(e) => setCompareCarId((e.target.value || null) as CarId | null)}
                className="rounded-lg border border-white/15 bg-slate-900/90 px-2 py-1 text-[11px] font-medium text-slate-100 outline-none focus:border-amber-400/60"
              >
                <option value="">None</option>
                {CAR_CATALOG.filter((c) => c.id !== selectedCarId).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            {compareSpec && (
              <div className="mt-2 grid grid-cols-4 gap-1 text-center text-[10px] font-semibold">
                {[
                  ['SPD', effSpeed - compareSpec.speedStat],
                  ['ACC', effAccel - compareSpec.accelStat],
                  ['HND', effHandle - compareSpec.handlingStat],
                  ['N2O', effNitro - compareSpec.nitroStat],
                ].map(([lbl, diff]) => (
                  <div key={lbl as string} className="rounded-md bg-white/5 py-1">
                    <div className="text-[9px] text-slate-400">{lbl}</div>
                    <div className={(diff as number) >= 0 ? 'font-display text-emerald-300' : 'font-display text-rose-300'}>
                      {(diff as number) >= 0 ? `+${diff}` : diff}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="pointer-events-auto hidden flex-col items-end gap-2 sm:flex">
          <div className="text-right">
            <div className="hud-shadow text-[11px] font-medium tracking-wider text-slate-300/90">
              Drag to orbit · Scroll to zoom · Level {driverLevel}
            </div>
            <div className="font-display hud-shadow mt-0.5 text-lg font-bold text-white">
              {activeMap.name}
            </div>
          </div>
          <div className="glass-panel flex items-center gap-1 rounded-xl p-1">
            {CAMERA_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                data-testid={`garage-cam-${p.id}`}
                onClick={(e) => {
                  setActiveCamPreset(p.id);
                  onSetCameraPreset(p.id, e);
                }}
                className={`cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-all ${
                  activeCamPreset === p.id
                    ? 'bg-amber-500/90 text-slate-950'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Bottom Showroom Deck */}
      <div className="glass-panel pointer-events-auto mx-auto w-full max-w-[1280px] rounded-2xl p-3.5 sm:p-4">
        {/* Category Filters + Mode Switch */}
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="glass-scroll flex items-center gap-1 overflow-x-auto pb-0.5">
            {CAR_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategoryFilter(cat.id)}
                className={`shrink-0 cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-all ${
                  categoryFilter === cat.id
                    ? 'bg-white/16 text-white'
                    : 'text-slate-400 hover:bg-white/8 hover:text-slate-200'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              data-testid="garage-tab-visual"
              onClick={() => setTab('visual')}
              className={`flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                tab === 'visual' ? 'glass-card-active text-white' : 'glass-card text-slate-300'
              }`}
            >
              <Paintbrush className="h-3.5 w-3.5 text-amber-300" />
              Visuals
            </button>
            <button
              type="button"
              data-testid="garage-tab-tuning"
              onClick={() => setTab('tuning')}
              className={`flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                tab === 'tuning'
                  ? 'border border-cyan-300/60 bg-cyan-400/18 text-cyan-100'
                  : 'glass-card text-slate-300'
              }`}
            >
              <Zap className="h-3.5 w-3.5 text-cyan-300" />
              Tuning (Free)
            </button>
          </div>
        </div>

        {/* Scrollable 25-Car Strip */}
        <div className="glass-scroll mb-3 flex gap-1.5 overflow-x-auto border-b border-white/10 pb-2.5">
          {filteredCars.map((car) => {
            const active = car.id === selectedCarId;
            return (
              <button
                key={car.id}
                type="button"
                data-testid={`car-btn-${car.id}`}
                onClick={(e) => onSelectCar(car.id, e)}
                className={`min-w-[132px] shrink-0 cursor-pointer rounded-xl px-2.5 py-2 text-left transition-all ${
                  active ? 'glass-card-active' : 'glass-card'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="truncate text-[9px] font-semibold tracking-wider text-amber-300/85 uppercase">
                    {car.classLabel}
                  </span>
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full border border-white/40"
                    style={{ backgroundColor: `#${car.defaultColor.toString(16).padStart(6, '0')}` }}
                  />
                </div>
                <div className="mt-0.5 truncate text-xs font-bold text-white">{car.name}</div>
              </button>
            );
          })}
        </div>

        {/* Active Tab Controls + Back/Race */}
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-12 lg:items-center">
          {tab === 'visual' ? (
            <div className="grid grid-cols-1 gap-x-3 gap-y-1.5 sm:grid-cols-2 lg:col-span-9 lg:grid-cols-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="w-12 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">Paint</span>
                {PAINT_SWATCHES.map((sw) => {
                  const isActive = sw.color === selectedColor;
                  return (
                    <button
                      key={sw.hex}
                      type="button"
                      data-testid={`paint-btn-${sw.hex.slice(1)}`}
                      aria-label={`Paint ${sw.name}`}
                      onClick={(e) => onSelectColor(sw.color, e)}
                      className={`h-5 w-5 cursor-pointer rounded-full border-2 transition-transform hover:scale-110 ${
                        isActive ? 'scale-110 border-white ring-2 ring-amber-400/50' : 'border-white/25'
                      }`}
                      style={{ backgroundColor: sw.hex }}
                    />
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="w-14 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">Finish</span>
                {PAINT_FINISHES.map((pf) => (
                  <button
                    key={pf.id}
                    type="button"
                    data-testid={`finish-btn-${pf.id}`}
                    onClick={(e) => onSelectPaintFinish(pf.id, e)}
                    className={`cursor-pointer rounded-lg px-2 py-0.5 text-[11px] font-semibold ${
                      selectedPaintFinish === pf.id ? 'glass-card-active text-white' : 'glass-card text-slate-300'
                    }`}
                  >
                    {pf.name}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="w-14 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">Rims</span>
                {RIM_FINISHES.map((rm) => {
                  const isActive = rm.id === selectedRimFinish;
                  return (
                    <button
                      key={rm.id}
                      type="button"
                      data-testid={`rim-btn-${rm.id}`}
                      aria-label={`Rim finish ${rm.name}`}
                      onClick={(e) => onSelectRim(rm.id, e)}
                      className={`flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-0.5 text-[11px] font-semibold ${
                        isActive ? 'glass-card-active text-white' : 'glass-card text-slate-300'
                      }`}
                    >
                      <span
                        className="h-2.5 w-2.5 rounded-full border border-white/40"
                        style={{ backgroundColor: rm.hex }}
                      />
                      {rm.name.split(' ')[1]}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-1">
                <span className="w-14 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">Wheels</span>
                {WHEEL_STYLES.map((ws) => (
                  <button
                    key={ws.id}
                    type="button"
                    data-testid={`wheel-btn-${ws.id}`}
                    onClick={(e) => onSelectWheelStyle(ws.id, e)}
                    className={`cursor-pointer rounded-lg px-2 py-0.5 text-[11px] font-semibold ${
                      selectedWheelStyle === ws.id ? 'glass-card-active text-white' : 'glass-card text-slate-300'
                    }`}
                  >
                    {ws.name}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="w-14 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">Aero</span>
                {SPOILER_STYLES.map((sp) => (
                  <button
                    key={sp.id}
                    type="button"
                    data-testid={`spoiler-btn-${sp.id}`}
                    onClick={(e) => onSelectSpoiler(sp.id, e)}
                    className={`cursor-pointer rounded-lg px-2 py-0.5 text-[11px] font-semibold ${
                      selectedSpoilerStyle === sp.id ? 'glass-card-active text-white' : 'glass-card text-slate-300'
                    }`}
                  >
                    {sp.name}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="w-14 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">Exhaust</span>
                {EXHAUST_STYLES.map((ex) => (
                  <button
                    key={ex.id}
                    type="button"
                    data-testid={`exhaust-btn-${ex.id}`}
                    onClick={(e) => onSelectExhaustStyle(ex.id, e)}
                    className={`cursor-pointer rounded-lg px-2 py-0.5 text-[11px] font-semibold ${
                      selectedExhaustStyle === ex.id ? 'glass-card-active text-white' : 'glass-card text-slate-300'
                    }`}
                  >
                    {ex.name}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="w-14 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">Livery</span>
                {LIVERY_PATTERNS.map((lv) => (
                  <button
                    key={lv.id}
                    type="button"
                    data-testid={`livery-btn-${lv.id}`}
                    onClick={(e) => onSelectLivery(lv.id, e)}
                    className={`cursor-pointer rounded-lg px-2 py-0.5 text-[11px] font-semibold ${
                      selectedLiveryPattern === lv.id ? 'glass-card-active text-white' : 'glass-card text-slate-300'
                    }`}
                  >
                    {lv.name}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="w-14 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">Tint</span>
                {WINDOW_TINTS.map((wt) => (
                  <button
                    key={wt.id}
                    type="button"
                    data-testid={`tint-btn-${wt.id}`}
                    onClick={(e) => onSelectWindowTint(wt.id, e)}
                    className={`cursor-pointer rounded-lg px-2 py-0.5 text-[11px] font-semibold ${
                      selectedWindowTint === wt.id ? 'glass-card-active text-white' : 'glass-card text-slate-300'
                    }`}
                  >
                    {wt.name}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="w-14 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">Calipers</span>
                {CALIPER_COLORS.map((cc) => {
                  const isActive = cc.color === selectedCaliperColor;
                  return (
                    <button
                      key={cc.hex}
                      type="button"
                      data-testid={`caliper-btn-${cc.hex.slice(1)}`}
                      aria-label={`Caliper ${cc.name}`}
                      onClick={(e) => onSelectCaliperColor(cc.color, e)}
                      className={`h-5 w-5 cursor-pointer rounded-full border-2 transition-transform hover:scale-110 ${
                        isActive ? 'scale-110 border-white ring-2 ring-amber-400/50' : 'border-white/25'
                      }`}
                      style={{ backgroundColor: cc.hex }}
                    />
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="w-14 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">Glow</span>
                {UNDERGLOW_OPTIONS.map((ug) => {
                  const isActive = ug.color === selectedUnderglowColor;
                  return (
                    <button
                      key={ug.name}
                      type="button"
                      onClick={(e) => onSelectUnderglow(ug.color, e)}
                      className={`flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-0.5 text-[11px] font-semibold ${
                        isActive
                          ? 'border border-cyan-300/60 bg-cyan-400/20 text-cyan-100'
                          : 'glass-card text-slate-300'
                      }`}
                    >
                      <span
                        className="h-2.5 w-2.5 rounded-full border border-white/40"
                        style={{ backgroundColor: ug.hex }}
                      />
                      {ug.name}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:col-span-9 lg:grid-cols-5">
              {UPGRADE_DEFS.map((def) => {
                const lv = upgrades[def.key] ?? 0;
                const maxed = lv >= 3;
                return (
                  <div key={def.key} className="glass-card flex flex-col justify-between rounded-xl p-2.5">
                    <div>
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-bold text-white">{def.label}</span>
                        <span className="font-display text-[10px] font-semibold text-cyan-300">
                          {lv}/3
                        </span>
                      </div>
                      <div className="mt-0.5 text-[10px] text-slate-400">{def.shortDesc}</div>
                      <div className="mt-2 flex gap-1">
                        {[1, 2, 3].map((pip) => (
                          <span
                            key={pip}
                            className={`h-1.5 flex-1 rounded-full ${
                              lv >= pip ? 'bg-cyan-400' : 'bg-white/12'
                            }`}
                          />
                        ))}
                      </div>
                    </div>
                    <button
                      type="button"
                      data-testid={`garage-upgrade-${def.key}`}
                      disabled={maxed}
                      onClick={(e) => onBuyUpgrade(def.key, e)}
                      className={`mt-2.5 w-full rounded-lg px-2 py-1.5 text-[10px] font-bold tracking-wide uppercase transition-all ${
                        maxed
                          ? 'border border-emerald-400/35 bg-emerald-500/15 text-emerald-200'
                          : 'glass-btn-cyan cursor-pointer'
                      }`}
                    >
                      {maxed ? 'Stage 3 Max' : `Install Stage ${lv + 1}`}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          <div className="flex items-center gap-2 lg:col-span-3">
            <button
              type="button"
              data-testid="garage-back-btn"
              onClick={onCloseGarage}
              className="glass-btn flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-3 py-3 text-sm font-semibold"
            >
              <ArrowLeft className="h-4 w-4" />
              Back
            </button>
            <button
              type="button"
              data-testid="garage-race-btn"
              data-start="true"
              onClick={onStartRace}
              className="glass-btn-primary font-display flex flex-[1.5] cursor-pointer items-center justify-center gap-1 rounded-xl px-4 py-3 text-sm font-extrabold tracking-wider uppercase"
            >
              Race Car
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
