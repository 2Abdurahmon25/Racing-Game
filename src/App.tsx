/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import { CareerModal } from './components/CareerModal';
import { GarageView } from './components/GarageView';
import { MinimapHandle } from './components/MinimapCanvas';
import { PauseModal } from './components/PauseModal';
import { RaceHud } from './components/RaceHud';
import { ReplayPhotoControls } from './components/ReplayPhotoControls';
import { ResultsModal } from './components/ResultsModal';
import { SettingsModal } from './components/SettingsModal';
import { TitleScreen } from './components/TitleScreen';
import { CarId, getCarSpec, RimFinishId } from './game/cars';
import { DesertRaceEngine, FinishSummary, HudLiveSnapshot, MinimapTrackData } from './game/desertScene';
import { formatPrecisionTime, formatTime } from './game/formatters';
import { getMapConfig, MapId } from './game/maps';
import { getModeDefinition } from './game/modes/modeManager';
import {
  applyRaceResultToSave,
  purchaseCarUnlock,
  purchaseUpgrade,
  RacePayoutSummary,
} from './game/progression/career';
import { GamePhase } from './game/raceLogic';
import { loadCareerSave, resetCareerData, saveCareerData } from './game/storage/indexedDb';
import { loadLocalPreferences, saveLocalPreferences } from './game/storage/localSettings';
import { createDefaultSaveData, exportSaveJson, importSaveJson, SaveDataV2 } from './game/storage/saveSchema';
import {
  DifficultyLevel,
  GarageCameraPreset,
  LiveryPattern,
  LocalPreferences,
  RaceMode,
  SpoilerStyle,
  TimeOfDay,
  UpgradeKey,
  WeatherType,
} from './game/types';

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<DesertRaceEngine | null>(null);

  const posValRef = useRef<HTMLSpanElement | null>(null);
  const lapValRef = useRef<HTMLSpanElement | null>(null);
  const modePrimaryRef = useRef<HTMLSpanElement | null>(null);
  const modeSecondaryRef = useRef<HTMLSpanElement | null>(null);
  const mphValRef = useRef<HTMLSpanElement | null>(null);
  const unitLabelRef = useRef<HTMLSpanElement | null>(null);
  const gearValRef = useRef<HTMLSpanElement | null>(null);
  const needleRef = useRef<SVGGElement | null>(null);
  const tachArcRef = useRef<SVGPathElement | null>(null);
  const speedoClusterRef = useRef<HTMLDivElement | null>(null);
  const overdriveLabelRef = useRef<HTMLDivElement | null>(null);
  const boostFillRef = useRef<HTMLDivElement | null>(null);
  const progressFillRef = useRef<HTMLDivElement | null>(null);
  const waterBadgeRef = useRef<HTMLDivElement | null>(null);
  const driftBadgeRef = useRef<HTMLDivElement | null>(null);
  const driftDegRef = useRef<HTMLSpanElement | null>(null);
  const waterOverlayRef = useRef<HTMLDivElement | null>(null);
  const countdownOverlayRef = useRef<HTMLDivElement | null>(null);
  const countdownTextRef = useRef<HTMLSpanElement | null>(null);
  const shortcutBadgeRef = useRef<HTMLDivElement | null>(null);
  const replayScrubRef = useRef<HTMLInputElement | null>(null);
  const replayTimeLabelRef = useRef<HTMLSpanElement | null>(null);
  const minimapRef = useRef<MinimapHandle | null>(null);
  const perfTextRef = useRef<HTMLDivElement | null>(null);
  const shiftLedRefs = useRef<Array<HTMLSpanElement | null>>([]);

  const [prefs, setPrefs] = useState<LocalPreferences>(() => loadLocalPreferences());
  const [saveData, setSaveData] = useState<SaveDataV2>(() => createDefaultSaveData());
  const saveRef = useRef<SaveDataV2>(saveData);
  const prefsRef = useRef<LocalPreferences>(prefs);

  const [phase, setPhase] = useState<GamePhase>('title');
  const [showCareer, setShowCareer] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [trackMinimapData, setTrackMinimapData] = useState<MinimapTrackData | null>(null);
  const [muted, setMuted] = useState(prefs.audio.muted);
  const [selectedMapId, setSelectedMapId] = useState<MapId>('red-canyon');
  const [selectedMode, setSelectedMode] = useState<RaceMode>('quick-race');
  const [selectedLaps, setSelectedLaps] = useState<number>(1);
  const [selectedDifficulty, setSelectedDifficulty] = useState<DifficultyLevel>(prefs.difficulty);
  const [selectedTimeOfDay, setSelectedTimeOfDay] = useState<TimeOfDay>('auto');
  const [selectedWeather, setSelectedWeather] = useState<WeatherType>('auto');
  const [randomRoutes, setRandomRoutes] = useState<boolean>(true);
  const [routeVariantLabel, setRouteVariantLabel] = useState<string>('CLASSIC');
  const [selectedCarId, setSelectedCarId] = useState<CarId>('apex');
  const [selectedColor, setSelectedColor] = useState<number>(getCarSpec('apex').defaultColor);
  const [selectedRimFinish, setSelectedRimFinish] = useState<RimFinishId>('silver');
  const [selectedSpoilerStyle, setSelectedSpoilerStyle] = useState<SpoilerStyle>('gt');
  const [selectedLiveryPattern, setSelectedLiveryPattern] = useState<LiveryPattern>('clean');
  const [selectedUnderglowColor, setSelectedUnderglowColor] = useState<number | null>(null);
  const [finishSummary, setFinishSummary] = useState<FinishSummary | null>(null);
  const [lastRewards, setLastRewards] = useState<RacePayoutSummary | null>(null);

  const activeMapIdRef = useRef<MapId>(selectedMapId);
  const activeDiffRef = useRef<DifficultyLevel>(selectedDifficulty);

  useEffect(() => {
    saveRef.current = saveData;
  }, [saveData]);

  useEffect(() => {
    prefsRef.current = prefs;
    saveLocalPreferences(prefs);
    engineRef.current?.setAudioSettings(prefs.audio);
    engineRef.current?.setDrivingAssists(prefs.assists);
    engineRef.current?.setChaseCameraPreset(prefs.ui.cameraPreset);
    engineRef.current?.setLaunchOptions({ difficulty: prefs.difficulty });
    setSelectedDifficulty(prefs.difficulty);
    setMuted(prefs.audio.muted);
    if (unitLabelRef.current) {
      unitLabelRef.current.textContent = prefs.ui.unitSystem === 'kmh' ? 'KM/H' : 'MPH';
    }
  }, [prefs]);

  useEffect(() => {
    activeMapIdRef.current = selectedMapId;
    const rec = saveRef.current.trackRecords[selectedMapId];
    engineRef.current?.setPriorGhost(rec?.bestGhost ?? [], rec?.bestLapTime ?? null);
  }, [selectedMapId]);

  useEffect(() => {
    activeDiffRef.current = selectedDifficulty;
  }, [selectedDifficulty]);

  const activeSpec = getCarSpec(selectedCarId);
  const activeMap = getMapConfig(selectedMapId);

  useEffect(() => {
    let alive = true;
    void loadCareerSave().then(({ save }) => {
      if (!alive) return;
      saveRef.current = save;
      setSaveData(save);
      setSelectedMapId(save.selectedMapId);
      setSelectedCarId(save.selectedCarId);
      const carCfg = save.carConfigs[save.selectedCarId];
      if (carCfg) {
        setSelectedColor(carCfg.visual.paintColor);
        setSelectedRimFinish(carCfg.visual.rimFinish);
        setSelectedSpoilerStyle(carCfg.visual.spoilerStyle);
        setSelectedLiveryPattern(carCfg.visual.liveryPattern);
        setSelectedUnderglowColor(carCfg.visual.underglowColor);
        engineRef.current?.selectCar(save.selectedCarId, carCfg.visual.paintColor);
        engineRef.current?.setRimFinish(carCfg.visual.rimFinish);
        engineRef.current?.setSpoilerStyle(carCfg.visual.spoilerStyle);
        engineRef.current?.setLiveryPattern(carCfg.visual.liveryPattern);
        engineRef.current?.setUnderglowColor(carCfg.visual.underglowColor);
        engineRef.current?.setPlayerUpgrades(carCfg.upgrades);
      }
      engineRef.current?.setMap(save.selectedMapId);
      setTrackMinimapData(engineRef.current?.getTrackMinimapData() ?? null);
      const rec = save.trackRecords[save.selectedMapId];
      if (rec) {
        engineRef.current?.setPriorGhost(rec.bestGhost, rec.bestLapTime);
      }
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const autostart = new URLSearchParams(window.location.search).get('autostart') === '1';

    const engine = new DesertRaceEngine(
      container,
      {
        onPhaseChange: (nextPhase, summary) => {
          setPhase(nextPhase);
          if (summary) {
            setFinishSummary(summary);
            const { nextSave, rewards } = applyRaceResultToSave(saveRef.current, {
              mapId: activeMapIdRef.current,
              mode: summary.mode,
              difficulty: activeDiffRef.current,
              position: summary.position,
              totalRacers: summary.totalRacers,
              elapsed: summary.elapsed,
              bestLapTime: summary.bestLapTime,
              topSpeedMph: summary.topSpeedMph,
              driftScore: summary.driftScore,
              won: summary.won,
              failedReason: summary.failedReason,
              ghostFrames: summary.ghostFrames,
              distanceKm: summary.distanceKm,
              blockadesShattered: summary.blockadesShattered,
              rocksShattered: summary.rocksShattered,
              cleanRace: summary.cleanRace,
            });
            saveRef.current = nextSave;
            setSaveData(nextSave);
            setLastRewards(rewards);
            void saveCareerData(nextSave);
            const updatedRec = nextSave.trackRecords[activeMapIdRef.current];
            if (updatedRec) {
              engine.setPriorGhost(updatedRec.bestGhost, updatedRec.bestLapTime);
            }
          } else if (nextPhase === 'playing' || nextPhase === 'title' || nextPhase === 'garage') {
            setFinishSummary(null);
            setLastRewards(null);
          }
        },
        onHudTick: (snap: HudLiveSnapshot) => {
          const ms = snap.modeStatus;
          if (posValRef.current) {
            posValRef.current.textContent =
              ms.mode === 'time-trial'
                ? ms.bestLapTime !== null
                  ? formatPrecisionTime(ms.bestLapTime)
                  : '--:--.--'
                : ms.mode === 'drift-challenge'
                ? ms.driftScore.toLocaleString()
                : `${snap.position}/${snap.totalRacers}`;
          }
          if (lapValRef.current) {
            lapValRef.current.textContent =
              ms.mode === 'elimination'
                ? `LEFT ${ms.activeRacersCount}`
                : `LAP ${ms.lap}/${ms.totalLaps}`;
          }
          if (modePrimaryRef.current && modeSecondaryRef.current) {
            if (ms.mode === 'checkpoint-challenge') {
              modePrimaryRef.current.textContent = `GATE ${ms.checkpointIndex + 1}/${ms.checkpointsTotal} · ${ms.checkpointTimer.toFixed(1)}s`;
              modeSecondaryRef.current.textContent =
                ms.checkpointTimer < 6 ? 'LOW TIME!' : `RACE ${formatTime(snap.elapsed)}`;
            } else if (ms.mode === 'elimination') {
              modePrimaryRef.current.textContent = `KO IN ${Math.max(0, ms.eliminationTimer).toFixed(1)}s`;
              modeSecondaryRef.current.textContent = `${ms.activeRacersCount} DRIVERS ACTIVE`;
            } else if (ms.mode === 'drift-challenge') {
              modePrimaryRef.current.textContent =
                ms.activeDriftPoints > 0
                  ? `+${ms.activeDriftPoints} x${ms.driftMultiplier.toFixed(1)}`
                  : `TARGET ${ms.driftTarget.toLocaleString()}`;
              modeSecondaryRef.current.textContent = `TIME ${formatTime(snap.elapsed)}`;
            } else if (ms.mode === 'time-trial') {
              modePrimaryRef.current.textContent = `LAP ${formatPrecisionTime(ms.lapTime)}`;
              modeSecondaryRef.current.textContent = ms.bestLapTime !== null ? 'GHOST ACTIVE' : 'SET BENCHMARK LAP';
            } else {
              modePrimaryRef.current.textContent = formatTime(snap.elapsed);
              modeSecondaryRef.current.textContent = '';
            }
          }
          const displaySpeed =
            prefsRef.current.ui.unitSystem === 'kmh' ? Math.round(snap.mph * 1.60934) : snap.mph;
          if (mphValRef.current) mphValRef.current.textContent = String(displaySpeed);
          if (unitLabelRef.current) {
            unitLabelRef.current.textContent = prefsRef.current.ui.unitSystem === 'kmh' ? 'KM/H' : 'MPH';
          }
          if (gearValRef.current) gearValRef.current.textContent = String(snap.gear);

          const speedRatio = Math.min(1.06, snap.mph / 185);
          const reactiveMix = Math.max(speedRatio, snap.rpmNorm * 0.78);
          const jitterAmp = (snap.isBoosting ? 4.2 : 0.8) + snap.hitShake * 9.5 + (snap.rpmNorm > 0.92 ? 3.2 : 0);
          const jitter = (Math.random() - 0.5) * jitterAmp;
          const needleDeg = -128 + reactiveMix * 256 + jitter;

          if (needleRef.current) {
            needleRef.current.style.transform = `rotate(${needleDeg.toFixed(1)}deg)`;
          }
          if (tachArcRef.current) {
            const totalLen = 236;
            const fillRatio = Math.max(0, Math.min(1, snap.rpmNorm));
            tachArcRef.current.style.strokeDashoffset = String(totalLen * (1 - fillRatio));
            tachArcRef.current.style.stroke = snap.isBoosting
              ? '#3ef8ff'
              : snap.rpmNorm > 0.88
              ? '#ff2a1a'
              : '#ff7a18';
          }
          if (speedoClusterRef.current) {
            const sx = (Math.random() - 0.5) * (snap.hitShake * 6 + (snap.isBoosting ? 1.8 : 0));
            const sy = (Math.random() - 0.5) * (snap.hitShake * 6 + (snap.isBoosting ? 1.8 : 0));
            const sc = snap.isBoosting ? 1.035 : 1 + snap.rpmNorm * 0.015;
            speedoClusterRef.current.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) scale(${sc.toFixed(3)})`;
          }
          if (overdriveLabelRef.current) {
            overdriveLabelRef.current.style.opacity = snap.isBoosting ? '1' : '0';
          }
          for (let i = 0; i < 8; i++) {
            const led = shiftLedRefs.current[i];
            if (!led) continue;
            const lit = snap.rpmNorm >= 0.35 + i * 0.088 || snap.isBoosting;
            led.style.opacity = lit ? '1' : '0.2';
          }

          if (boostFillRef.current) {
            boostFillRef.current.style.transform = `scaleX(${Math.max(0, Math.min(1, snap.boostFuel / 100))})`;
            boostFillRef.current.style.backgroundColor = snap.isBoosting
              ? '#3ef8ff'
              : snap.boostLocked
                ? '#a83c2c'
                : '#ff6414';
          }
          if (progressFillRef.current) {
            progressFillRef.current.style.transform = `scaleX(${Math.max(0, Math.min(1, snap.progress))})`;
          }
          if (waterBadgeRef.current) {
            waterBadgeRef.current.style.opacity = snap.inWater ? '1' : '0';
            waterBadgeRef.current.style.visibility = snap.inWater ? 'visible' : 'hidden';
          }
          if (driftBadgeRef.current && driftDegRef.current) {
            const drifting = snap.driftDegrees >= 6 && !snap.inWater && snap.mph >= 22;
            driftBadgeRef.current.style.opacity = drifting ? '1' : '0';
            driftDegRef.current.textContent = `${snap.driftDegrees}°`;
          }
          if (waterOverlayRef.current) {
            waterOverlayRef.current.style.opacity = String(Math.max(0, Math.min(1, snap.waterSplashPulse)));
          }
          if (shortcutBadgeRef.current) {
            const sc = ms.shortcutActive;
            shortcutBadgeRef.current.style.opacity = sc ? '1' : '0';
            shortcutBadgeRef.current.style.visibility = sc ? 'visible' : 'hidden';
          }
          if (countdownOverlayRef.current && countdownTextRef.current) {
            if (snap.countdownRemaining > 0) {
              countdownOverlayRef.current.style.display = 'flex';
              countdownTextRef.current.textContent = String(Math.ceil(snap.countdownRemaining));
              countdownTextRef.current.style.color = '#ff6414';
            } else if (snap.goBannerActive) {
              countdownOverlayRef.current.style.display = 'flex';
              countdownTextRef.current.textContent = 'GO!';
              countdownTextRef.current.style.color = '#3ef8ff';
            } else {
              countdownOverlayRef.current.style.display = 'none';
            }
          }
          if (replayScrubRef.current && replayTimeLabelRef.current) {
            replayScrubRef.current.value = String(Math.round(snap.replayProgress * 1000));
            replayTimeLabelRef.current.textContent = `${snap.replayTime.toFixed(1)}s / ${snap.replayDuration.toFixed(1)}s`;
          }
          if (prefsRef.current.ui.showMinimap) {
            minimapRef.current?.drawRacers(snap.racerDots);
          }
          if (prefsRef.current.ui.showPerfOverlay && perfTextRef.current) {
            perfTextRef.current.textContent = `${Math.round(snap.perf.fps)} FPS · ${snap.perf.frameTimeMs.toFixed(1)} ms · ${snap.perf.drawCalls} calls`;
          }
        },
        onMuteChange: (nextMuted) => {
          setMuted(nextMuted);
          setPrefs((prev) => ({ ...prev, audio: { ...prev.audio, muted: nextMuted } }));
        },
        onRouteChange: (label) => {
          setRouteVariantLabel(label);
          if (engineRef.current) {
            setTrackMinimapData(engineRef.current.getTrackMinimapData());
          }
        },
      },
      autostart,
    );

    engine.setDrivingAssists(prefsRef.current.assists);
    engine.setLaunchOptions({ difficulty: prefsRef.current.difficulty });
    engine.setAudioSettings(prefsRef.current.audio);
    engine.setChaseCameraPreset(prefsRef.current.ui.cameraPreset);

    engineRef.current = engine;
    const initMinimap = engine.getTrackMinimapData();
    setTrackMinimapData(initMinimap);
    setRouteVariantLabel(initMinimap.routeVariantLabel ?? 'CLASSIC');

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const persistCarVisual = (
    carId: CarId,
    partial: Partial<{
      paintColor: number;
      rimFinish: RimFinishId;
      spoilerStyle: SpoilerStyle;
      liveryPattern: LiveryPattern;
      underglowColor: number | null;
    }>,
  ) => {
    const next = structuredClone(saveRef.current);
    if (next.unlockedCars.includes(carId)) {
      next.selectedCarId = carId;
    }
    Object.assign(next.carConfigs[carId].visual, partial);
    saveRef.current = next;
    setSaveData(next);
    void saveCareerData(next);
  };

  const handleSelectMap = (mapId: MapId, e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    setSelectedMapId(mapId);
    engineRef.current?.setMap(mapId);
    setTrackMinimapData(engineRef.current?.getTrackMinimapData() ?? null);
    const next = { ...saveRef.current, selectedMapId: mapId };
    saveRef.current = next;
    setSaveData(next);
    void saveCareerData(next);
  };

  const handleSelectMode = (mode: RaceMode, e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    const def = getModeDefinition(mode);
    const nextLaps = mode === 'quick-race' ? 1 : def.defaultLaps;
    setSelectedMode(mode);
    setSelectedLaps(nextLaps);
    engineRef.current?.setLaunchOptions({
      mode,
      laps: nextLaps,
      opponentCount: def.allowOpponents ? 5 : 0,
    });
  };

  const handleSelectLaps = (laps: number, e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    setSelectedLaps(laps);
    engineRef.current?.setLaunchOptions({ laps });
  };

  const handleSelectDifficulty = (diff: DifficultyLevel, e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    setSelectedDifficulty(diff);
    setPrefs((prev) => ({ ...prev, difficulty: diff }));
    engineRef.current?.setLaunchOptions({ difficulty: diff });
  };

  const handleSelectTimeOfDay = (tod: TimeOfDay, e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    setSelectedTimeOfDay(tod);
    engineRef.current?.setLaunchOptions({ timeOfDay: tod });
  };

  const handleSelectWeather = (weather: WeatherType, e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    setSelectedWeather(weather);
    engineRef.current?.setLaunchOptions({ weather });
  };

  const handleToggleRandomRoutes = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    setRandomRoutes((prev) => {
      const next = !prev;
      engineRef.current?.setLaunchOptions({ randomRoutes: next });
      if (!next) {
        const res = engineRef.current?.setRouteSeed(0);
        if (res) setRouteVariantLabel(res.label);
        setTrackMinimapData(engineRef.current?.getTrackMinimapData() ?? null);
      }
      return next;
    });
  };

  const handleRollRoute = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    const res = engineRef.current?.rollNewRoute();
    if (res) setRouteVariantLabel(res.label);
    setTrackMinimapData(engineRef.current?.getTrackMinimapData() ?? null);
  };

  const handleSelectCar = (carId: CarId, e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    const cfg = saveRef.current.carConfigs[carId];
    const spec = getCarSpec(carId);
    const paint = cfg?.visual.paintColor ?? spec.defaultColor;
    const rim = cfg?.visual.rimFinish ?? 'silver';
    const spoiler = cfg?.visual.spoilerStyle ?? 'gt';
    const livery = cfg?.visual.liveryPattern ?? 'clean';
    const glow = cfg?.visual.underglowColor ?? null;
    setSelectedCarId(carId);
    setSelectedColor(paint);
    setSelectedRimFinish(rim);
    setSelectedSpoilerStyle(spoiler);
    setSelectedLiveryPattern(livery);
    setSelectedUnderglowColor(glow);
    engineRef.current?.selectCar(carId, paint);
    engineRef.current?.setRimFinish(rim);
    engineRef.current?.setSpoilerStyle(spoiler);
    engineRef.current?.setLiveryPattern(livery);
    engineRef.current?.setUnderglowColor(glow);
    if (cfg) engineRef.current?.setPlayerUpgrades(cfg.upgrades);
    if (saveRef.current.unlockedCars.includes(carId)) {
      persistCarVisual(carId, { paintColor: paint, rimFinish: rim });
    }
  };

  const handleSelectColor = (color: number, e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    setSelectedColor(color);
    engineRef.current?.setPaintColor(color);
    persistCarVisual(selectedCarId, { paintColor: color });
  };

  const handleSelectRim = (rimId: RimFinishId, e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    setSelectedRimFinish(rimId);
    engineRef.current?.setRimFinish(rimId);
    persistCarVisual(selectedCarId, { rimFinish: rimId });
  };

  const handleSelectSpoiler = (style: SpoilerStyle, e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    setSelectedSpoilerStyle(style);
    engineRef.current?.setSpoilerStyle(style);
    persistCarVisual(selectedCarId, { spoilerStyle: style });
  };

  const handleSelectLivery = (pattern: LiveryPattern, e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    setSelectedLiveryPattern(pattern);
    engineRef.current?.setLiveryPattern(pattern);
    persistCarVisual(selectedCarId, { liveryPattern: pattern });
  };

  const handleSelectUnderglow = (color: number | null, e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    setSelectedUnderglowColor(color);
    engineRef.current?.setUnderglowColor(color);
    persistCarVisual(selectedCarId, { underglowColor: color });
  };

  const handleSetGarageCamera = (preset: GarageCameraPreset, e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    engineRef.current?.setGarageCameraPreset(preset);
  };

  const handleUnlockCar = (carId: CarId, e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    const res = purchaseCarUnlock(saveRef.current, carId);
    if (res.ok) {
      saveRef.current = res.nextSave;
      setSaveData(res.nextSave);
      void saveCareerData(res.nextSave);
    }
  };

  const handleBuyUpgrade = (key: UpgradeKey, e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    const res = purchaseUpgrade(saveRef.current, selectedCarId, key);
    if (res.ok) {
      saveRef.current = res.nextSave;
      setSaveData(res.nextSave);
      engineRef.current?.setPlayerUpgrades(res.nextSave.carConfigs[selectedCarId].upgrades);
      void saveCareerData(res.nextSave);
    }
  };

  const handleOpenGarage = (e?: React.MouseEvent<HTMLButtonElement>) => {
    e?.currentTarget.blur();
    setShowCareer(false);
    engineRef.current?.openGarage();
  };

  const handleCloseGarage = (e?: React.MouseEvent<HTMLButtonElement>) => {
    e?.currentTarget.blur();
    if (!saveRef.current.unlockedCars.includes(selectedCarId)) {
      const fallbackId = saveRef.current.selectedCarId;
      const fallbackCfg = saveRef.current.carConfigs[fallbackId];
      setSelectedCarId(fallbackId);
      setSelectedColor(fallbackCfg.visual.paintColor);
      setSelectedRimFinish(fallbackCfg.visual.rimFinish);
      setSelectedSpoilerStyle(fallbackCfg.visual.spoilerStyle);
      setSelectedLiveryPattern(fallbackCfg.visual.liveryPattern);
      setSelectedUnderglowColor(fallbackCfg.visual.underglowColor);
      engineRef.current?.selectCar(fallbackId, fallbackCfg.visual.paintColor);
      engineRef.current?.setRimFinish(fallbackCfg.visual.rimFinish);
      engineRef.current?.setSpoilerStyle(fallbackCfg.visual.spoilerStyle);
      engineRef.current?.setLiveryPattern(fallbackCfg.visual.liveryPattern);
      engineRef.current?.setUnderglowColor(fallbackCfg.visual.underglowColor);
      engineRef.current?.setPlayerUpgrades(fallbackCfg.upgrades);
    }
    engineRef.current?.closeGarage();
  };

  const handleStart = (e?: React.MouseEvent<HTMLButtonElement>) => {
    e?.currentTarget.blur();
    setShowCareer(false);
    engineRef.current?.startRace();
    // Re-focus the game surface: blurring the button can drop keyboard focus in
    // some browsers, which would leave the car unable to move.
    engineRef.current?.focusGame();
  };

  const handleRestart = (e?: React.MouseEvent<HTMLButtonElement>) => {
    e?.currentTarget.blur();
    engineRef.current?.restartRace();
    engineRef.current?.focusGame();
  };

  const handlePause = (e?: React.MouseEvent<HTMLButtonElement>) => {
    e?.currentTarget.blur();
    engineRef.current?.togglePause();
  };

  const handleMute = (e?: React.MouseEvent<HTMLButtonElement>) => {
    e?.currentTarget.blur();
    engineRef.current?.toggleMute();
  };

  const handleStartReplay = (e?: React.MouseEvent<HTMLButtonElement>) => {
    e?.currentTarget.blur();
    engineRef.current?.startReplay();
  };

  const handleEnterPhoto = (e?: React.MouseEvent<HTMLButtonElement>) => {
    e?.currentTarget.blur();
    engineRef.current?.enterPhotoMode();
  };

  const handleCapturePhoto = () => {
    const dataUrl = engineRef.current?.capturePhotoScreenshot();
    if (!dataUrl) return;
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `salmon-drift-${selectedMapId}-${Date.now()}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const applyLoadedSaveToState = (nextSave: SaveDataV2) => {
    saveRef.current = nextSave;
    setSaveData(nextSave);
    setSelectedMapId(nextSave.selectedMapId);
    setSelectedCarId(nextSave.selectedCarId);
    const carCfg = nextSave.carConfigs[nextSave.selectedCarId];
    if (carCfg) {
      setSelectedColor(carCfg.visual.paintColor);
      setSelectedRimFinish(carCfg.visual.rimFinish);
      setSelectedSpoilerStyle(carCfg.visual.spoilerStyle);
      setSelectedLiveryPattern(carCfg.visual.liveryPattern);
      setSelectedUnderglowColor(carCfg.visual.underglowColor);
      engineRef.current?.selectCar(nextSave.selectedCarId, carCfg.visual.paintColor);
      engineRef.current?.setRimFinish(carCfg.visual.rimFinish);
      engineRef.current?.setSpoilerStyle(carCfg.visual.spoilerStyle);
      engineRef.current?.setLiveryPattern(carCfg.visual.liveryPattern);
      engineRef.current?.setUnderglowColor(carCfg.visual.underglowColor);
      engineRef.current?.setPlayerUpgrades(carCfg.upgrades);
    }
    engineRef.current?.setMap(nextSave.selectedMapId);
    setTrackMinimapData(engineRef.current?.getTrackMinimapData() ?? null);
    const rec = nextSave.trackRecords[nextSave.selectedMapId];
    engineRef.current?.setPriorGhost(rec?.bestGhost ?? [], rec?.bestLapTime ?? null);
  };

  const handleExportSave = () => exportSaveJson(saveRef.current);

  const handleImportSave = async (rawJson: string): Promise<{ ok: boolean; error?: string }> => {
    const res = importSaveJson(rawJson);
    if (!res.ok) return { ok: false, error: res.error };
    await saveCareerData(res.save);
    applyLoadedSaveToState(res.save);
    return { ok: true };
  };

  const handleResetSave = async () => {
    const fresh = await resetCareerData();
    applyLoadedSaveToState(fresh);
  };

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#161c28] text-[#d8dde8]">
      <div ref={mountRef} className="fixed inset-0 z-0" />

      {phase === 'title' && (
        <TitleScreen
          activeMap={activeMap}
          activeSpec={activeSpec}
          selectedMapId={selectedMapId}
          selectedColor={selectedColor}
          selectedMode={selectedMode}
          selectedLaps={selectedLaps}
          selectedDifficulty={selectedDifficulty}
          selectedTimeOfDay={selectedTimeOfDay}
          selectedWeather={selectedWeather}
          randomRoutes={randomRoutes}
          routeVariantLabel={routeVariantLabel}
          driverLevel={saveData.level}
          credits={saveData.credits}
          onSelectMap={handleSelectMap}
          onSelectMode={handleSelectMode}
          onSelectLaps={handleSelectLaps}
          onSelectDifficulty={handleSelectDifficulty}
          onSelectTimeOfDay={handleSelectTimeOfDay}
          onSelectWeather={handleSelectWeather}
          onToggleRandomRoutes={handleToggleRandomRoutes}
          onRollRoute={handleRollRoute}
          onOpenGarage={handleOpenGarage}
          onOpenCareer={() => setShowCareer(true)}
          onOpenSettings={() => setShowSettings(true)}
          onStartRace={handleStart}
        />
      )}

      {phase === 'garage' && (
        <GarageView
          activeSpec={activeSpec}
          activeMap={activeMap}
          selectedCarId={selectedCarId}
          selectedColor={selectedColor}
          selectedRimFinish={selectedRimFinish}
          selectedSpoilerStyle={selectedSpoilerStyle}
          selectedLiveryPattern={selectedLiveryPattern}
          selectedUnderglowColor={selectedUnderglowColor}
          upgrades={saveData.carConfigs[selectedCarId]?.upgrades ?? saveData.carConfigs.apex.upgrades}
          unlockedCars={saveData.unlockedCars}
          credits={saveData.credits}
          driverLevel={saveData.level}
          onSelectCar={handleSelectCar}
          onSelectColor={handleSelectColor}
          onSelectRim={handleSelectRim}
          onSelectSpoiler={handleSelectSpoiler}
          onSelectLivery={handleSelectLivery}
          onSelectUnderglow={handleSelectUnderglow}
          onSetCameraPreset={handleSetGarageCamera}
          onUnlockCar={handleUnlockCar}
          onBuyUpgrade={handleBuyUpgrade}
          onCloseGarage={handleCloseGarage}
          onStartRace={handleStart}
        />
      )}

      <RaceHud
        phase={phase}
        activeMap={activeMap}
        routeVariantLabel={routeVariantLabel}
        muted={muted}
        trackMinimapData={trackMinimapData}
        showMinimap={prefs.ui.showMinimap}
        showPerfOverlay={prefs.ui.showPerfOverlay}
        unitLabel={prefs.ui.unitSystem === 'kmh' ? 'KM/H' : 'MPH'}
        refs={{
          posValRef,
          lapValRef,
          modePrimaryRef,
          modeSecondaryRef,
          mphValRef,
          unitLabelRef,
          gearValRef,
          needleRef,
          tachArcRef,
          speedoClusterRef,
          overdriveLabelRef,
          boostFillRef,
          progressFillRef,
          waterBadgeRef,
          driftBadgeRef,
          driftDegRef,
          waterOverlayRef,
          countdownOverlayRef,
          countdownTextRef,
          shortcutBadgeRef,
          minimapRef,
          perfTextRef,
          shiftLedRefs,
        }}
        onMute={handleMute}
        onPause={handlePause}
        onRestart={handleRestart}
        onTouchInput={(partial) => engineRef.current?.setTouchInput(partial)}
      />

      <ReplayPhotoControls
        phase={phase}
        scrubRef={replayScrubRef}
        timeLabelRef={replayTimeLabelRef}
        onToggleReplayPlay={(p) => engineRef.current?.setReplayPlaying(p)}
        onReplaySpeed={(s) => engineRef.current?.setReplaySpeed(s)}
        onReplayScrub={(n) => engineRef.current?.setReplayProgress(n)}
        onReplayAngle={(ang) => engineRef.current?.setReplayCameraAngle(ang)}
        onEnterPhotoFromReplay={() => engineRef.current?.enterPhotoMode()}
        onExitReplay={() => engineRef.current?.stopReplay()}
        onPhotoFovChange={(fov) => engineRef.current?.setPhotoFov(fov)}
        onCapturePhoto={handleCapturePhoto}
        onExitPhoto={() => engineRef.current?.exitPhotoMode()}
      />

      {phase === 'paused' && (
        <PauseModal
          hasReplay={engineRef.current?.hasReplayData() ?? false}
          onResume={handlePause}
          onRestart={handleRestart}
          onEnterPhoto={handleEnterPhoto}
          onStartReplay={handleStartReplay}
          onOpenGarage={handleOpenGarage}
          onOpenSettings={() => setShowSettings(true)}
          onExitToTitle={handleCloseGarage}
        />
      )}

      {phase === 'gameover' && finishSummary && (
        <ResultsModal
          finishSummary={finishSummary}
          rewards={lastRewards}
          hasReplay={engineRef.current?.hasReplayData() ?? false}
          onStartReplay={handleStartReplay}
          onEnterPhoto={handleEnterPhoto}
          onOpenGarage={handleOpenGarage}
          onRestart={handleRestart}
        />
      )}

      {showCareer && (
        <CareerModal save={saveData} onClose={() => setShowCareer(false)} />
      )}

      {showSettings && (
        <SettingsModal
          prefs={prefs}
          onUpdatePrefs={setPrefs}
          onExportSave={handleExportSave}
          onImportSave={handleImportSave}
          onResetSave={handleResetSave}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  );
}
