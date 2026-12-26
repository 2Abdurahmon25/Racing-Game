import React, { useState } from 'react';
import {
  CAR_CATALOG,
  CarId,
  CarSpec,
  computeEffectiveCarStats,
  LIVERY_PATTERNS,
  PAINT_SWATCHES,
  RIM_FINISHES,
  RimFinishId,
  SPOILER_STYLES,
  UNDERGLOW_OPTIONS,
  UPGRADE_DEFS,
} from '../game/cars';
import { MapConfig } from '../game/maps';
import {
  CarUpgrades,
  GarageCameraPreset,
  LiveryPattern,
  SpoilerStyle,
  UpgradeKey,
} from '../game/types';
import { StatBar } from './StatBar';

interface GarageViewProps {
  activeSpec: CarSpec;
  activeMap: MapConfig;
  selectedCarId: CarId;
  selectedColor: number;
  selectedRimFinish: RimFinishId;
  selectedSpoilerStyle: SpoilerStyle;
  selectedLiveryPattern: LiveryPattern;
  selectedUnderglowColor: number | null;
  upgrades: CarUpgrades;
  unlockedCars: CarId[];
  credits: number;
  driverLevel: number;
  onSelectCar: (carId: CarId, e: React.MouseEvent<HTMLButtonElement>) => void;
  onSelectColor: (color: number, e: React.MouseEvent<HTMLButtonElement>) => void;
  onSelectRim: (rimId: RimFinishId, e: React.MouseEvent<HTMLButtonElement>) => void;
  onSelectSpoiler: (style: SpoilerStyle, e: React.MouseEvent<HTMLButtonElement>) => void;
  onSelectLivery: (pattern: LiveryPattern, e: React.MouseEvent<HTMLButtonElement>) => void;
  onSelectUnderglow: (color: number | null, e: React.MouseEvent<HTMLButtonElement>) => void;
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
  { id: 'top', label: 'Top' },
];

export function GarageView({
  activeSpec,
  activeMap,
  selectedCarId,
  selectedColor,
  selectedRimFinish,
  selectedSpoilerStyle,
  selectedLiveryPattern,
  selectedUnderglowColor,
  upgrades,
  unlockedCars,
  credits,
  driverLevel,
  onSelectCar,
  onSelectColor,
  onSelectRim,
  onSelectSpoiler,
  onSelectLivery,
  onSelectUnderglow,
  onSetCameraPreset,
  onUnlockCar,
  onBuyUpgrade,
  onCloseGarage,
  onStartRace,
}: GarageViewProps) {
  const [tab, setTab] = useState<'visual' | 'tuning'>('visual');
  const [compareCarId, setCompareCarId] = useState<CarId | null>(null);
  const [activeCamPreset, setActiveCamPreset] = useState<GarageCameraPreset>('hero');

  const isUnlocked = unlockedCars.includes(selectedCarId);
  const eff = computeEffectiveCarStats(activeSpec, upgrades);
  const effSpeed = Math.min(100, activeSpec.speedStat + eff.speedBonusBar);
  const effAccel = Math.min(100, activeSpec.accelStat + eff.accelBonusBar);
  const effHandle = Math.min(100, activeSpec.handlingStat + eff.handlingBonusBar);
  const effNitro = Math.min(100, activeSpec.nitroStat + eff.nitroBonusBar);

  const compareSpec = compareCarId ? CAR_CATALOG.find((c) => c.id === compareCarId) ?? null : null;
  const canAffordUnlock = credits >= activeSpec.unlockCost && driverLevel >= activeSpec.unlockLevel;

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-4 sm:p-6">
      <div className="flex items-start justify-between gap-4">
        <div className="forza-panel pointer-events-auto w-full max-w-xs rounded-2xl p-3.5 sm:p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold tracking-[0.18em] text-amber-300 uppercase">
              {activeSpec.classLabel} · {activeSpec.drivetrain} · {activeSpec.massKg} KG
            </span>
            <span className="text-[11px] font-extrabold text-cyan-300">
              {credits.toLocaleString()} CR
            </span>
          </div>
          <h2 className="font-hud mt-0.5 text-3xl leading-none font-extrabold tracking-wide text-[#d8dde8] italic">
            {activeSpec.name}
          </h2>
          <p className="mt-1 text-xs font-medium text-slate-300">{activeSpec.tagline}</p>

          <div className="mt-3 flex flex-col gap-1.5">
            <StatBar label="SPEED" value={effSpeed} color="#ff6414" />
            <StatBar label="ACCEL" value={effAccel} color="#ffd60a" />
            <StatBar label="HANDLE" value={effHandle} color="#00e5c3" />
            <StatBar label="NITRO" value={effNitro} color="#3ef8ff" />
          </div>

          <div className="mt-2.5 border-t border-white/10 pt-2">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="garage-compare-select" className="text-[10px] font-bold tracking-wider text-slate-300 uppercase">
                Compare
              </label>
              <select
                id="garage-compare-select"
                value={compareCarId ?? ''}
                onChange={(e) => setCompareCarId((e.target.value || null) as CarId | null)}
                className="rounded border border-white/15 bg-[#121722] px-2 py-0.5 text-[11px] font-bold text-[#d8dde8]"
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
              <div className="mt-1.5 grid grid-cols-4 gap-1 text-center text-[10px] font-bold">
                <div className="rounded bg-white/5 py-0.5">
                  <span className="text-slate-400">SPD </span>
                  <span className={effSpeed >= compareSpec.speedStat ? 'text-emerald-300' : 'text-rose-300'}>
                    {effSpeed - compareSpec.speedStat >= 0 ? `+${effSpeed - compareSpec.speedStat}` : effSpeed - compareSpec.speedStat}
                  </span>
                </div>
                <div className="rounded bg-white/5 py-0.5">
                  <span className="text-slate-400">ACC </span>
                  <span className={effAccel >= compareSpec.accelStat ? 'text-emerald-300' : 'text-rose-300'}>
                    {effAccel - compareSpec.accelStat >= 0 ? `+${effAccel - compareSpec.accelStat}` : effAccel - compareSpec.accelStat}
                  </span>
                </div>
                <div className="rounded bg-white/5 py-0.5">
                  <span className="text-slate-400">HND </span>
                  <span className={effHandle >= compareSpec.handlingStat ? 'text-emerald-300' : 'text-rose-300'}>
                    {effHandle - compareSpec.handlingStat >= 0 ? `+${effHandle - compareSpec.handlingStat}` : effHandle - compareSpec.handlingStat}
                  </span>
                </div>
                <div className="rounded bg-white/5 py-0.5">
                  <span className="text-slate-400">N2O </span>
                  <span className={effNitro >= compareSpec.nitroStat ? 'text-emerald-300' : 'text-rose-300'}>
                    {effNitro - compareSpec.nitroStat >= 0 ? `+${effNitro - compareSpec.nitroStat}` : effNitro - compareSpec.nitroStat}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="pointer-events-auto hidden flex-col items-end gap-2 sm:flex">
          <div className="text-right">
            <div className="hud-shadow text-xs font-bold tracking-[0.18em] text-amber-300/90 uppercase">
              Drag To Orbit 360° · Scroll Zoom · LVL {driverLevel}
            </div>
            <div className="font-hud hud-shadow mt-0.5 text-xl font-extrabold text-[#d8dde8] italic">
              CIRCUIT: {activeMap.name}
            </div>
          </div>
          <div className="forza-panel flex items-center gap-1 rounded-xl p-1">
            {CAMERA_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                data-testid={`garage-cam-${p.id}`}
                onClick={(e) => {
                  setActiveCamPreset(p.id);
                  onSetCameraPreset(p.id, e);
                }}
                className={`forza-btn cursor-pointer rounded-lg px-2.5 py-1 text-[10px] font-bold uppercase ${
                  activeCamPreset === p.id
                    ? 'bg-[#ff6414] text-[#ece8e1]'
                    : 'text-slate-300 hover:bg-white/10'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="forza-panel pointer-events-auto mx-auto w-full max-w-[1260px] rounded-2xl p-3 sm:p-4">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2">
          <div className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto pb-1">
            {CAR_CATALOG.map((car) => {
              const active = car.id === selectedCarId;
              const owned = unlockedCars.includes(car.id);
              return (
                <button
                  key={car.id}
                  type="button"
                  data-testid={`car-btn-${car.id}`}
                  onClick={(e) => onSelectCar(car.id, e)}
                  className={`forza-btn min-w-[116px] shrink-0 cursor-pointer rounded-xl border px-2 py-1.5 text-left lg:min-w-0 lg:flex-1 ${
                    active
                      ? 'border-[#ff6414] bg-[#ff6414]/20'
                      : 'border-white/10 bg-white/5 hover:border-white/30'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate text-[9px] font-bold tracking-wider text-amber-300/90">
                      {owned ? car.classLabel : `LVL ${car.unlockLevel} · ${car.unlockCost.toLocaleString()} CR`}
                    </span>
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full border border-[#d8dde8]/55"
                      style={{ backgroundColor: `#${car.defaultColor.toString(16).padStart(6, '0')}` }}
                    />
                  </div>
                  <div className="font-hud mt-0.5 truncate text-xs leading-tight font-extrabold text-[#d8dde8] italic xl:text-sm">
                    {car.name}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              data-testid="garage-tab-visual"
              onClick={() => setTab('visual')}
              className={`forza-btn cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-extrabold uppercase ${
                tab === 'visual'
                  ? 'border-[#ff6414] bg-[#ff6414]/25 text-[#ece8e1]'
                  : 'border-white/15 bg-white/5 text-slate-300 hover:border-white/35'
              }`}
            >
              Paint & Aero
            </button>
            <button
              type="button"
              data-testid="garage-tab-tuning"
              onClick={() => setTab('tuning')}
              className={`forza-btn cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-extrabold uppercase ${
                tab === 'tuning'
                  ? 'border-cyan-400 bg-cyan-400/20 text-cyan-100'
                  : 'border-white/15 bg-white/5 text-slate-300 hover:border-white/35'
              }`}
            >
              Performance Tuning
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 lg:grid-cols-12 lg:items-center">
          {tab === 'visual' ? (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:col-span-9">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="w-14 text-[10px] font-bold tracking-wider text-slate-300 uppercase">PAINT</span>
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
                        isActive ? 'scale-110 border-[#d8dde8]' : 'border-white/25'
                      }`}
                      style={{ backgroundColor: sw.hex }}
                    />
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="w-14 text-[10px] font-bold tracking-wider text-slate-300 uppercase">RIMS</span>
                {RIM_FINISHES.map((rm) => {
                  const isActive = rm.id === selectedRimFinish;
                  return (
                    <button
                      key={rm.id}
                      type="button"
                      data-testid={`rim-btn-${rm.id}`}
                      aria-label={`Rim finish ${rm.name}`}
                      onClick={(e) => onSelectRim(rm.id, e)}
                      className={`forza-btn flex cursor-pointer items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-bold ${
                        isActive
                          ? 'border-[#ff6414] bg-[#ff6414]/20 text-[#d8dde8]'
                          : 'border-white/15 bg-white/5 text-slate-300 hover:border-white/35'
                      }`}
                    >
                      <span
                        className="h-2.5 w-2.5 rounded-full border border-[#d8dde8]/45"
                        style={{ backgroundColor: rm.hex }}
                      />
                      {rm.name.split(' ')[1]}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="w-14 text-[10px] font-bold tracking-wider text-slate-300 uppercase">SPOILER</span>
                {SPOILER_STYLES.map((sp) => (
                  <button
                    key={sp.id}
                    type="button"
                    data-testid={`spoiler-btn-${sp.id}`}
                    onClick={(e) => onSelectSpoiler(sp.id, e)}
                    className={`forza-btn cursor-pointer rounded-lg border px-2 py-1 text-[11px] font-bold ${
                      selectedSpoilerStyle === sp.id
                        ? 'border-[#ff6414] bg-[#ff6414]/20 text-[#d8dde8]'
                        : 'border-white/15 bg-white/5 text-slate-300 hover:border-white/35'
                    }`}
                  >
                    {sp.name}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="w-14 text-[10px] font-bold tracking-wider text-slate-300 uppercase">LIVERY</span>
                {LIVERY_PATTERNS.map((lv) => (
                  <button
                    key={lv.id}
                    type="button"
                    data-testid={`livery-btn-${lv.id}`}
                    onClick={(e) => onSelectLivery(lv.id, e)}
                    className={`forza-btn cursor-pointer rounded-lg border px-2 py-1 text-[11px] font-bold ${
                      selectedLiveryPattern === lv.id
                        ? 'border-[#ff6414] bg-[#ff6414]/20 text-[#d8dde8]'
                        : 'border-white/15 bg-white/5 text-slate-300 hover:border-white/35'
                    }`}
                  >
                    {lv.name}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 sm:col-span-2">
                <span className="w-14 text-[10px] font-bold tracking-wider text-slate-300 uppercase">GLOW</span>
                {UNDERGLOW_OPTIONS.map((ug) => {
                  const isActive = ug.color === selectedUnderglowColor;
                  return (
                    <button
                      key={ug.name}
                      type="button"
                      onClick={(e) => onSelectUnderglow(ug.color, e)}
                      className={`forza-btn flex cursor-pointer items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-bold ${
                        isActive
                          ? 'border-cyan-300 bg-cyan-400/20 text-cyan-100'
                          : 'border-white/15 bg-white/5 text-slate-300 hover:border-white/35'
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
                const nextCost = maxed ? 0 : def.costs[lv];
                const affordable = !maxed && isUnlocked && credits >= nextCost;
                return (
                  <div
                    key={def.key}
                    className="flex flex-col justify-between rounded-xl border border-white/12 bg-white/5 p-2.5"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-extrabold text-[#d8dde8]">{def.label}</span>
                        <span className="text-[10px] font-bold text-amber-300">LV {lv}/3</span>
                      </div>
                      <div className="mt-0.5 text-[10px] text-slate-300">{def.shortDesc}</div>
                      <div className="mt-1.5 flex gap-1">
                        {[1, 2, 3].map((pip) => (
                          <span
                            key={pip}
                            className={`h-1.5 flex-1 rounded-xs ${
                              lv >= pip ? 'bg-cyan-400' : 'bg-white/15'
                            }`}
                          />
                        ))}
                      </div>
                    </div>
                    <button
                      type="button"
                      data-testid={`garage-upgrade-${def.key}`}
                      disabled={!affordable}
                      onClick={(e) => onBuyUpgrade(def.key, e)}
                      className={`forza-btn mt-2 w-full rounded-lg border px-2 py-1 text-[10px] font-extrabold uppercase ${
                        maxed
                          ? 'border-emerald-400/40 bg-emerald-400/15 text-emerald-200'
                          : affordable
                          ? 'cursor-pointer border-cyan-400/60 bg-cyan-400/20 text-cyan-100 hover:bg-cyan-400/30'
                          : 'cursor-not-allowed border-white/10 bg-white/5 text-slate-400'
                      }`}
                    >
                      {maxed
                        ? 'STAGE 3 MAX'
                        : !isUnlocked
                        ? 'UNLOCK CAR FIRST'
                        : `UPGRADE · ${nextCost} CR`}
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
              className="forza-btn flex-1 cursor-pointer rounded-xl border border-white/20 bg-white/10 px-3 py-3 font-hud text-lg font-bold tracking-wider text-[#d8dde8] italic hover:bg-white/20"
            >
              BACK
            </button>
            {isUnlocked ? (
              <button
                type="button"
                data-testid="garage-race-btn"
                data-start="true"
                onClick={onStartRace}
                className="forza-btn flex-[1.5] cursor-pointer rounded-xl bg-[#ff6414] px-4 py-3 font-hud text-xl font-extrabold tracking-wider text-[#ece8e1] italic hover:bg-[#ff7a33]"
              >
                RACE CAR
              </button>
            ) : (
              <button
                type="button"
                data-testid="garage-unlock-btn"
                disabled={!canAffordUnlock}
                onClick={(e) => onUnlockCar(selectedCarId, e)}
                className={`forza-btn flex-[1.5] rounded-xl px-4 py-3 font-hud text-lg font-extrabold tracking-wider italic ${
                  canAffordUnlock
                    ? 'cursor-pointer bg-amber-500 text-slate-950 hover:bg-amber-400'
                    : 'cursor-not-allowed border border-white/15 bg-white/10 text-slate-400'
                }`}
              >
                {driverLevel < activeSpec.unlockLevel
                  ? `REQ LVL ${activeSpec.unlockLevel}`
                  : `UNLOCK · ${activeSpec.unlockCost.toLocaleString()} CR`}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
