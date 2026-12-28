import React from 'react';
import { Camera, Pause, RotateCcw, Volume2, VolumeX } from 'lucide-react';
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
  modePrimaryRef: React.RefObject<HTMLSpanElement | null>;
  modeSecondaryRef: React.RefObject<HTMLSpanElement | null>;
  mphValRef: React.RefObject<HTMLSpanElement | null>;
  unitLabelRef: React.RefObject<HTMLSpanElement | null>;
  gearValRef: React.RefObject<HTMLSpanElement | null>;
  needleRef: React.RefObject<SVGGElement | null>;
  tachArcRef: React.RefObject<SVGPathElement | null>;
  speedoClusterRef: React.RefObject<HTMLDivElement | null>;
  overdriveLabelRef: React.RefObject<HTMLDivElement | null>;
  boostFillRef: React.RefObject<HTMLDivElement | null>;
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
        className={`pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-4 sm:p-5 ${
          visible ? 'visible' : 'hidden'
        }`}
      >
        {/* Center floating alerts */}
        <div className="pointer-events-none absolute top-4 left-1/2 flex -translate-x-1/2 flex-col items-center gap-1">
          <div
            ref={refs.waterBadgeRef}
            className="hud-glass rounded-full px-3 py-0.5 whitespace-nowrap text-[11px] font-bold tracking-[0.16em] text-cyan-200 uppercase transition-opacity duration-150"
            style={{ opacity: 0, visibility: 'hidden' }}
          >
            Hydroplane Surge
          </div>
          <div
            ref={refs.shortcutBadgeRef}
            className="hud-glass rounded-full px-3 py-0.5 whitespace-nowrap text-[11px] font-bold tracking-[0.16em] text-amber-300 uppercase transition-opacity duration-150"
            style={{ opacity: 0, visibility: 'hidden' }}
          >
            Shortcut Line
          </div>
        </div>

        {/* Top Bar: Race Position (Left) & Speedometer Cluster (Right) */}
        <div className="flex items-start justify-between gap-2 sm:gap-4">
          <div className="hud-glass flex min-w-0 flex-col items-start rounded-2xl px-3.5 py-2.5">
            <span className="max-w-[200px] truncate text-[10px] font-semibold tracking-[0.14em] text-amber-300/90 uppercase sm:max-w-[280px]">
              {activeMap.name}
              {routeVariantLabel ? ` · ${routeVariantLabel}` : ''}
            </span>
            <div className="flex items-baseline gap-3">
              <span
                ref={refs.posValRef}
                data-testid="hud-position"
                className="font-display text-3xl leading-none font-bold text-white sm:text-5xl"
              >
                6/6
              </span>
              <div className="flex flex-col">
                <span
                  ref={refs.modePrimaryRef}
                  data-testid="hud-mode-primary"
                  className="font-display text-sm leading-tight font-bold text-amber-300 sm:text-base"
                >
                  0:00.0
                </span>
                <span
                  ref={refs.modeSecondaryRef}
                  className="text-[10px] font-semibold tracking-wider text-slate-300 uppercase"
                />
              </div>
            </div>
            <div className="mt-2 flex w-full items-center gap-2">
              <span
                ref={refs.lapValRef}
                data-testid="hud-lap"
                className="font-display shrink-0 text-[11px] font-semibold tracking-wider text-slate-200 uppercase"
              >
                Lap 1/1
              </span>
              <div className="h-1.5 w-20 overflow-hidden rounded-full bg-white/12 sm:w-28">
                <div
                  ref={refs.progressFillRef}
                  className="h-full w-full origin-left rounded-full bg-amber-400"
                  style={{ transform: 'scaleX(0)' }}
                />
              </div>
            </div>
            <div
              ref={refs.driftBadgeRef}
              className="mt-1 flex items-baseline gap-1.5 text-[11px] font-semibold tracking-wider text-amber-300 uppercase transition-opacity duration-100"
              style={{ opacity: 0 }}
            >
              <span>Drift</span>
              <span ref={refs.driftDegRef} className="font-display text-sm font-bold text-white">
                0°
              </span>
            </div>
          </div>

          <div className="flex shrink-0 flex-col items-end">
            <div
              ref={refs.speedoClusterRef}
              className="hud-glass relative flex w-36 flex-col items-center justify-center rounded-2xl px-3 py-2.5 transition-transform duration-75 sm:w-44"
            >
              {/* Shift LED bar */}
              <div className="mb-1 flex items-center gap-1">
                {[0, 1, 2, 3, 4, 5, 6, 7].map((idx) => (
                  <span
                    key={idx}
                    ref={(el) => {
                      refs.shiftLedRefs.current[idx] = el;
                    }}
                    className="h-1 w-2.5 rounded-full transition-opacity duration-75"
                    style={{
                      opacity: 0.2,
                      backgroundColor: idx >= 6 ? '#38bdf8' : idx >= 4 ? '#f43f5e' : '#f59e0b',
                    }}
                  />
                ))}
              </div>

              {/* Clean precision SVG tachometer */}
              <svg viewBox="0 0 140 105" className="w-32 overflow-visible sm:w-36">
                <path
                  d="M 24 88 A 54 54 0 1 1 116 88"
                  fill="none"
                  stroke="rgba(255,255,255,0.12)"
                  strokeWidth="7"
                  strokeLinecap="round"
                />
                <path
                  d="M 106 38 A 54 54 0 0 1 116 88"
                  fill="none"
                  stroke="rgba(244,63,94,0.34)"
                  strokeWidth="7"
                  strokeLinecap="round"
                />
                <path
                  ref={refs.tachArcRef}
                  d="M 24 88 A 54 54 0 1 1 116 88"
                  fill="none"
                  stroke="#f59e0b"
                  strokeWidth="7"
                  strokeLinecap="round"
                  strokeDasharray="236"
                  strokeDashoffset="236"
                />

                {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((t) => {
                  const deg = -128 + (t / 8) * 256;
                  const rad = ((deg - 90) * Math.PI) / 180;
                  const x1 = 70 + Math.cos(rad) * 44;
                  const y1 = 62 + Math.sin(rad) * 44;
                  const x2 = 70 + Math.cos(rad) * 51;
                  const y2 = 62 + Math.sin(rad) * 51;
                  return (
                    <line
                      key={t}
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke={t >= 7 ? '#f43f5e' : '#e2e8f0'}
                      strokeOpacity={t >= 7 ? 0.85 : 0.42}
                      strokeWidth="1.6"
                    />
                  );
                })}

                <g
                  ref={refs.needleRef}
                  style={{
                    transformOrigin: '70px 62px',
                    transform: 'rotate(-128deg)',
                    transition: 'transform 55ms ease-out',
                  }}
                >
                  <polygon points="68.4,64 71.6,64 70.4,13 69.6,13" fill="#f59e0b" />
                  <circle cx="70" cy="62" r="4.5" fill="#0f172a" stroke="#e2e8f0" strokeWidth="1.5" />
                </g>
              </svg>

              <div className="-mt-6 flex items-baseline gap-1">
                <span
                  ref={refs.mphValRef}
                  data-testid="hud-speed"
                  className="font-display text-3xl leading-none font-bold text-white sm:text-4xl"
                >
                  0
                </span>
                <span
                  ref={refs.unitLabelRef}
                  data-testid="hud-speed-unit"
                  className="text-[10px] font-semibold tracking-wider text-amber-300 uppercase"
                >
                  {unitLabel}
                </span>
                <span className="font-display ml-1 rounded-md bg-white/10 px-1.5 py-0.5 text-[10px] font-bold text-cyan-200">
                  G<span ref={refs.gearValRef}>1</span>
                </span>
              </div>

              {/* N2O bar with v2.2.2 30% rearm lockout tick */}
              <div className="mt-2 flex w-full items-center gap-1.5">
                <span className="font-display text-[9px] font-bold tracking-wider text-cyan-300">
                  N2O
                </span>
                <div className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-white/12">
                  <div
                    ref={refs.boostFillRef}
                    className="h-full w-full origin-left rounded-full bg-amber-400"
                    style={{ transform: 'scaleX(1)' }}
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute top-0 bottom-0 w-px bg-white/60"
                    style={{ left: `${BOOST_REARM_THRESHOLD}%` }}
                  />
                </div>
              </div>

              <div
                ref={refs.overdriveLabelRef}
                className="overdrive-glow font-display mt-1 text-[9px] font-bold tracking-[0.18em] text-cyan-300 uppercase transition-opacity duration-75"
                style={{ opacity: 0 }}
              >
                Afterburner
              </div>
            </div>

            {/* Compact action icons */}
            {phase === 'playing' && (
              <div className="pointer-events-auto mt-2 flex items-center gap-1.5">
                {onCycleCamera && (
                  <button
                    type="button"
                    tabIndex={-1}
                    data-testid="hud-camera-btn"
                    onClick={onCycleCamera}
                    aria-label="Cycle camera angle"
                    className="hud-glass flex h-8 cursor-pointer items-center gap-1 rounded-lg px-2 text-[10px] font-semibold text-slate-100 uppercase hover:bg-white/15"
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
                  className="hud-glass flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-slate-100 hover:bg-white/15"
                >
                  {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={onPause}
                  aria-label="Pause race"
                  className="hud-glass flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-slate-100 hover:bg-white/15"
                >
                  <Pause className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={onRestart}
                  aria-label="Restart race"
                  className="hud-glass flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-slate-100 hover:bg-white/15"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {showPerfOverlay && (
              <div className="mt-2">
                <PerfOverlay visible={showPerfOverlay} textRef={refs.perfTextRef} />
              </div>
            )}
          </div>
        </div>

        {/* Bottom Row: Minimap (Left) + Optional Live Telemetry Strip (Right) */}
        <div className="flex flex-col gap-2">
          <div className="flex items-end justify-between gap-3">
            {showMinimap ? (
              <div className="self-start">
                <MinimapCanvas
                  trackData={trackMinimapData}
                  visible={showMinimap}
                  refHandle={refs.minimapRef}
                />
              </div>
            ) : (
              <div />
            )}

            {showTelemetryBar && phase === 'playing' && (
              <div className="hud-glass hidden items-center gap-4 rounded-xl px-3.5 py-2 sm:flex">
                <div className="text-right">
                  <div className="text-[9px] font-semibold tracking-wider text-slate-400 uppercase">Avg</div>
                  <div className="font-display text-xs font-bold text-slate-100">
                    <span ref={refs.telemetryAvgRef}>0</span> {unitLabel}
                  </div>
                </div>
                <div className="h-5 w-px bg-white/10" />
                <div className="text-right">
                  <div className="text-[9px] font-semibold tracking-wider text-slate-400 uppercase">Peak Drift</div>
                  <div className="font-display text-xs font-bold text-amber-300">
                    <span ref={refs.telemetryDriftRef}>0</span>°
                  </div>
                </div>
                <div className="h-5 w-px bg-white/10" />
                <div className="text-right">
                  <div className="text-[9px] font-semibold tracking-wider text-slate-400 uppercase">Boost</div>
                  <div className="font-display text-xs font-bold text-cyan-300">
                    <span ref={refs.telemetryBoostRef}>0.0</span>s
                  </div>
                </div>
              </div>
            )}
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
