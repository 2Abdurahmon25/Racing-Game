import React from 'react';
import {
  Camera,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { MinimapTrackData } from '../game/desertScene';
import { GamePhase, InputState } from '../game/raceLogic';
import { MapConfig } from '../game/maps';
import { BOOST_REARM_THRESHOLD } from '../game/physics/vehiclePhysics';
import { MinimapCanvas, MinimapHandle } from './MinimapCanvas';
import { MobileControls } from './MobileControls';
import { PerfOverlay } from './PerfOverlay';

export interface HudDomRefs {
  posValRef: React.RefObject<HTMLSpanElement | null>;
  posTotalRef: React.RefObject<HTMLSpanElement | null>;
  lapValRef: React.RefObject<HTMLSpanElement | null>;
  centerLapValRef: React.RefObject<HTMLSpanElement | null>;
  modeLabelRef: React.RefObject<HTMLSpanElement | null>;
  modePrimaryRef: React.RefObject<HTMLSpanElement | null>;
  modeDeltaRef: React.RefObject<HTMLSpanElement | null>;
  modeSecondaryRef: React.RefObject<HTMLSpanElement | null>;
  statusPillRef: React.RefObject<HTMLSpanElement | null>;
  leaderboardListRef: React.RefObject<HTMLDivElement | null>;
  progressFillRef: React.RefObject<HTMLDivElement | null>;
  progressArrowRef: React.RefObject<HTMLDivElement | null>;
  mphValRef: React.RefObject<HTMLSpanElement | null>;
  unitLabelRef: React.RefObject<HTMLSpanElement | null>;
  gearValRef: React.RefObject<HTMLSpanElement | null>;
  speedoClusterRef: React.RefObject<HTMLDivElement | null>;
  overdriveLabelRef: React.RefObject<HTMLDivElement | null>;
  boostFillRef: React.RefObject<HTMLDivElement | null>;
  boostPctRef: React.RefObject<HTMLSpanElement | null>;
  waterBadgeRef: React.RefObject<HTMLDivElement | null>;
  driftBadgeRef: React.RefObject<HTMLDivElement | null>;
  driftDegRef: React.RefObject<HTMLSpanElement | null>;
  waterOverlayRef: React.RefObject<HTMLDivElement | null>;
  countdownOverlayRef: React.RefObject<HTMLDivElement | null>;
  countdownTextRef: React.RefObject<HTMLSpanElement | null>;
  shortcutBadgeRef: React.RefObject<HTMLDivElement | null>;
  offTrackBadgeRef?: React.RefObject<HTMLDivElement | null>;
  wrongWayBadgeRef?: React.RefObject<HTMLDivElement | null>;
  stuntBadgeRef?: React.RefObject<HTMLDivElement | null>;
  minimapRef: React.RefObject<MinimapHandle | null>;
  perfTextRef: React.RefObject<HTMLDivElement | null>;
  shiftLedRefs: React.RefObject<Array<HTMLSpanElement | null>>;
  rpmLedRefs: React.RefObject<Array<HTMLSpanElement | null>>;
  telemetryAvgRef?: React.RefObject<HTMLSpanElement | null>;
  telemetryDriftRef?: React.RefObject<HTMLSpanElement | null>;
  telemetryBoostRef?: React.RefObject<HTMLSpanElement | null>;
  cameraLabelRef?: React.RefObject<HTMLSpanElement | null>;
  // Legacy optional refs kept for type compatibility if referenced
  driftScoreValRef?: React.RefObject<HTMLSpanElement | null>;
  driftMultValRef?: React.RefObject<HTMLSpanElement | null>;
  driftFillRef?: React.RefObject<HTMLDivElement | null>;
  needleRef?: React.RefObject<SVGGElement | null>;
  tachArcRef?: React.RefObject<SVGPathElement | null>;
  boostSegmentRefs?: React.RefObject<Array<HTMLSpanElement | null>>;
}

interface RaceHudProps {
  phase: GamePhase;
  activeMap: MapConfig;
  routeVariantLabel?: string;
  muted: boolean;
  trackMinimapData: MinimapTrackData | null;
  showMinimap: boolean;
  showPerfOverlay: boolean;
  showTelemetryBar?: boolean;
  unitLabel: 'MPH' | 'KM/H';
  refs: HudDomRefs;
  onMute: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onPause: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onRestart: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onCycleCamera?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onTouchInput: (partial: Partial<InputState>) => void;
}

const RPM_SEGMENTS = 32;

function getRpmSegmentColor(idx: number): string {
  const t = idx / (RPM_SEGMENTS - 1);
  if (t < 0.36) return '#22c55e'; // emerald green
  if (t < 0.56) return '#84cc16'; // lime
  if (t < 0.72) return '#eab308'; // yellow
  if (t < 0.86) return '#f97316'; // orange
  return '#ef4444'; // redline
}

export const RaceHud = React.memo(function RaceHud({
  phase,
  activeMap,
  routeVariantLabel,
  muted,
  trackMinimapData,
  showMinimap,
  showPerfOverlay,
  showTelemetryBar = true,
  unitLabel,
  refs,
  onMute,
  onPause,
  onRestart,
  onCycleCamera,
  onTouchInput,
}: RaceHudProps) {
  const visible = phase === 'playing' || phase === 'paused';
  const lockoutPct = Math.max(0, Math.min(100, BOOST_REARM_THRESHOLD));
  const mapLengthText = trackMinimapData?.totalLengthKm
    ? `${trackMinimapData.totalLengthKm.toFixed(2)} KM`
    : activeMap.lengthLabel;

  return (
    <>
      {/* Water lens droplet overlay */}
      <div
        ref={refs.waterOverlayRef}
        className="pointer-events-none fixed inset-0 z-10 transition-opacity duration-150"
        style={{
          opacity: 0,
          background:
            'radial-gradient(circle at 50% 50%, rgba(0,0,0,0) 54%, rgba(56,189,248,0.2) 86%, rgba(186,230,253,0.38) 100%)',
        }}
      >
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="h-full w-full opacity-60">
          <circle cx="8" cy="18" r="1.4" fill="#bae6fd" />
          <circle cx="14" cy="82" r="2.1" fill="#7dd3fc" />
          <circle cx="6" cy="54" r="1.1" fill="#e0f2fe" />
          <circle cx="91" cy="22" r="1.6" fill="#bae6fd" />
          <circle cx="87" cy="79" r="2.3" fill="#7dd3fc" />
          <circle cx="94" cy="60" r="1.2" fill="#e0f2fe" />
          <circle cx="24" cy="91" r="1.5" fill="#bae6fd" />
          <circle cx="76" cy="89" r="1.7" fill="#bae6fd" />
        </svg>
      </div>

      <div
        className={`pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-3 sm:p-4 ${
          visible ? 'visible' : 'hidden'
        }`}
      >
        {/* TOP ROW: Left (POS + 6-row Leaderboard) | Center (Wide Lap Timer + Sector Track Bar) | Right (Controls + Perf) */}
        <div className="relative flex items-start justify-between gap-2 sm:gap-4">
          {/* Top-Left Stack */}
          <div className="flex w-[224px] shrink-0 flex-col sm:w-[248px]">
            {/* Position Card with bold vertical orange accent stripe */}
            <div className="relative flex items-stretch overflow-hidden rounded-xl border border-white/15 bg-[#1b222e]/84 shadow-[0_10px_28px_rgba(0,0,0,0.45)] backdrop-blur-md">
              <div className="w-[4px] shrink-0 bg-[#f97316]" />
              <div className="flex flex-1 items-center justify-between gap-2.5 px-3 py-2">
                <div className="flex flex-col">
                  <span className="text-[10px] leading-none font-bold tracking-[0.16em] text-slate-300/90 uppercase">
                    POS
                  </span>
                  <div className="mt-1 flex items-baseline gap-1 font-display leading-none">
                    <span
                      ref={refs.posValRef}
                      data-testid="hud-position"
                      className="text-3xl font-extrabold text-white sm:text-[34px]"
                    >
                      6
                    </span>
                    <span
                      ref={refs.posTotalRef}
                      className="text-lg font-bold text-slate-400"
                    >
                      / 6
                    </span>
                  </div>
                </div>
                <div className="h-9 w-px bg-white/14" />
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <div className="flex items-center gap-1.5 text-[11px] leading-none font-bold tracking-wider uppercase">
                    <span className="text-slate-400">LAP</span>
                    <span ref={refs.lapValRef} data-testid="hud-lap" className="font-display text-white">
                      1/1
                    </span>
                  </div>
                  <span
                    ref={refs.statusPillRef}
                    className="truncate text-[10px] leading-none font-semibold tracking-[0.1em] text-slate-300 uppercase"
                  >
                    IN PROGRESS
                  </span>
                </div>
              </div>
            </div>

            {/* Full 6-Row Live Vertical Leaderboard */}
            <div
              ref={refs.leaderboardListRef}
              data-testid="hud-leaderboard"
              className="mt-1.5 hidden flex-col overflow-hidden rounded-lg border border-white/10 bg-[#141923]/64 py-1 shadow-[0_8px_22px_rgba(0,0,0,0.34)] backdrop-blur-sm sm:flex"
            >
              {/* Populated live via DOM updates in App.tsx */}
            </div>

            {/* Active drift chip */}
            <div
              ref={refs.driftBadgeRef}
              className="mt-1.5 flex w-fit items-baseline gap-1.5 rounded-md border border-orange-400/40 bg-[#1b222e]/85 px-2.5 py-1 text-xs font-bold tracking-wider text-orange-300 uppercase transition-opacity duration-100"
              style={{ opacity: 0 }}
            >
              <span>Drift</span>
              <span ref={refs.driftDegRef} className="font-display text-sm font-extrabold text-white">
                0°
              </span>
            </div>
          </div>

          {/* Top-Center: Wide Lap Timer Card + Track Progress Bar */}
          <div className="pointer-events-none absolute top-0 left-1/2 hidden -translate-x-1/2 flex-col items-center sm:flex">
            <div className="flex w-[320px] flex-col items-center rounded-xl border border-white/16 bg-[#1b222e]/84 px-5 pt-2 pb-2.5 shadow-[0_12px_34px_rgba(0,0,0,0.46)] backdrop-blur-md lg:w-[404px]">
              <div className="relative flex items-baseline justify-center">
                <span
                  ref={refs.modePrimaryRef}
                  data-testid="hud-mode-primary"
                  className="font-display text-[36px] leading-none font-extrabold tracking-tight text-white tabular-nums lg:text-[42px]"
                >
                  0:00.000
                </span>
                <span
                  ref={refs.modeDeltaRef}
                  className="font-display absolute top-1/2 left-full ml-2.5 -translate-y-1/2 whitespace-nowrap text-base font-bold text-orange-400 tabular-nums"
                  style={{ opacity: 0 }}
                >
                  +0.00s
                </span>
              </div>

              <div className="mt-1 flex flex-wrap items-center justify-center gap-1.5 text-xs font-bold tracking-[0.08em] text-slate-300/90 uppercase">
                <span ref={refs.modeLabelRef} className="text-amber-300">LAP TIME</span>
                <span className="text-white/35">·</span>
                <span>{activeMap.name}</span>
                {routeVariantLabel && (
                  <>
                    <span className="text-white/35">·</span>
                    <span>{routeVariantLabel}</span>
                  </>
                )}
                <span className="text-white/35">·</span>
                <span>
                  LAP <span ref={refs.centerLapValRef} className="text-white">1/1</span>
                </span>
              </div>
              <span
                ref={refs.modeSecondaryRef}
                className="font-display mt-0.5 text-xs font-semibold tracking-wider text-cyan-200 uppercase empty:hidden"
              />

              {/* Embedded Sector Progress Track Bar with Orange Arrowhead */}
              <div className="relative mt-2.5 h-3 w-full">
                {/* Base horizontal line */}
                <div className="absolute top-1/2 right-0 left-0 h-[2px] -translate-y-1/2 rounded-full bg-white/25" />
                {/* Active orange trail */}
                <div
                  ref={refs.progressFillRef}
                  className="absolute top-1/2 left-0 h-[2px] w-full origin-left -translate-y-1/2 rounded-full bg-gradient-to-r from-orange-500/40 to-orange-400"
                  style={{ transform: 'scaleX(0)' }}
                />
                {/* Start / Sector 1 / Sector 2 / Finish ticks */}
                {[0, 33.3, 66.6, 100].map((pct) => (
                  <span
                    key={pct}
                    className="absolute top-1/2 h-2 w-[2px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/55"
                    style={{ left: `${pct}%` }}
                  />
                ))}
                {/* Moving Orange Triangle Progress Marker */}
                <div
                  ref={refs.progressArrowRef}
                  className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 transition-transform duration-75"
                  style={{ left: '0%' }}
                >
                  <svg viewBox="0 0 14 12" className="h-3.5 w-3.5 drop-shadow-[0_0_6px_rgba(249,115,22,0.8)]">
                    <polygon points="1,1 13,6 1,11" fill="#f97316" stroke="#ffffff" strokeWidth="1.2" />
                  </svg>
                </div>
              </div>
            </div>

            {/* Contextual floating alerts */}
            <div className="mt-1.5 flex flex-col items-center gap-1">
              <div
                ref={refs.wrongWayBadgeRef}
                role="alert"
                className="rounded-md border border-rose-400/70 bg-rose-950/90 px-3.5 py-1 whitespace-nowrap text-xs font-extrabold tracking-[0.16em] text-rose-200 uppercase transition-opacity duration-150"
                style={{ opacity: 0, visibility: 'hidden' }}
              >
                Wrong Way
              </div>
              <div
                ref={refs.offTrackBadgeRef}
                className="rounded-md border border-amber-400/60 bg-amber-950/90 px-3 py-0.5 whitespace-nowrap text-xs font-bold tracking-[0.14em] text-amber-200 uppercase transition-opacity duration-150"
                style={{ opacity: 0, visibility: 'hidden' }}
              >
                Off Track
              </div>
              <div
                ref={refs.waterBadgeRef}
                className="rounded-md border border-cyan-300/40 bg-[#0d1926]/85 px-3 py-0.5 whitespace-nowrap text-xs font-bold tracking-[0.16em] text-cyan-200 uppercase transition-opacity duration-150"
                style={{ opacity: 0, visibility: 'hidden' }}
              >
                Hydroplane Surge
              </div>
              <div
                ref={refs.shortcutBadgeRef}
                className="rounded-md border border-orange-300/45 bg-[#20140d]/85 px-3 py-0.5 whitespace-nowrap text-xs font-bold tracking-[0.16em] text-orange-300 uppercase transition-opacity duration-150"
                style={{ opacity: 0, visibility: 'hidden' }}
              >
                Shortcut Line
              </div>
              <div
                ref={refs.stuntBadgeRef}
                data-testid="stunt-speed-badge"
                className="rounded-md border border-amber-400/70 bg-amber-950/90 px-3.5 py-0.5 whitespace-nowrap text-xs font-extrabold tracking-[0.15em] text-amber-200 uppercase transition-opacity duration-150"
                style={{ opacity: 0, visibility: 'hidden' }}
              >
                Boost For Stunt
              </div>
            </div>
          </div>

          {/* Top-Right: Sleek Action Buttons + Optional Perf Telemetry */}
          <div className="flex shrink-0 flex-col items-end gap-1.5">
            {phase === 'playing' && (
              <div className="pointer-events-auto flex items-center gap-1.5">
                {onCycleCamera && (
                  <button
                    type="button"
                    tabIndex={-1}
                    data-testid="hud-camera-btn"
                    onClick={onCycleCamera}
                    aria-label="Cycle camera angle"
                    className="flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-white/15 bg-[#1b222e]/84 px-3 text-[11px] font-bold tracking-wider text-white uppercase shadow-[0_6px_18px_rgba(0,0,0,0.38)] backdrop-blur-md transition hover:border-white/30 hover:bg-[#263042]/92"
                  >
                    <Camera className="h-3.5 w-3.5 text-slate-200" />
                    <span ref={refs.cameraLabelRef}>Chase</span>
                  </button>
                )}
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={onMute}
                  aria-label={muted ? 'Unmute audio' : 'Mute audio'}
                  className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-white/15 bg-[#1b222e]/84 text-white shadow-[0_6px_18px_rgba(0,0,0,0.38)] backdrop-blur-md transition hover:border-white/30 hover:bg-[#263042]/92"
                >
                  {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={onPause}
                  aria-label="Pause race"
                  className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-white/15 bg-[#1b222e]/84 text-white shadow-[0_6px_18px_rgba(0,0,0,0.38)] backdrop-blur-md transition hover:border-white/30 hover:bg-[#263042]/92"
                >
                  <Pause className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={onRestart}
                  aria-label="Restart race"
                  className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-white/15 bg-[#1b222e]/84 text-white shadow-[0_6px_18px_rgba(0,0,0,0.38)] backdrop-blur-md transition hover:border-white/30 hover:bg-[#263042]/92"
                >
                  <RotateCcw className="h-4 w-4" />
                </button>
              </div>
            )}

            {showPerfOverlay && (
              <PerfOverlay visible={showPerfOverlay} textRef={refs.perfTextRef} />
            )}
          </div>
        </div>

        {/* BOTTOM ROW: Left (Borderless Minimap) | Center (Single-Line Telemetry) | Right (Curved Linear RPM + Speed + Orange Gear Box + Nitro // N2O) */}
        <div className="flex flex-col gap-2">
          <div className="relative flex items-end justify-between gap-2 sm:gap-3">
            {/* Bottom-Left: Borderless Floating Circuit Minimap */}
            <div className="shrink-0">
              {showMinimap ? (
                <MinimapCanvas
                  trackData={trackMinimapData}
                  mapName={activeMap.name}
                  lengthLabel={mapLengthText}
                  visible={showMinimap}
                  refHandle={refs.minimapRef}
                />
              ) : (
                <div />
              )}
            </div>

            {/* Bottom-Center: Sleek Single-Line Telemetry Bar */}
            {showTelemetryBar && phase === 'playing' && (
              <div className="pointer-events-none hidden items-center gap-3.5 rounded-lg border border-white/14 bg-[#141a24]/82 px-4 py-1.5 shadow-[0_10px_28px_rgba(0,0,0,0.45)] backdrop-blur-md md:flex lg:absolute lg:bottom-0 lg:left-1/2 lg:-translate-x-1/2">
                <div className="font-display text-[11px] font-bold tracking-[0.06em] whitespace-nowrap text-slate-300 uppercase">
                  AVG SPEED:{' '}
                  <span className="text-white">
                    <span ref={refs.telemetryAvgRef}>0</span> {unitLabel}
                  </span>
                </div>
                <span className="h-3.5 w-px bg-white/16" />
                <div className="font-display text-[11px] font-bold tracking-[0.06em] whitespace-nowrap text-slate-300 uppercase">
                  DRIFT ANGLE:{' '}
                  <span className="text-orange-400">
                    <span ref={refs.telemetryDriftRef}>0</span>°
                  </span>
                </div>
                <span className="h-3.5 w-px bg-white/16" />
                <div className="font-display text-[11px] font-bold tracking-[0.06em] whitespace-nowrap text-slate-300 uppercase">
                  BOOST:{' '}
                  <span className="text-white normal-case">
                    <span ref={refs.telemetryBoostRef}>0.0</span>s
                  </span>
                </div>
              </div>
            )}

            {/* Bottom-Right: Curved Linear LED RPM + Big Speed + Orange Gear Box + Nitro // N2O */}
            <div
              ref={refs.speedoClusterRef}
              className="relative flex w-[238px] shrink-0 flex-col items-end transition-transform duration-75 sm:w-[276px]"
            >
              {/* Hidden compatibility anchors */}
              <div className="sr-only" aria-hidden="true">
                {[0, 1, 2, 3, 4, 5, 6, 7].map((idx) => (
                  <span
                    key={idx}
                    ref={(el) => {
                      refs.shiftLedRefs.current[idx] = el;
                    }}
                  />
                ))}
              </div>

              {/* Curved Rising RPM Scale Numerals 0..7 */}
              <div className="relative mb-0.5 flex h-4 w-full items-end justify-between px-0.5 font-display text-[11px] font-bold text-slate-100/90">
                {[0, 1, 2, 3, 4, 5, 6, 7].map((n) => {
                  const archLift = Math.round(Math.pow(n / 7, 1.35) * 14);
                  return (
                    <span
                      key={n}
                      className="hud-shadow leading-none"
                      style={{ transform: `translateY(-${archLift}px)` }}
                    >
                      {n}
                    </span>
                  );
                })}
              </div>

              {/* Curved Rising 32-Segment LED RPM Bar (Green -> Yellow -> Orange -> Red) */}
              <div className="flex h-7 w-full items-end gap-[2.5px]">
                {Array.from({ length: RPM_SEGMENTS }, (_, idx) => {
                  const frac = idx / (RPM_SEGMENTS - 1);
                  const archLift = Math.pow(frac, 1.35) * 14;
                  const segH = 11 + frac * 5;
                  const col = getRpmSegmentColor(idx);
                  return (
                    <span
                      key={idx}
                      ref={(el) => {
                        refs.rpmLedRefs.current[idx] = el;
                      }}
                      className="flex-1 -skew-x-[12deg] rounded-[1.5px] transition-opacity duration-75"
                      style={{
                        height: `${segH.toFixed(1)}px`,
                        marginBottom: `${archLift.toFixed(1)}px`,
                        backgroundColor: col,
                        opacity: 0.2,
                      }}
                    />
                  );
                })}
              </div>

              <div className="mt-0.5 pr-0.5 font-display text-xs font-bold tracking-[0.1em] text-slate-300/85 uppercase">
                RPM x1000
              </div>

              {/* Digital Speed Readout + Solid Orange Square Gear Box */}
              <div className="mt-1 flex items-end justify-end gap-3.5">
                <div className="flex flex-col items-end">
                  <div
                    ref={refs.overdriveLabelRef}
                    className="overdrive-glow font-display mb-0.5 text-xs font-extrabold tracking-[0.14em] text-cyan-300 uppercase transition-opacity duration-75"
                    style={{ opacity: 0 }}
                  >
                    Nitro
                  </div>
                  <div className="flex flex-col items-center">
                    <span
                      ref={refs.mphValRef}
                      data-testid="hud-speed"
                      className="hud-shadow font-display text-[54px] leading-[0.86] font-extrabold tracking-tight text-white sm:text-[62px]"
                    >
                      0
                    </span>
                    <span
                      ref={refs.unitLabelRef}
                      data-testid="hud-speed-unit"
                      className="hud-shadow mt-1 text-[10px] font-bold tracking-[0.16em] text-slate-200 uppercase"
                    >
                      {unitLabel}
                    </span>
                  </div>
                </div>

                {/* Solid Glowing Orange Square Gear Badge */}
                <div className="mb-1 flex h-[54px] w-[50px] items-center justify-center rounded-lg bg-gradient-to-b from-[#f97316] to-[#ea580c] shadow-[0_0_20px_rgba(249,115,22,0.45),inset_0_1px_0_rgba(255,255,255,0.3)] sm:h-[60px] sm:w-[56px]">
                  <span
                    ref={refs.gearValRef}
                    className="font-display text-4xl leading-none font-extrabold text-white sm:text-[42px]"
                  >
                    1
                  </span>
                </div>
              </div>

              {/* NITRO Orange-to-Cyan Gradient Bar */}
              <div className="mt-2.5 flex w-full flex-col gap-1">
                <div className="flex items-center justify-between font-display text-xs font-bold tracking-[0.1em] uppercase">
                  <span className="hud-shadow text-slate-100">NITRO · N₂O</span>
                  <span ref={refs.boostPctRef} className="hud-shadow text-cyan-300 tabular-nums">
                    100%
                  </span>
                </div>
                <div className="relative h-2 w-full overflow-hidden rounded-full border border-white/15 bg-black/55">
                  <div
                    ref={refs.boostFillRef}
                    className="h-full w-full origin-left rounded-full bg-gradient-to-r from-[#f97316] via-[#fb923c] to-[#22d3ee]"
                    style={{ transform: 'scaleX(1)' }}
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute top-0 bottom-0 w-px bg-white/65"
                    style={{ left: `${lockoutPct}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          {phase === 'playing' && <MobileControls onTouchInput={onTouchInput} />}
        </div>
      </div>

      {/* Centered 3-2-1-GO countdown */}
      <div
        ref={refs.countdownOverlayRef}
        aria-live="assertive"
        className="pointer-events-none fixed inset-0 z-15 flex flex-col items-center justify-center"
        style={{ display: 'none' }}
      >
        <span
          ref={refs.countdownTextRef}
          className="font-display hud-shadow text-8xl font-extrabold tracking-tight text-amber-400 sm:text-9xl"
        >
          3
        </span>
        <span className="hud-shadow mt-2 text-xs font-semibold tracking-[0.22em] text-slate-200 uppercase">
          Hold Throttle · Space To Skip
        </span>
      </div>
    </>
  );
});
