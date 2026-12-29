import React from 'react';
import {
  Camera,
  Clock,
  Flag,
  Pause,
  RotateCcw,
  Timer,
  Trophy,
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
  lapValRef: React.RefObject<HTMLSpanElement | null>;
  centerLapValRef: React.RefObject<HTMLSpanElement | null>;
  modeLabelRef: React.RefObject<HTMLSpanElement | null>;
  modePrimaryRef: React.RefObject<HTMLSpanElement | null>;
  modeSecondaryRef: React.RefObject<HTMLSpanElement | null>;
  statusPillRef: React.RefObject<HTMLDivElement | null>;
  leaderboardRowRef: React.RefObject<HTMLDivElement | null>;
  driftScoreValRef: React.RefObject<HTMLSpanElement | null>;
  driftMultValRef: React.RefObject<HTMLSpanElement | null>;
  driftFillRef: React.RefObject<HTMLDivElement | null>;
  mphValRef: React.RefObject<HTMLSpanElement | null>;
  unitLabelRef: React.RefObject<HTMLSpanElement | null>;
  gearValRef: React.RefObject<HTMLSpanElement | null>;
  needleRef: React.RefObject<SVGGElement | null>;
  tachArcRef: React.RefObject<SVGPathElement | null>;
  speedoClusterRef: React.RefObject<HTMLDivElement | null>;
  overdriveLabelRef: React.RefObject<HTMLDivElement | null>;
  boostFillRef: React.RefObject<HTMLDivElement | null>;
  boostSegmentRefs: React.RefObject<Array<HTMLSpanElement | null>>;
  progressFillRef: React.RefObject<HTMLDivElement | null>;
  waterBadgeRef: React.RefObject<HTMLDivElement | null>;
  driftBadgeRef: React.RefObject<HTMLDivElement | null>;
  driftDegRef: React.RefObject<HTMLSpanElement | null>;
  waterOverlayRef: React.RefObject<HTMLDivElement | null>;
  countdownOverlayRef: React.RefObject<HTMLDivElement | null>;
  countdownTextRef: React.RefObject<HTMLSpanElement | null>;
  shortcutBadgeRef: React.RefObject<HTMLDivElement | null>;
  minimapRef: React.RefObject<MinimapHandle | null>;
  perfTextRef: React.RefObject<HTMLDivElement | null>;
  shiftLedRefs: React.RefObject<Array<HTMLSpanElement | null>>;
  telemetryAvgRef?: React.RefObject<HTMLSpanElement | null>;
  telemetryDriftRef?: React.RefObject<HTMLSpanElement | null>;
  telemetryBoostRef?: React.RefObject<HTMLSpanElement | null>;
  cameraLabelRef?: React.RefObject<HTMLSpanElement | null>;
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

const DIAL_CX = 100;
const DIAL_CY = 100;
const DIAL_R = 86;
const DIAL_START_DEG = -126;
const DIAL_SPAN_DEG = 252;
const DIAL_MAX_RPM = 7;

function polar(cx: number, cy: number, r: number, deg: number): { x: number; y: number } {
  const rad = ((deg - 90) * Math.PI) / 180;
  return { x: cx + Math.cos(rad) * r, y: cy + Math.sin(rad) * r };
}

function describeArc(cx: number, cy: number, r: number, startDeg: number, endDeg: number): string {
  const start = polar(cx, cy, r, startDeg);
  const end = polar(cx, cy, r, endDeg);
  const largeArc = Math.abs(endDeg - startDeg) > 180 ? 1 : 0;
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

const TACH_BG_PATH = describeArc(DIAL_CX, DIAL_CY, DIAL_R, DIAL_START_DEG, DIAL_START_DEG + DIAL_SPAN_DEG);
const TACH_RED_PATH = describeArc(
  DIAL_CX,
  DIAL_CY,
  DIAL_R,
  DIAL_START_DEG + (5.5 / DIAL_MAX_RPM) * DIAL_SPAN_DEG,
  DIAL_START_DEG + DIAL_SPAN_DEG,
);
const TACH_ARC_LENGTH = (2 * Math.PI * DIAL_R * DIAL_SPAN_DEG) / 360;

// 8-segment nitro bar colors: cyan -> sky -> amber -> orange
const NITRO_SEGMENT_COLORS = [
  '#22d3ee',
  '#22d3ee',
  '#38bdf8',
  '#38bdf8',
  '#60a5fa',
  '#f59e0b',
  '#fb923c',
  '#f97316',
];

export function RaceHud({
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
        {/* TOP ROW: Left (POS + Leaderboard) | Center (Lap Timer Capsule + Status Pill) | Right (Controls) */}
        <div className="relative flex items-start justify-between gap-2 sm:gap-4">
          {/* Top-Left: Position Card + Live Leaderboard */}
          <div className="flex min-w-[224px] flex-col gap-1.5">
            <div className="relative overflow-hidden rounded-xl border border-white/16 bg-[#18202c]/82 px-3.5 py-2.5 shadow-[0_10px_28px_rgba(0,0,0,0.42)] backdrop-blur-md">
              <div className="flex items-start justify-between gap-4">
                <div className="flex flex-col">
                  <span className="text-[10px] leading-none font-bold tracking-[0.16em] text-slate-300/90 uppercase">
                    POS
                  </span>
                  <div className="mt-1 flex items-end gap-3">
                    <span
                      ref={refs.posValRef}
                      data-testid="hud-position"
                      className="font-display text-3xl leading-[0.9] font-extrabold tracking-tight text-white sm:text-[42px]"
                    >
                      6/6
                    </span>
                    <div className="flex items-center gap-1 pb-0.5 text-[11px] font-semibold tracking-wider text-slate-200 uppercase">
                      <Clock className="h-3.5 w-3.5 text-slate-300/90" />
                      <span ref={refs.lapValRef} data-testid="hud-lap" className="font-display whitespace-nowrap">
                        LAP 1/1
                      </span>
                    </div>
                  </div>
                </div>
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-amber-400/12">
                  <Trophy className="h-5 w-5 text-amber-400 drop-shadow-[0_0_8px_rgba(245,158,11,0.5)]" />
                </div>
              </div>

              <div className="mt-2 border-t border-white/12 pt-1.5">
                <span className="block max-w-[205px] truncate text-[9.5px] font-semibold tracking-[0.11em] text-slate-200/85 uppercase sm:max-w-[240px]">
                  {activeMap.name}
                  {routeVariantLabel ? ` · ${routeVariantLabel}` : ''}
                </span>
              </div>

              {/* Subtle bottom lap progress hairline */}
              <div className="absolute right-0 bottom-0 left-0 h-[2px] bg-white/10">
                <div
                  ref={refs.progressFillRef}
                  className="h-full w-full origin-left bg-amber-400"
                  style={{ transform: 'scaleX(0)' }}
                />
              </div>
            </div>

            {/* Live Leaderboard Card */}
            <div className="hidden rounded-xl border border-white/14 bg-[#18202c]/78 px-3 py-1.5 shadow-[0_8px_22px_rgba(0,0,0,0.36)] backdrop-blur-md sm:block">
              <div className="text-[8.5px] font-bold tracking-[0.18em] text-slate-300/80 uppercase">
                LIVE · LEADERBOARD
              </div>
              <div
                ref={refs.leaderboardRowRef}
                data-testid="hud-leaderboard"
                className="font-display mt-0.5 flex items-center gap-1.5 text-[11px] font-semibold whitespace-nowrap text-slate-200"
              >
                <span className="text-slate-300">1st</span>
                <span className="font-bold text-white">#42</span>
                <span className="text-white/25">|</span>
                <span className="text-slate-300">2nd</span>
                <span className="font-bold text-white">#18</span>
                <span className="text-white/35">…</span>
                <span className="text-slate-300">6th</span>
                <span className="font-bold text-amber-400">YOU</span>
              </div>
            </div>

            {/* Compact active drift degree chip kept hidden unless drifting sharply */}
            <div
              ref={refs.driftBadgeRef}
              className="flex w-fit items-baseline gap-1.5 rounded-lg border border-amber-400/35 bg-[#18202c]/78 px-2.5 py-0.5 text-[10px] font-bold tracking-wider text-amber-300 uppercase transition-opacity duration-100"
              style={{ opacity: 0 }}
            >
              <span>Drift</span>
              <span ref={refs.driftDegRef} className="font-display text-xs font-extrabold text-white">
                0°
              </span>
            </div>
          </div>

          {/* Top-Center: 3-Segment Lap Timer Capsule + Status Sub-Pill */}
          <div className="pointer-events-none absolute top-0 left-1/2 hidden -translate-x-1/2 flex-col items-center md:flex">
            <div className="flex items-stretch overflow-hidden rounded-xl border border-white/18 bg-[#18202c]/84 shadow-[0_12px_32px_rgba(0,0,0,0.45)] backdrop-blur-md">
              {/* Left wing: LAP TIME */}
              <div className="flex items-center gap-1.5 border-r border-white/12 px-3.5 py-2 text-[10.5px] font-bold tracking-[0.14em] text-slate-200 uppercase">
                <Timer className="h-3.5 w-3.5 text-slate-300" />
                <span ref={refs.modeLabelRef}>LAP TIME</span>
              </div>

              {/* Center raised gold timer */}
              <div className="flex flex-col items-center justify-center bg-[#0f141d]/75 px-5 py-1">
                <span
                  ref={refs.modePrimaryRef}
                  data-testid="hud-mode-primary"
                  className="font-display text-3xl leading-none font-extrabold tracking-tight text-amber-400 drop-shadow-[0_0_12px_rgba(245,158,11,0.3)]"
                >
                  0:00.0
                </span>
                <span
                  ref={refs.modeSecondaryRef}
                  className="text-[9px] leading-tight font-bold tracking-widest text-slate-300/85 uppercase"
                />
              </div>

              {/* Right wing: LAP 1/1 */}
              <div className="flex items-center gap-1.5 border-l border-white/12 px-3.5 py-2 text-[10.5px] font-bold tracking-[0.14em] text-slate-200 uppercase">
                <Flag className="h-3.5 w-3.5 text-slate-300" />
                <span className="text-slate-300">LAP</span>
                <span ref={refs.centerLapValRef} className="font-display font-extrabold text-white">
                  1/1
                </span>
              </div>
            </div>

            {/* Sub-pill directly below timer */}
            <div
              ref={refs.statusPillRef}
              className="mt-1.5 rounded-md border border-white/14 bg-[#141922]/85 px-3 py-0.5 font-display text-[10px] font-bold tracking-[0.16em] text-slate-100 uppercase shadow-[0_6px_16px_rgba(0,0,0,0.4)] backdrop-blur-sm"
            >
              RACE START · LAP 1
            </div>

            {/* Floating contextual alerts (water / shortcut) */}
            <div className="mt-1 flex flex-col items-center gap-1">
              <div
                ref={refs.waterBadgeRef}
                className="rounded-full border border-cyan-300/40 bg-[#0d1926]/85 px-3 py-0.5 whitespace-nowrap text-[10px] font-bold tracking-[0.16em] text-cyan-200 uppercase transition-opacity duration-150"
                style={{ opacity: 0, visibility: 'hidden' }}
              >
                Hydroplane Surge
              </div>
              <div
                ref={refs.shortcutBadgeRef}
                className="rounded-full border border-amber-300/45 bg-[#20190d]/85 px-3 py-0.5 whitespace-nowrap text-[10px] font-bold tracking-[0.16em] text-amber-300 uppercase transition-opacity duration-150"
                style={{ opacity: 0, visibility: 'hidden' }}
              >
                Shortcut Line
              </div>
            </div>
          </div>

          {/* Top-Right: Compact Action Buttons Cluster */}
          <div className="flex shrink-0 flex-col items-end gap-2">
            {phase === 'playing' && (
              <div className="pointer-events-auto flex items-center gap-1.5">
                {onCycleCamera && (
                  <button
                    type="button"
                    tabIndex={-1}
                    data-testid="hud-camera-btn"
                    onClick={onCycleCamera}
                    aria-label="Cycle camera angle"
                    className="flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-white/16 bg-[#18202c]/82 px-2.5 text-[10.5px] font-bold tracking-wider text-slate-100 uppercase shadow-[0_6px_18px_rgba(0,0,0,0.38)] backdrop-blur-md transition hover:border-white/30 hover:bg-[#232e40]/90"
                  >
                    <Camera className="h-3.5 w-3.5 text-cyan-300" />
                    <span ref={refs.cameraLabelRef}>Chase</span>
                  </button>
                )}
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={onMute}
                  aria-label={muted ? 'Unmute audio' : 'Mute audio'}
                  className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-white/16 bg-[#18202c]/82 text-slate-100 shadow-[0_6px_18px_rgba(0,0,0,0.38)] backdrop-blur-md transition hover:border-white/30 hover:bg-[#232e40]/90"
                >
                  {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={onPause}
                  aria-label="Pause race"
                  className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-white/16 bg-[#18202c]/82 text-slate-100 shadow-[0_6px_18px_rgba(0,0,0,0.38)] backdrop-blur-md transition hover:border-white/30 hover:bg-[#232e40]/90"
                >
                  <Pause className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={onRestart}
                  aria-label="Restart race"
                  className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-white/16 bg-[#18202c]/82 text-slate-100 shadow-[0_6px_18px_rgba(0,0,0,0.38)] backdrop-blur-md transition hover:border-white/30 hover:bg-[#232e40]/90"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {showPerfOverlay && (
              <PerfOverlay visible={showPerfOverlay} textRef={refs.perfTextRef} />
            )}
          </div>
        </div>

        {/* BOTTOM ROW: Left (Minimap) | Center (Drift Score Bar) | Right (Telemetry + Tachometer & Segmented Nitro) */}
        <div className="flex flex-col gap-2">
          <div className="relative flex items-end justify-between gap-2 sm:gap-3">
            {/* Bottom-Left: Grid Minimap */}
            <div className="shrink-0">
              {showMinimap ? (
                <MinimapCanvas
                  trackData={trackMinimapData}
                  mapName={activeMap.name}
                  visible={showMinimap}
                  refHandle={refs.minimapRef}
                />
              ) : (
                <div />
              )}
            </div>

            {/* Bottom-Center: Drift Score & Multiplier Bar (true screen-centered) */}
            {phase === 'playing' && (
              <div className="pointer-events-none hidden w-full max-w-[280px] flex-col rounded-xl border border-white/14 bg-[#141a24]/84 px-3.5 py-2 shadow-[0_10px_28px_rgba(0,0,0,0.45)] backdrop-blur-md lg:absolute lg:bottom-0.5 lg:left-1/2 lg:flex lg:-translate-x-1/2">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-display text-[11px] font-bold tracking-[0.08em] text-slate-300 uppercase">
                    DRIFT SCORE:{' '}
                    <span ref={refs.driftScoreValRef} className="text-white">
                      0 PTS
                    </span>
                  </div>
                  <span
                    ref={refs.driftMultValRef}
                    className="font-display rounded-md border border-amber-400/55 bg-amber-400/12 px-1.5 py-0.5 text-[10px] leading-none font-extrabold text-amber-300"
                  >
                    x1.0
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    ref={refs.driftFillRef}
                    className="h-full w-full origin-left rounded-full bg-gradient-to-r from-cyan-400 via-amber-400 to-orange-500 transition-transform duration-75"
                    style={{ transform: 'scaleX(0)' }}
                  />
                </div>
              </div>
            )}

            {/* Bottom-Right: Telemetry Card + Circular Analog Tachometer + Segmented Nitro */}
            <div className="flex shrink-0 items-end gap-2.5 sm:gap-3">
              {/* Telemetry Strip */}
              {showTelemetryBar && phase === 'playing' && (
                <div className="mb-0.5 hidden items-center gap-3 rounded-xl border border-white/14 bg-[#141a24]/82 px-3.5 py-2 shadow-[0_10px_26px_rgba(0,0,0,0.42)] backdrop-blur-md sm:flex">
                  <div className="text-center">
                    <div className="text-[8.5px] font-bold tracking-[0.12em] text-slate-400 uppercase">
                      AVG
                    </div>
                    <div className="font-display mt-0.5 text-xs leading-none font-bold whitespace-nowrap text-white">
                      <span ref={refs.telemetryAvgRef}>0</span> {unitLabel}
                    </div>
                  </div>
                  <div className="h-6 w-px bg-white/12" />
                  <div className="text-center">
                    <div className="text-[8.5px] font-bold tracking-[0.12em] text-slate-400 uppercase">
                      PEAK DRIFT
                    </div>
                    <div className="font-display mt-0.5 text-xs leading-none font-bold text-amber-400">
                      <span ref={refs.telemetryDriftRef}>0</span>°
                    </div>
                  </div>
                  <div className="h-6 w-px bg-white/12" />
                  <div className="text-center">
                    <div className="text-[8.5px] font-bold tracking-[0.12em] text-slate-400 uppercase">
                      BOOST
                    </div>
                    <div className="font-display mt-0.5 text-xs leading-none font-bold text-white">
                      <span ref={refs.telemetryBoostRef}>0.0</span>s
                    </div>
                  </div>
                </div>
              )}

              {/* Circular Analog Tachometer + Segmented NITRO [N2O] Bar */}
              <div
                ref={refs.speedoClusterRef}
                className="relative flex w-[188px] flex-col items-center transition-transform duration-75 sm:w-[216px]"
              >
                {/* Hidden shift LED anchors retained for compatibility */}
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

                {/* Dial Container (true square circle aspect) */}
                <div className="relative h-[184px] w-[184px] sm:h-[208px] sm:w-[208px]">
                  <svg viewBox="0 0 200 200" className="h-full w-full overflow-visible">
                    <defs>
                      <radialGradient id="sdTachBg" cx="50%" cy="54%" r="50%">
                        <stop offset="0%" stopColor="#141a24" stopOpacity="0.88" />
                        <stop offset="76%" stopColor="#0f141d" stopOpacity="0.72" />
                        <stop offset="100%" stopColor="#0b0f17" stopOpacity="0.0" />
                      </radialGradient>
                      <linearGradient id="sdTachArcGrad" x1="0%" y1="100%" x2="100%" y2="0%">
                        <stop offset="0%" stopColor="#f59e0b" />
                        <stop offset="70%" stopColor="#fb923c" />
                        <stop offset="100%" stopColor="#ef4444" />
                      </linearGradient>
                      <filter id="sdGlow" x="-25%" y="-25%" width="150%" height="150%">
                        <feGaussianBlur stdDeviation="2.6" result="blur" />
                        <feMerge>
                          <feMergeNode in="blur" />
                          <feMergeNode in="SourceGraphic" />
                        </feMerge>
                      </filter>
                    </defs>

                    {/* Dark radial backing */}
                    <circle cx={DIAL_CX} cy={DIAL_CY} r="94" fill="url(#sdTachBg)" />

                    {/* Outer ambient thin border ring */}
                    <path
                      d={describeArc(DIAL_CX, DIAL_CY, 91, DIAL_START_DEG, DIAL_START_DEG + DIAL_SPAN_DEG)}
                      fill="none"
                      stroke="rgba(255,255,255,0.16)"
                      strokeWidth="1.2"
                    />

                    {/* Base track arc */}
                    <path
                      d={TACH_BG_PATH}
                      fill="none"
                      stroke="rgba(255,255,255,0.18)"
                      strokeWidth="5.5"
                      strokeLinecap="round"
                    />

                    {/* Redline segment (5.5 - 7) */}
                    <path
                      d={TACH_RED_PATH}
                      fill="none"
                      stroke="rgba(239,68,68,0.65)"
                      strokeWidth="5.5"
                      strokeLinecap="round"
                    />

                    {/* Active glowing amber-orange RPM arc */}
                    <path
                      ref={refs.tachArcRef}
                      d={TACH_BG_PATH}
                      fill="none"
                      stroke="url(#sdTachArcGrad)"
                      strokeWidth="6"
                      strokeLinecap="round"
                      filter="url(#sdGlow)"
                      strokeDasharray={TACH_ARC_LENGTH.toFixed(1)}
                      strokeDashoffset={TACH_ARC_LENGTH.toFixed(1)}
                    />

                    {/* Minor sub-ticks (every 0.25) */}
                    {Array.from({ length: 29 }, (_, idx) => {
                      const val = idx * 0.25;
                      if (idx % 4 === 0) return null;
                      const deg = DIAL_START_DEG + (val / DIAL_MAX_RPM) * DIAL_SPAN_DEG;
                      const p1 = polar(DIAL_CX, DIAL_CY, 76, deg);
                      const p2 = polar(DIAL_CX, DIAL_CY, 81, deg);
                      return (
                        <line
                          key={`m-${idx}`}
                          x1={p1.x}
                          y1={p1.y}
                          x2={p2.x}
                          y2={p2.y}
                          stroke={val >= 5.5 ? '#ef4444' : '#e2e8f0'}
                          strokeOpacity={val >= 5.5 ? 0.72 : 0.4}
                          strokeWidth="1.2"
                        />
                      );
                    })}

                    {/* Major ticks + RPM numerals 0..7 */}
                    {Array.from({ length: 8 }, (_, t) => {
                      const deg = DIAL_START_DEG + (t / DIAL_MAX_RPM) * DIAL_SPAN_DEG;
                      const p1 = polar(DIAL_CX, DIAL_CY, 71, deg);
                      const p2 = polar(DIAL_CX, DIAL_CY, 82, deg);
                      const pt = polar(DIAL_CX, DIAL_CY, 59, deg);
                      const isRed = t >= 6;
                      return (
                        <g key={`M-${t}`}>
                          <line
                            x1={p1.x}
                            y1={p1.y}
                            x2={p2.x}
                            y2={p2.y}
                            stroke={isRed ? '#ef4444' : '#f8fafc'}
                            strokeWidth="2.4"
                            strokeLinecap="round"
                          />
                          <text
                            x={pt.x}
                            y={pt.y + 4.5}
                            textAnchor="middle"
                            fontSize="13.5"
                            fontWeight="800"
                            fill={isRed ? '#ef4444' : '#f8fafc'}
                            className="font-display"
                          >
                            {t}
                          </text>
                        </g>
                      );
                    })}

                    {/* Glowing orange-red tapered needle */}
                    <g
                      ref={refs.needleRef}
                      filter="url(#sdGlow)"
                      style={{
                        transformOrigin: `${DIAL_CX}px ${DIAL_CY}px`,
                        transform: `rotate(${DIAL_START_DEG}deg)`,
                        transition: 'transform 55ms ease-out',
                      }}
                    >
                      <polygon
                        points={`${DIAL_CX - 2.6},${DIAL_CY + 14} ${DIAL_CX + 2.6},${DIAL_CY + 14} ${DIAL_CX + 0.9},20 ${DIAL_CX - 0.9},20`}
                        fill="#ff5c1b"
                      />
                      <circle cx={DIAL_CX} cy={DIAL_CY} r="6.5" fill="#111827" stroke="#fb923c" strokeWidth="2.2" />
                    </g>
                  </svg>

                  {/* Center Digital Speed Readout */}
                  <div className="pointer-events-none absolute inset-x-0 bottom-[26px] flex flex-col items-center sm:bottom-[30px]">
                    <span
                      ref={refs.mphValRef}
                      data-testid="hud-speed"
                      className="font-display text-[38px] leading-none font-extrabold tracking-tight text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.65)] sm:text-[44px]"
                    >
                      0
                    </span>
                    <span
                      ref={refs.unitLabelRef}
                      data-testid="hud-speed-unit"
                      className="mt-0.5 text-[10px] font-bold tracking-[0.16em] text-slate-200 uppercase"
                    >
                      {unitLabel}
                    </span>
                  </div>

                  {/* Framed Amber Gear Badge (G1..G6) bottom-right inside dial arc */}
                  <div className="absolute right-1 bottom-4 flex h-9 min-w-[40px] items-center justify-center rounded-md border border-amber-400/75 bg-[#261a0b]/86 px-2 shadow-[0_0_12px_rgba(245,158,11,0.3)] sm:right-2 sm:bottom-5 sm:h-10 sm:min-w-[46px]">
                    <span className="font-display text-xl leading-none font-extrabold tracking-tight text-amber-300 sm:text-2xl">
                      G<span ref={refs.gearValRef}>1</span>
                    </span>
                  </div>

                  {/* Subtle Afterburner glow badge above center */}
                  <div
                    ref={refs.overdriveLabelRef}
                    className="overdrive-glow font-display pointer-events-none absolute top-7 left-1/2 -translate-x-1/2 text-[9px] font-extrabold tracking-[0.2em] text-cyan-300 uppercase transition-opacity duration-75"
                    style={{ opacity: 0 }}
                  >
                    Afterburner
                  </div>
                </div>

                {/* Segmented NITRO [N2O] Bar */}
                <div className="-mt-3 flex w-full flex-col gap-1 px-1">
                  <div className="flex items-center justify-between">
                    <span className="font-display text-[9.5px] font-bold tracking-[0.12em] text-slate-200/95 uppercase">
                      NITRO [N2O]
                    </span>
                  </div>
                  <div className="relative flex h-2.5 w-full items-center gap-[3px]">
                    {/* Underlying ref bar kept slim & invisible as state hook fallback */}
                    <div ref={refs.boostFillRef} className="sr-only" />
                    {NITRO_SEGMENT_COLORS.map((segColor, idx) => (
                      <span
                        key={idx}
                        ref={(el) => {
                          refs.boostSegmentRefs.current[idx] = el;
                        }}
                        className="h-full flex-1 -skew-x-[18deg] rounded-[2px] border border-white/15 bg-white/12 transition-all duration-75"
                        style={{
                          backgroundColor: segColor,
                          boxShadow: `0 0 8px ${segColor}55`,
                        }}
                      />
                    ))}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute top-0 bottom-0 w-px bg-white/65"
                      style={{ left: `${lockoutPct}%` }}
                    />
                  </div>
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
}
