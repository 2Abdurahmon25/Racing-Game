/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CareerModal } from './components/CareerModal';
import { GarageView } from './components/GarageView';
import { MinimapHandle } from './components/MinimapCanvas';
import { PauseModal } from './components/PauseModal';
import { RaceHud } from './components/RaceHud';
import { ReplayPhotoControls } from './components/ReplayPhotoControls';
import { ResultsModal } from './components/ResultsModal';
import { SettingsModal } from './components/SettingsModal';
import { TitleScreen } from './components/TitleScreen';
import { CarId, createDefaultVisualConfig, getCarSpec, RimFinishId } from './game/cars';
import { DesertRaceEngine, FinishSummary, HudLiveSnapshot, MinimapTrackData } from './game/desertScene';
import { formatPrecisionTime, formatTime } from './game/formatters';
import { getMapConfig, MapId } from './game/maps';
import { CHAMPIONSHIP_POINTS, getModeDefinition } from './game/modes/modeManager';
import {
  applyRaceResultToSave,
  DRIVER_TITLES,
  purchaseCarUnlock,
  purchaseUpgrade,
  RacePayoutSummary,
} from './game/progression/career';
import { GamePhase } from './game/raceLogic';
import { loadCareerSave, resetCareerData, saveCareerData } from './game/storage/indexedDb';
import { loadLocalPreferences, saveLocalPreferences } from './game/storage/localSettings';
import { createDefaultSaveData, exportSaveJson, importSaveJson, SaveDataV2 } from './game/storage/saveSchema';
import {
  CarVisualConfig,
  ChampionshipSession,
  ChaseCameraPreset,
  DifficultyLevel,
  ExhaustStyle,
  GarageCameraPreset,
  LiveryPattern,
  LocalPreferences,
  PaintFinish,
  RaceMode,
  SpoilerStyle,
  TimeOfDay,
  UpgradeKey,
  WeatherType,
  WheelStyle,
  WindowTint,
} from './game/types';

const CAMERA_LABELS: Record<ChaseCameraPreset, string> = {
  chase: 'Chase',
  far: 'Far',
  hood: 'Hood',
  cockpit: 'Cockpit',
  bumper: 'Bumper',
  cinematic: 'Cinema',
};

const CHAMPIONSHIP_ROUNDS: MapId[] = [
  'kalahari-desert',
  'cloudpeak-pass',
  'pacific-highway',
  'frostveil-tundra',
];

function createChampionshipSession(startMap: MapId): ChampionshipSession {
  const mapIds: MapId[] = [
    startMap,
    ...CHAMPIONSHIP_ROUNDS.filter((m) => m !== startMap),
  ].slice(0, 4);
  return {
    active: true,
    mapIds,
    roundIndex: 0,
    standings: [
      { id: 'player', name: 'You', isPlayer: true, points: 0, wins: 0, lastPlace: 1 },
      { id: 'ai-1', name: 'Strada', isPlayer: false, points: 0, wins: 0, lastPlace: 2 },
      { id: 'ai-2', name: 'Phantom', isPlayer: false, points: 0, wins: 0, lastPlace: 3 },
      { id: 'ai-3', name: 'Kestrel', isPlayer: false, points: 0, wins: 0, lastPlace: 4 },
      { id: 'ai-4', name: 'Valkyrie', isPlayer: false, points: 0, wins: 0, lastPlace: 5 },
      { id: 'ai-5', name: 'Viper', isPlayer: false, points: 0, wins: 0, lastPlace: 6 },
    ],
  };
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<DesertRaceEngine | null>(null);

  const posValRef = useRef<HTMLSpanElement | null>(null);
  const posTotalRef = useRef<HTMLSpanElement | null>(null);
  const lapValRef = useRef<HTMLSpanElement | null>(null);
  const centerLapValRef = useRef<HTMLSpanElement | null>(null);
  const modeLabelRef = useRef<HTMLSpanElement | null>(null);
  const modePrimaryRef = useRef<HTMLSpanElement | null>(null);
  const modeDeltaRef = useRef<HTMLSpanElement | null>(null);
  const modeSecondaryRef = useRef<HTMLSpanElement | null>(null);
  const statusPillRef = useRef<HTMLSpanElement | null>(null);
  const leaderboardListRef = useRef<HTMLDivElement | null>(null);
  const driftScoreValRef = useRef<HTMLSpanElement | null>(null);
  const driftMultValRef = useRef<HTMLSpanElement | null>(null);
  const driftFillRef = useRef<HTMLDivElement | null>(null);
  const mphValRef = useRef<HTMLSpanElement | null>(null);
  const unitLabelRef = useRef<HTMLSpanElement | null>(null);
  const gearValRef = useRef<HTMLSpanElement | null>(null);
  const needleRef = useRef<SVGGElement | null>(null);
  const tachArcRef = useRef<SVGPathElement | null>(null);
  const speedoClusterRef = useRef<HTMLDivElement | null>(null);
  const overdriveLabelRef = useRef<HTMLDivElement | null>(null);
  const boostFillRef = useRef<HTMLDivElement | null>(null);
  const boostPctRef = useRef<HTMLSpanElement | null>(null);
  const boostSegmentRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const progressFillRef = useRef<HTMLDivElement | null>(null);
  const progressArrowRef = useRef<HTMLDivElement | null>(null);
  const waterBadgeRef = useRef<HTMLDivElement | null>(null);
  const driftBadgeRef = useRef<HTMLDivElement | null>(null);
  const driftDegRef = useRef<HTMLSpanElement | null>(null);
  const waterOverlayRef = useRef<HTMLDivElement | null>(null);
  const countdownOverlayRef = useRef<HTMLDivElement | null>(null);
  const countdownTextRef = useRef<HTMLSpanElement | null>(null);
  const shortcutBadgeRef = useRef<HTMLDivElement | null>(null);
  const offTrackBadgeRef = useRef<HTMLDivElement | null>(null);
  const wrongWayBadgeRef = useRef<HTMLDivElement | null>(null);
  const stuntBadgeRef = useRef<HTMLDivElement | null>(null);
  const replayScrubRef = useRef<HTMLInputElement | null>(null);
  const replayTimeLabelRef = useRef<HTMLSpanElement | null>(null);
  const minimapRef = useRef<MinimapHandle | null>(null);
  const perfTextRef = useRef<HTMLDivElement | null>(null);
  const shiftLedRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const rpmLedRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const telemetryAvgRef = useRef<HTMLSpanElement | null>(null);
  const telemetryDriftRef = useRef<HTMLSpanElement | null>(null);
  const telemetryBoostRef = useRef<HTMLSpanElement | null>(null);
  const cameraLabelRef = useRef<HTMLSpanElement | null>(null);
  const hudCacheRef = useRef<{
    pos: string;
    posTotal: string;
    lap: string;
    centerLap: string;
    modeLabel: string;
    modeDelta: string;
    statusPill: string;
    leaderboardKey: string;
    driftScore: string;
    driftMult: string;
    mph: string;
    gear: string;
    boostPct: string;
    cam: string;
    avg: string;
    driftPeak: string;
    boostTime: string;
    boostColor: string;
  }>({
    pos: '',
    posTotal: '',
    lap: '',
    centerLap: '',
    modeLabel: '',
    modeDelta: '',
    statusPill: '',
    leaderboardKey: '',
    driftScore: '',
    driftMult: '',
    mph: '',
    gear: '',
    boostPct: '',
    cam: '',
    avg: '',
    driftPeak: '',
    boostTime: '',
    boostColor: '',
  });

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
  const [selectedPaintFinish, setSelectedPaintFinish] = useState<PaintFinish>(
    createDefaultVisualConfig('apex').paintFinish,
  );
  const [selectedRimFinish, setSelectedRimFinish] = useState<RimFinishId>('silver');
  const [selectedWheelStyle, setSelectedWheelStyle] = useState<WheelStyle>(
    createDefaultVisualConfig('apex').wheelStyle,
  );
  const [selectedSpoilerStyle, setSelectedSpoilerStyle] = useState<SpoilerStyle>('gt');
  const [selectedLiveryPattern, setSelectedLiveryPattern] = useState<LiveryPattern>('clean');
  const [selectedUnderglowColor, setSelectedUnderglowColor] = useState<number | null>(null);
  const [selectedWindowTint, setSelectedWindowTint] = useState<WindowTint>(
    createDefaultVisualConfig('apex').windowTint,
  );
  const [selectedCaliperColor, setSelectedCaliperColor] = useState<number>(
    createDefaultVisualConfig('apex').caliperColor,
  );
  const [selectedExhaustStyle, setSelectedExhaustStyle] = useState<ExhaustStyle>(
    createDefaultVisualConfig('apex').exhaustStyle,
  );
  const [finishSummary, setFinishSummary] = useState<FinishSummary | null>(null);
  const [lastRewards, setLastRewards] = useState<RacePayoutSummary | null>(null);
  const [championship, setChampionship] = useState<ChampionshipSession | null>(null);

  const activeMapIdRef = useRef<MapId>(selectedMapId);
  const activeDiffRef = useRef<DifficultyLevel>(selectedDifficulty);
  const champRef = useRef<ChampionshipSession | null>(null);

  useEffect(() => {
    saveRef.current = saveData;
  }, [saveData]);

  useEffect(() => {
    champRef.current = championship;
  }, [championship]);

  useEffect(() => {
    prefsRef.current = prefs;
    saveLocalPreferences(prefs);
    engineRef.current?.setAudioSettings(prefs.audio);
    engineRef.current?.setDrivingAssists(prefs.assists);
    engineRef.current?.setChaseCameraPreset(prefs.ui.cameraPreset);
    engineRef.current?.setCameraSettings({
      fov: prefs.ui.cameraFov,
      shake: prefs.ui.cameraShake,
      smoothness: prefs.ui.cameraSmoothness,
      comfort: prefs.ui.cameraComfort ?? 'full-roll',
    });
    engineRef.current?.setKeyBindings(prefs.keyBindings);
    engineRef.current?.setGraphicsQuality(prefs.ui.graphicsQuality ?? 'auto');
    engineRef.current?.setPerfOverlayVisible(Boolean(prefs.ui.showPerfOverlay));
    void engineRef.current?.setPhysicsBackend(prefs.ui.physicsBackend ?? 'jolt-wasm');
    engineRef.current?.setLaunchOptions({ difficulty: prefs.difficulty });
    setSelectedDifficulty(prefs.difficulty);
    setMuted(prefs.audio.muted);
    if (unitLabelRef.current) {
      unitLabelRef.current.textContent = prefs.ui.unitSystem === 'kmh' ? 'KM/H' : 'MPH';
    }
    if (cameraLabelRef.current) {
      cameraLabelRef.current.textContent = CAMERA_LABELS[prefs.ui.cameraPreset] ?? 'Chase';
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
  const activeDriverTitle =
    DRIVER_TITLES.find((t) => t.id === saveData.selectedTitleId)?.label ?? 'Paddock Newcomer';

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
        setSelectedPaintFinish(carCfg.visual.paintFinish);
        setSelectedRimFinish(carCfg.visual.rimFinish);
        setSelectedWheelStyle(carCfg.visual.wheelStyle);
        setSelectedSpoilerStyle(carCfg.visual.spoilerStyle);
        setSelectedLiveryPattern(carCfg.visual.liveryPattern);
        setSelectedUnderglowColor(carCfg.visual.underglowColor);
        setSelectedWindowTint(carCfg.visual.windowTint);
        setSelectedCaliperColor(carCfg.visual.caliperColor);
        setSelectedExhaustStyle(carCfg.visual.exhaustStyle);
        engineRef.current?.selectCar(save.selectedCarId, carCfg.visual.paintColor);
        engineRef.current?.setPaintFinish(carCfg.visual.paintFinish);
        engineRef.current?.setRimFinish(carCfg.visual.rimFinish);
        engineRef.current?.setWheelStyle(carCfg.visual.wheelStyle);
        engineRef.current?.setSpoilerStyle(carCfg.visual.spoilerStyle);
        engineRef.current?.setLiveryPattern(carCfg.visual.liveryPattern);
        engineRef.current?.setUnderglowColor(carCfg.visual.underglowColor);
        engineRef.current?.setWindowTint(carCfg.visual.windowTint);
        engineRef.current?.setCaliperColor(carCfg.visual.caliperColor);
        engineRef.current?.setExhaustStyle(carCfg.visual.exhaustStyle);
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
            let championshipWon = false;
            if (summary.mode === 'championship' && champRef.current?.active) {
              const prevC = champRef.current;
              const isFinalRound = prevC.roundIndex >= prevC.mapIds.length - 1;
              // Allocate F1-style points with player at actual position and rivals distributed smoothly
              const availablePlaces = [1, 2, 3, 4, 5, 6].filter((p) => p !== summary.position);
              const updatedStandings = prevC.standings
                .map((st, idx) => {
                  const place = st.isPlayer ? summary.position : availablePlaces[idx % availablePlaces.length];
                  const pts = CHAMPIONSHIP_POINTS[Math.max(0, Math.min(CHAMPIONSHIP_POINTS.length - 1, place - 1))] ?? 0;
                  return {
                    ...st,
                    points: st.points + pts,
                    wins: st.wins + (place === 1 ? 1 : 0),
                    lastPlace: place,
                  };
                })
                .sort((a, b) => b.points - a.points || b.wins - a.wins);
              if (isFinalRound && updatedStandings[0]?.isPlayer) {
                championshipWon = true;
              }
              const nextChamp: ChampionshipSession = { ...prevC, standings: updatedStandings };
              champRef.current = nextChamp;
              setChampionship(nextChamp);
            }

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
              championshipWon,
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
          const cache = hudCacheRef.current;
          const formatMillis = (sec: number): string => {
            const clamped = Math.max(0, sec);
            const mins = Math.floor(clamped / 60);
            const rem = clamped - mins * 60;
            const whole = Math.floor(rem);
            const millis = Math.floor((rem - whole) * 1000);
            return `${mins}:${String(whole).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
          };

          const posStr =
            ms.mode === 'time-trial'
              ? ms.bestLapTime !== null
                ? formatPrecisionTime(ms.bestLapTime)
                : '--:--'
              : ms.mode === 'drift-challenge'
              ? ms.driftScore.toLocaleString()
              : String(snap.position);
          if (posValRef.current && cache.pos !== posStr) {
            cache.pos = posStr;
            posValRef.current.textContent = posStr;
          }
          const posTotalStr =
            ms.mode === 'time-trial'
              ? 'BEST'
              : ms.mode === 'drift-challenge'
              ? 'PTS'
              : `/ ${snap.totalRacers}`;
          if (posTotalRef.current && cache.posTotal !== posTotalStr) {
            cache.posTotal = posTotalStr;
            posTotalRef.current.textContent = posTotalStr;
          }
          const lapStr =
            ms.mode === 'elimination'
              ? `LEFT ${ms.activeRacersCount}`
              : ms.mode === 'championship' && champRef.current?.active
              ? `R${champRef.current.roundIndex + 1} · ${ms.lap}/${ms.totalLaps}`
              : `${ms.lap}/${ms.totalLaps}`;
          if (lapValRef.current && cache.lap !== lapStr) {
            cache.lap = lapStr;
            lapValRef.current.textContent = lapStr;
          }
          const centerLapStr = `${ms.lap}/${ms.totalLaps}`;
          if (centerLapValRef.current && cache.centerLap !== centerLapStr) {
            cache.centerLap = centerLapStr;
            centerLapValRef.current.textContent = centerLapStr;
          }
          const modeLabelStr =
            ms.mode === 'checkpoint-challenge'
              ? 'GATE TIME'
              : ms.mode === 'elimination'
              ? 'KNOCKOUT'
              : ms.mode === 'drift-challenge'
              ? 'SESSION'
              : 'LAP TIME';
          if (modeLabelRef.current && cache.modeLabel !== modeLabelStr) {
            cache.modeLabel = modeLabelStr;
            modeLabelRef.current.textContent = modeLabelStr;
          }
          if (statusPillRef.current) {
            const pillStr = snap.inWater
              ? 'HYDROPLANE'
              : ms.shortcutActive
              ? 'SHORTCUT LINE'
              : snap.countdownRemaining > 0
              ? 'GRID HOLD'
              : snap.elapsed < 4
              ? 'RACE START'
              : ms.lap === ms.totalLaps && ms.totalLaps > 1
              ? 'FINAL LAP'
              : ms.mode === 'drift-challenge'
              ? `TARGET ${ms.driftTarget.toLocaleString()}`
              : 'IN PROGRESS';
            if (cache.statusPill !== pillStr) {
              cache.statusPill = pillStr;
              statusPillRef.current.textContent = pillStr;
            }
          }
          if (leaderboardListRef.current && snap.leaderboard.length > 0) {
            const playerElapsedStr = formatTime(snap.elapsed);
            const rows = snap.leaderboard.slice(0, 6);
            const lbKey = rows
              .map((e) => {
                const gapTxt = e.eliminated
                  ? 'OUT'
                  : e.isPlayer
                  ? playerElapsedStr
                  : `${e.gapSec >= 0 ? '+' : ''}${e.gapSec.toFixed(1)}s`;
                return `${e.position}:${e.id}:${gapTxt}`;
              })
              .join('|');
            if (cache.leaderboardKey !== lbKey) {
              cache.leaderboardKey = lbKey;
              const frag = document.createDocumentFragment();
              rows.forEach((item) => {
                const row = document.createElement('div');
                row.className = item.isPlayer
                  ? 'relative flex items-center justify-between gap-2 border-y border-orange-400/35 bg-orange-500/22 px-2.5 py-[5px] font-display text-[11px] font-bold text-white'
                  : `flex items-center justify-between gap-2 px-2.5 py-[4px] font-display text-[11px] font-semibold ${
                      item.eliminated ? 'text-slate-500 line-through opacity-60' : 'text-slate-200'
                    }`;

                const left = document.createElement('div');
                left.className = 'flex min-w-0 items-center gap-1.5';

                if (item.isPlayer) {
                  const tri = document.createElement('span');
                  tri.className = 'text-[9px] leading-none text-orange-400';
                  tri.textContent = '▸';
                  left.appendChild(tri);
                }

                const posSpan = document.createElement('span');
                posSpan.className = item.isPlayer ? 'w-3 text-white' : 'w-3 text-slate-300';
                posSpan.textContent = String(item.position);
                left.appendChild(posSpan);

                const dot = document.createElement('span');
                dot.className = 'text-white/30';
                dot.textContent = '·';
                left.appendChild(dot);

                const numSpan = document.createElement('span');
                numSpan.className = item.isPlayer ? 'text-orange-300' : 'text-slate-400';
                numSpan.textContent = item.number;
                left.appendChild(numSpan);

                const nameSpan = document.createElement('span');
                nameSpan.className = item.isPlayer
                  ? 'truncate font-extrabold tracking-wide text-orange-300'
                  : 'truncate tracking-wide text-slate-100';
                nameSpan.textContent = item.driverName;
                left.appendChild(nameSpan);

                const right = document.createElement('span');
                right.className = item.isPlayer
                  ? 'shrink-0 tabular-nums text-white'
                  : 'shrink-0 tabular-nums text-slate-300';
                right.textContent = item.eliminated
                  ? 'OUT'
                  : item.isPlayer
                  ? playerElapsedStr
                  : `${item.gapSec >= 0 ? '+' : ''}${item.gapSec.toFixed(1)}s`;

                row.appendChild(left);
                row.appendChild(right);
                frag.appendChild(row);
              });
              leaderboardListRef.current.replaceChildren(frag);
            }
          }
          if (driftScoreValRef.current) {
            const liveTotal = Math.round(ms.driftScore + ms.activeDriftPoints * ms.driftMultiplier);
            const dsStr = `${liveTotal.toLocaleString()} PTS`;
            if (cache.driftScore !== dsStr) {
              cache.driftScore = dsStr;
              driftScoreValRef.current.textContent = dsStr;
            }
          }
          if (driftMultValRef.current) {
            const dmStr = `x${ms.driftMultiplier.toFixed(1)}`;
            if (cache.driftMult !== dmStr) {
              cache.driftMult = dmStr;
              driftMultValRef.current.textContent = dmStr;
            }
          }
          if (driftFillRef.current) {
            const fill = ms.activeDriftPoints > 0 ? snap.driftHoldRatio : 0;
            driftFillRef.current.style.transform = `scaleX(${fill.toFixed(3)})`;
          }

          if (modePrimaryRef.current && modeSecondaryRef.current) {
            if (ms.mode === 'checkpoint-challenge') {
              modePrimaryRef.current.textContent = `${ms.checkpointTimer.toFixed(2)}s`;
              modeSecondaryRef.current.textContent =
                ms.checkpointTimer < 6 ? 'LOW TIME!' : `GATE ${ms.checkpointIndex + 1}/${ms.checkpointsTotal}`;
            } else if (ms.mode === 'elimination') {
              modePrimaryRef.current.textContent = `${Math.max(0, ms.eliminationTimer).toFixed(2)}s`;
              modeSecondaryRef.current.textContent = `${ms.activeRacersCount} DRIVERS`;
            } else if (ms.mode === 'drift-challenge') {
              modePrimaryRef.current.textContent = formatMillis(snap.elapsed);
              modeSecondaryRef.current.textContent =
                ms.activeDriftPoints > 0
                  ? `+${ms.activeDriftPoints} x${ms.driftMultiplier.toFixed(1)}`
                  : '';
            } else if (ms.mode === 'time-trial') {
              modePrimaryRef.current.textContent = formatMillis(ms.lapTime);
              modeSecondaryRef.current.textContent = ms.bestLapTime !== null ? 'GHOST ACTIVE' : '';
            } else if (ms.mode === 'sprint-race') {
              modePrimaryRef.current.textContent = formatMillis(snap.elapsed);
              modeSecondaryRef.current.textContent = `PAR ${formatTime(ms.sprintTargetSeconds ?? 58)}`;
            } else {
              modePrimaryRef.current.textContent = formatMillis(snap.elapsed);
              modeSecondaryRef.current.textContent = '';
            }
          }

          if (modeDeltaRef.current) {
            let deltaVal: number | null = null;
            if (ms.mode === 'time-trial' && ms.bestLapTime !== null && snap.progress > 0.05) {
              deltaVal = ms.lapTime - ms.bestLapTime * snap.progress;
            } else if (ms.mode === 'sprint-race' && ms.sprintTargetSeconds && snap.progress > 0.05) {
              deltaVal = snap.elapsed - ms.sprintTargetSeconds * snap.progress;
            } else if (snap.leaderboard.length > 0 && snap.elapsed > 1.5) {
              const pEntry = snap.leaderboard.find((e) => e.isPlayer);
              const leader = snap.leaderboard[0];
              if (pEntry && leader) {
                deltaVal = pEntry.isPlayer
                  ? -(snap.leaderboard[1]?.gapSec ?? 0)
                  : pEntry.gapSec;
              }
            }
            if (deltaVal !== null && Number.isFinite(deltaVal)) {
              const deltaStr = `${deltaVal >= 0 ? '+' : ''}${deltaVal.toFixed(2)}s`;
              if (cache.modeDelta !== deltaStr) {
                cache.modeDelta = deltaStr;
                modeDeltaRef.current.textContent = deltaStr;
                modeDeltaRef.current.style.color = deltaVal <= 0 ? '#4ade80' : '#fb923c';
              }
              modeDeltaRef.current.style.opacity = '1';
            } else {
              modeDeltaRef.current.style.opacity = '0';
            }
          }

          const isKmh = prefsRef.current.ui.unitSystem === 'kmh';
          const displaySpeed = isKmh ? Math.round(snap.mph * 1.60934) : snap.mph;
          const mphStr = String(displaySpeed);
          if (mphValRef.current && cache.mph !== mphStr) {
            cache.mph = mphStr;
            mphValRef.current.textContent = mphStr;
          }
          if (unitLabelRef.current) {
            const unitTxt = isKmh ? 'KM/H' : 'MPH';
            if (unitLabelRef.current.textContent !== unitTxt) unitLabelRef.current.textContent = unitTxt;
          }
          const gearStr = String(snap.gear);
          if (gearValRef.current && cache.gear !== gearStr) {
            cache.gear = gearStr;
            gearValRef.current.textContent = gearStr;
          }
          if (cameraLabelRef.current) {
            const camStr = CAMERA_LABELS[snap.cameraPreset] ?? 'Chase';
            if (cache.cam !== camStr) {
              cache.cam = camStr;
              cameraLabelRef.current.textContent = camStr;
            }
          }
          if (telemetryAvgRef.current) {
            const avgVal = String(isKmh ? Math.round(snap.avgSpeedMph * 1.60934) : snap.avgSpeedMph);
            if (cache.avg !== avgVal) {
              cache.avg = avgVal;
              telemetryAvgRef.current.textContent = avgVal;
            }
          }
          if (telemetryDriftRef.current) {
            const dpVal = String(snap.peakDriftDeg);
            if (cache.driftPeak !== dpVal) {
              cache.driftPeak = dpVal;
              telemetryDriftRef.current.textContent = dpVal;
            }
          }
          if (telemetryBoostRef.current) {
            const btVal = snap.boostTimeSec.toFixed(1);
            if (cache.boostTime !== btVal) {
              cache.boostTime = btVal;
              telemetryBoostRef.current.textContent = btVal;
            }
          }

          const speedRatio = Math.min(1.04, snap.mph / 185);
          const reactiveMix = Math.max(speedRatio * 0.72, snap.rpmNorm);
          const jitterAmp = (snap.isBoosting ? 2.4 : 0.4) + snap.hitShake * 6.5 + (snap.rpmNorm > 0.92 ? 1.8 : 0);
          const jitter = Math.sin(snap.elapsed * 58) * jitterAmp * 0.5;
          const needleDeg = -126 + Math.min(1.02, reactiveMix) * 252 + jitter;

          if (needleRef.current) {
            needleRef.current.style.transform = `rotate(${needleDeg.toFixed(1)}deg)`;
          }
          if (tachArcRef.current) {
            const totalLen = 378.3;
            const fillRatio = Math.max(0, Math.min(1, snap.rpmNorm));
            tachArcRef.current.style.strokeDashoffset = String(totalLen * (1 - fillRatio));
          }
          if (speedoClusterRef.current) {
            const shakeAmp = snap.hitShake * 3.5 + (snap.isBoosting ? 0.9 : 0);
            const sx = Math.sin(snap.elapsed * 73) * shakeAmp;
            const sy = Math.cos(snap.elapsed * 61) * shakeAmp;
            const sc = snap.isBoosting ? 1.018 : 1 + snap.rpmNorm * 0.006;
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
          // 32-segment curved rising LED RPM bar
          const rpmFill = Math.max(0, Math.min(1, snap.rpmNorm));
          for (let i = 0; i < 32; i++) {
            const seg = rpmLedRefs.current[i];
            if (!seg) continue;
            const thresh = i / 31;
            const lit = rpmFill > 0.02 && (thresh <= rpmFill || (snap.isBoosting && thresh <= 0.96));
            seg.style.opacity = lit ? '1' : '0.18';
          }

          const fuelNorm = Math.max(0, Math.min(1, snap.boostFuel / 100));
          const pctStr = `${Math.round(snap.boostFuel)}%`;
          if (boostPctRef.current && cache.boostPct !== pctStr) {
            cache.boostPct = pctStr;
            boostPctRef.current.textContent = pctStr;
            boostPctRef.current.style.color = snap.boostLocked ? '#fb7185' : '#67e8f9';
          }
          if (boostFillRef.current) {
            boostFillRef.current.style.transform = `scaleX(${fuelNorm})`;
            boostFillRef.current.style.filter = snap.boostLocked ? 'grayscale(0.5) brightness(0.75)' : '';
          }
          const progNorm = Math.max(0, Math.min(1, snap.progress));
          if (progressFillRef.current) {
            progressFillRef.current.style.transform = `scaleX(${progNorm})`;
          }
          if (progressArrowRef.current) {
            progressArrowRef.current.style.left = `${(progNorm * 100).toFixed(2)}%`;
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
          if (offTrackBadgeRef.current) {
            const off = Boolean(ms.offTrackWarning);
            offTrackBadgeRef.current.style.opacity = off ? '1' : '0';
            offTrackBadgeRef.current.style.visibility = off ? 'visible' : 'hidden';
          }
          if (wrongWayBadgeRef.current) {
            const ww = Boolean(ms.wrongWayWarning);
            wrongWayBadgeRef.current.style.opacity = ww ? '1' : '0';
            wrongWayBadgeRef.current.style.visibility = ww ? 'visible' : 'hidden';
          }
          if (stuntBadgeRef.current) {
            const stKind = ms.upcomingStuntKind;
            if (stKind) {
              const ok = Boolean(ms.upcomingStuntSpeedOk);
              const label = stKind.replace('-', ' ').toUpperCase();
              stuntBadgeRef.current.textContent = ok
                ? `${label} · SPEED OK`
                : `BOOST FOR ${label} (${ms.upcomingStuntMinMph ?? 100}+ MPH)`;
              stuntBadgeRef.current.style.opacity = '1';
              stuntBadgeRef.current.style.visibility = 'visible';
              stuntBadgeRef.current.style.borderColor = ok ? 'rgba(34,197,94,0.75)' : 'rgba(251,191,36,0.8)';
              stuntBadgeRef.current.style.backgroundColor = ok ? 'rgba(20,83,45,0.88)' : 'rgba(120,53,15,0.9)';
              stuntBadgeRef.current.style.color = ok ? '#bbf7d0' : '#fde68a';
            } else {
              stuntBadgeRef.current.style.opacity = '0';
              stuntBadgeRef.current.style.visibility = 'hidden';
            }
          }
          if (countdownOverlayRef.current && countdownTextRef.current) {
            const hintEl = countdownTextRef.current.nextElementSibling as HTMLElement | null;
            if (snap.countdownRemaining > 0) {
              countdownOverlayRef.current.style.display = 'flex';
              countdownTextRef.current.textContent = String(Math.ceil(snap.countdownRemaining));
              countdownTextRef.current.style.color = '#ff6414';
              if (hintEl) hintEl.style.display = '';
            } else if (snap.goBannerActive) {
              countdownOverlayRef.current.style.display = 'flex';
              countdownTextRef.current.textContent = 'GO!';
              countdownTextRef.current.style.color = '#3ef8ff';
              if (hintEl) hintEl.style.display = 'none';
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
            const p = snap.perf;
            perfTextRef.current.textContent =
              `${Math.round(p.fps)} FPS · ${p.frameTimeMs.toFixed(1)} ms · ${p.uniqueMaterials} mats · LOD ${p.lodSummary}`;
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
        onCameraPresetChange: (preset) => {
          setPrefs((prev) =>
            prev.ui.cameraPreset === preset
              ? prev
              : { ...prev, ui: { ...prev.ui, cameraPreset: preset } },
          );
        },
      },
      autostart,
    );

    engine.setDrivingAssists(prefsRef.current.assists);
    engine.setLaunchOptions({ difficulty: prefsRef.current.difficulty });
    engine.setAudioSettings(prefsRef.current.audio);
    engine.setChaseCameraPreset(prefsRef.current.ui.cameraPreset);
    engine.setCameraSettings({
      fov: prefsRef.current.ui.cameraFov,
      shake: prefsRef.current.ui.cameraShake,
      smoothness: prefsRef.current.ui.cameraSmoothness,
      comfort: prefsRef.current.ui.cameraComfort ?? 'full-roll',
    });
    engine.setKeyBindings(prefsRef.current.keyBindings);
    engine.setGraphicsQuality(prefsRef.current.ui.graphicsQuality ?? 'auto');
    engine.setPerfOverlayVisible(Boolean(prefsRef.current.ui.showPerfOverlay));
    void engine.setPhysicsBackend(prefsRef.current.ui.physicsBackend ?? 'jolt-wasm');

    engineRef.current = engine;
    const initMinimap = engine.getTrackMinimapData();
    setTrackMinimapData(initMinimap);
    setRouteVariantLabel(initMinimap.routeVariantLabel ?? 'CLASSIC');

    const handleDebugKey = (e: KeyboardEvent) => {
      if (e.key === 'F3') {
        e.preventDefault();
        setPrefs((prev) => ({
          ...prev,
          ui: { ...prev.ui, showPerfOverlay: !prev.ui.showPerfOverlay },
        }));
      }
    };
    window.addEventListener('keydown', handleDebugKey);

    return () => {
      window.removeEventListener('keydown', handleDebugKey);
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const persistCarVisual = (
    carId: CarId,
    partial: Partial<CarVisualConfig>,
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
    const defVis = createDefaultVisualConfig(carId);
    const paint = cfg?.visual.paintColor ?? defVis.paintColor;
    const finish = cfg?.visual.paintFinish ?? defVis.paintFinish;
    const rim = cfg?.visual.rimFinish ?? defVis.rimFinish;
    const wheel = cfg?.visual.wheelStyle ?? defVis.wheelStyle;
    const spoiler = cfg?.visual.spoilerStyle ?? defVis.spoilerStyle;
    const livery = cfg?.visual.liveryPattern ?? defVis.liveryPattern;
    const glow = cfg?.visual.underglowColor ?? defVis.underglowColor;
    const tint = cfg?.visual.windowTint ?? defVis.windowTint;
    const caliper = cfg?.visual.caliperColor ?? defVis.caliperColor;
    const exhaust = cfg?.visual.exhaustStyle ?? defVis.exhaustStyle;
    setSelectedCarId(carId);
    setSelectedColor(paint);
    setSelectedPaintFinish(finish);
    setSelectedRimFinish(rim);
    setSelectedWheelStyle(wheel);
    setSelectedSpoilerStyle(spoiler);
    setSelectedLiveryPattern(livery);
    setSelectedUnderglowColor(glow);
    setSelectedWindowTint(tint);
    setSelectedCaliperColor(caliper);
    setSelectedExhaustStyle(exhaust);
    engineRef.current?.selectCar(carId, paint);
    engineRef.current?.setPaintFinish(finish);
    engineRef.current?.setRimFinish(rim);
    engineRef.current?.setWheelStyle(wheel);
    engineRef.current?.setSpoilerStyle(spoiler);
    engineRef.current?.setLiveryPattern(livery);
    engineRef.current?.setUnderglowColor(glow);
    engineRef.current?.setWindowTint(tint);
    engineRef.current?.setCaliperColor(caliper);
    engineRef.current?.setExhaustStyle(exhaust);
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

  const handleSelectPaintFinish = (finish: PaintFinish, e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    setSelectedPaintFinish(finish);
    engineRef.current?.setPaintFinish(finish);
    persistCarVisual(selectedCarId, { paintFinish: finish });
  };

  const handleSelectRim = (rimId: RimFinishId, e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    setSelectedRimFinish(rimId);
    engineRef.current?.setRimFinish(rimId);
    persistCarVisual(selectedCarId, { rimFinish: rimId });
  };

  const handleSelectWheelStyle = (style: WheelStyle, e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    setSelectedWheelStyle(style);
    engineRef.current?.setWheelStyle(style);
    persistCarVisual(selectedCarId, { wheelStyle: style });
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

  const handleSelectWindowTint = (tint: WindowTint, e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    setSelectedWindowTint(tint);
    engineRef.current?.setWindowTint(tint);
    persistCarVisual(selectedCarId, { windowTint: tint });
  };

  const handleSelectCaliperColor = (color: number, e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    setSelectedCaliperColor(color);
    engineRef.current?.setCaliperColor(color);
    persistCarVisual(selectedCarId, { caliperColor: color });
  };

  const handleSelectExhaustStyle = (style: ExhaustStyle, e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    setSelectedExhaustStyle(style);
    engineRef.current?.setExhaustStyle(style);
    persistCarVisual(selectedCarId, { exhaustStyle: style });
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
      setSelectedPaintFinish(fallbackCfg.visual.paintFinish);
      setSelectedRimFinish(fallbackCfg.visual.rimFinish);
      setSelectedWheelStyle(fallbackCfg.visual.wheelStyle);
      setSelectedSpoilerStyle(fallbackCfg.visual.spoilerStyle);
      setSelectedLiveryPattern(fallbackCfg.visual.liveryPattern);
      setSelectedUnderglowColor(fallbackCfg.visual.underglowColor);
      setSelectedWindowTint(fallbackCfg.visual.windowTint);
      setSelectedCaliperColor(fallbackCfg.visual.caliperColor);
      setSelectedExhaustStyle(fallbackCfg.visual.exhaustStyle);
      engineRef.current?.selectCar(fallbackId, fallbackCfg.visual.paintColor);
      engineRef.current?.setPaintFinish(fallbackCfg.visual.paintFinish);
      engineRef.current?.setRimFinish(fallbackCfg.visual.rimFinish);
      engineRef.current?.setWheelStyle(fallbackCfg.visual.wheelStyle);
      engineRef.current?.setSpoilerStyle(fallbackCfg.visual.spoilerStyle);
      engineRef.current?.setLiveryPattern(fallbackCfg.visual.liveryPattern);
      engineRef.current?.setUnderglowColor(fallbackCfg.visual.underglowColor);
      engineRef.current?.setWindowTint(fallbackCfg.visual.windowTint);
      engineRef.current?.setCaliperColor(fallbackCfg.visual.caliperColor);
      engineRef.current?.setExhaustStyle(fallbackCfg.visual.exhaustStyle);
      engineRef.current?.setPlayerUpgrades(fallbackCfg.upgrades);
    }
    engineRef.current?.closeGarage();
  };

  const handleStart = (e?: React.MouseEvent<HTMLButtonElement>) => {
    e?.currentTarget.blur();
    setShowCareer(false);
    if (selectedMode === 'championship') {
      const freshChamp = createChampionshipSession(selectedMapId);
      champRef.current = freshChamp;
      setChampionship(freshChamp);
    } else {
      champRef.current = null;
      setChampionship(null);
    }
    engineRef.current?.startRace();
    engineRef.current?.focusGame();
  };

  const handleNextChampionshipRound = (e?: React.MouseEvent<HTMLButtonElement>) => {
    e?.currentTarget.blur();
    const cur = champRef.current;
    if (!cur || !cur.active || cur.roundIndex >= cur.mapIds.length - 1) return;
    const nextIdx = cur.roundIndex + 1;
    const nextMap = cur.mapIds[nextIdx];
    const nextChamp: ChampionshipSession = { ...cur, roundIndex: nextIdx };
    champRef.current = nextChamp;
    setChampionship(nextChamp);
    setSelectedMapId(nextMap);
    activeMapIdRef.current = nextMap;
    engineRef.current?.setMap(nextMap);
    setTrackMinimapData(engineRef.current?.getTrackMinimapData() ?? null);
    engineRef.current?.startRace();
    engineRef.current?.focusGame();
  };

  const handleCycleCamera = (e?: React.MouseEvent<HTMLButtonElement>) => {
    e?.currentTarget.blur();
    engineRef.current?.cycleCameraPreset();
    engineRef.current?.focusGame();
  };

  const handleSelectTitle = (titleId: string) => {
    const next = { ...saveRef.current, selectedTitleId: titleId };
    saveRef.current = next;
    setSaveData(next);
    void saveCareerData(next);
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
      setSelectedPaintFinish(carCfg.visual.paintFinish);
      setSelectedRimFinish(carCfg.visual.rimFinish);
      setSelectedWheelStyle(carCfg.visual.wheelStyle);
      setSelectedSpoilerStyle(carCfg.visual.spoilerStyle);
      setSelectedLiveryPattern(carCfg.visual.liveryPattern);
      setSelectedUnderglowColor(carCfg.visual.underglowColor);
      setSelectedWindowTint(carCfg.visual.windowTint);
      setSelectedCaliperColor(carCfg.visual.caliperColor);
      setSelectedExhaustStyle(carCfg.visual.exhaustStyle);
      engineRef.current?.selectCar(nextSave.selectedCarId, carCfg.visual.paintColor);
      engineRef.current?.setPaintFinish(carCfg.visual.paintFinish);
      engineRef.current?.setRimFinish(carCfg.visual.rimFinish);
      engineRef.current?.setWheelStyle(carCfg.visual.wheelStyle);
      engineRef.current?.setSpoilerStyle(carCfg.visual.spoilerStyle);
      engineRef.current?.setLiveryPattern(carCfg.visual.liveryPattern);
      engineRef.current?.setUnderglowColor(carCfg.visual.underglowColor);
      engineRef.current?.setWindowTint(carCfg.visual.windowTint);
      engineRef.current?.setCaliperColor(carCfg.visual.caliperColor);
      engineRef.current?.setExhaustStyle(carCfg.visual.exhaustStyle);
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

  const hudRefs = useMemo(
    () => ({
      posValRef,
      posTotalRef,
      lapValRef,
      centerLapValRef,
      modeLabelRef,
      modePrimaryRef,
      modeDeltaRef,
      modeSecondaryRef,
      statusPillRef,
      leaderboardListRef,
      driftScoreValRef,
      driftMultValRef,
      driftFillRef,
      mphValRef,
      unitLabelRef,
      gearValRef,
      needleRef,
      tachArcRef,
      speedoClusterRef,
      overdriveLabelRef,
      boostFillRef,
      boostPctRef,
      boostSegmentRefs,
      progressFillRef,
      progressArrowRef,
      waterBadgeRef,
      driftBadgeRef,
      driftDegRef,
      waterOverlayRef,
      countdownOverlayRef,
      countdownTextRef,
      shortcutBadgeRef,
      offTrackBadgeRef,
      wrongWayBadgeRef,
      stuntBadgeRef,
      minimapRef,
      perfTextRef,
      shiftLedRefs,
      rpmLedRefs,
      telemetryAvgRef,
      telemetryDriftRef,
      telemetryBoostRef,
      cameraLabelRef,
    }),
    [],
  );

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#090c14] text-slate-100">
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
          cameraPreset={prefs.ui.cameraPreset}
          randomRoutes={randomRoutes}
          routeVariantLabel={routeVariantLabel}
          driverLevel={saveData.level}
          driverXp={saveData.xp}
          driverTitle={activeDriverTitle}
          credits={saveData.credits}
          trackMinimapData={trackMinimapData}
          bestLapRecord={saveData.trackRecords[selectedMapId]?.bestLapTime ?? null}
          onSelectMap={handleSelectMap}
          onSelectMode={handleSelectMode}
          onSelectLaps={handleSelectLaps}
          onSelectDifficulty={handleSelectDifficulty}
          onSelectTimeOfDay={handleSelectTimeOfDay}
          onSelectWeather={handleSelectWeather}
          onSelectCameraPreset={(preset) =>
            setPrefs((prev) => ({ ...prev, ui: { ...prev.ui, cameraPreset: preset } }))
          }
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
          selectedPaintFinish={selectedPaintFinish}
          selectedRimFinish={selectedRimFinish}
          selectedWheelStyle={selectedWheelStyle}
          selectedSpoilerStyle={selectedSpoilerStyle}
          selectedLiveryPattern={selectedLiveryPattern}
          selectedUnderglowColor={selectedUnderglowColor}
          selectedWindowTint={selectedWindowTint}
          selectedCaliperColor={selectedCaliperColor}
          selectedExhaustStyle={selectedExhaustStyle}
          upgrades={saveData.carConfigs[selectedCarId]?.upgrades ?? saveData.carConfigs.apex.upgrades}
          unlockedCars={saveData.unlockedCars}
          credits={saveData.credits}
          driverLevel={saveData.level}
          onSelectCar={handleSelectCar}
          onSelectColor={handleSelectColor}
          onSelectPaintFinish={handleSelectPaintFinish}
          onSelectRim={handleSelectRim}
          onSelectWheelStyle={handleSelectWheelStyle}
          onSelectSpoiler={handleSelectSpoiler}
          onSelectLivery={handleSelectLivery}
          onSelectUnderglow={handleSelectUnderglow}
          onSelectWindowTint={handleSelectWindowTint}
          onSelectCaliperColor={handleSelectCaliperColor}
          onSelectExhaustStyle={handleSelectExhaustStyle}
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
        showTelemetryBar={prefs.ui.showTelemetryBar}
        unitLabel={prefs.ui.unitSystem === 'kmh' ? 'KM/H' : 'MPH'}
        refs={hudRefs}
        onMute={handleMute}
        onPause={handlePause}
        onRestart={handleRestart}
        onCycleCamera={handleCycleCamera}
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
          cameraPresetLabel={CAMERA_LABELS[prefs.ui.cameraPreset]}
          onResume={handlePause}
          onRestart={handleRestart}
          onCycleCamera={handleCycleCamera}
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
          totalXp={saveData.xp}
          unitLabel={prefs.ui.unitSystem === 'kmh' ? 'KM/H' : 'MPH'}
          championship={championship}
          onStartReplay={handleStartReplay}
          onEnterPhoto={handleEnterPhoto}
          onOpenGarage={handleOpenGarage}
          onRestart={handleRestart}
          onNextRound={handleNextChampionshipRound}
          onExitToTitle={handleCloseGarage}
        />
      )}

      {showCareer && (
        <CareerModal
          save={saveData}
          onSelectTitle={handleSelectTitle}
          onClose={() => setShowCareer(false)}
        />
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
