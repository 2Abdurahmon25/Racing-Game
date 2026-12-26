import React from 'react';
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
}

interface RaceHudProps {
  phase: GamePhase;
  activeMap: MapConfig;
  routeVariantLabel?: string;
  muted: boolean;
  trackMinimapData: MinimapTrackData | null;
  showMinimap: boolean;
  showPerfOverlay: boolean;
  unitLabel: 'MPH' | 'KM/H';
  refs: HudDomRefs;
  onMute: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onPause: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onRestart: (e: React.MouseEvent<HTMLButtonElement>) => void;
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
  unitLabel,
  refs,
  onMute,
  onPause,
  onRestart,
  onTouchInput,
}: RaceHudProps) {
  const visible = phase === 'playing' || phase === 'paused';

  return (
    <>
      {/* Screen-edge turquoise water lens droplet splash overlay during river crossings */}
      <div
        ref={refs.waterOverlayRef}
        className="pointer-events-none fixed inset-0 z-10 transition-opacity duration-150"
        style={{
          opacity: 0,
          background:
            'radial-gradient(circle at 50% 50%, rgba(0,0,0,0) 54%, rgba(84,230,255,0.22) 86%, rgba(185,248,255,0.42) 100%)',
        }}
      >
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="h-full w-full opacity-65">
          <circle cx="8" cy="18" r="1.4" fill="#bde4ea" />
          <circle cx="14" cy="82" r="2.1" fill="#8fd6e4" />
          <circle cx="6" cy="54" r="1.1" fill="#cce7ec" />
          <circle cx="91" cy="22" r="1.6" fill="#b4dfea" />
          <circle cx="87" cy="79" r="2.3" fill="#80d2e2" />
          <circle cx="94" cy="60" r="1.2" fill="#cce7ec" />
          <circle cx="24" cy="91" r="1.5" fill="#a8dce8" />
          <circle cx="76" cy="89" r="1.7" fill="#bce3eb" />
        </svg>
      </div>

      <div
        className={`pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-4 sm:p-6 ${
          visible ? 'visible' : 'hidden'
        }`}
      >
        {/* Center status badges floated independently so mobile left/right HUD never overflows */}
        <div className="pointer-events-none absolute top-3 left-1/2 flex -translate-x-1/2 flex-col items-center gap-1 sm:top-5">
          <div
            ref={refs.waterBadgeRef}
            className="hud-shadow whitespace-nowrap text-xs font-extrabold tracking-[0.18em] text-cyan-200 uppercase transition-opacity duration-150 sm:text-sm"
            style={{ opacity: 0, visibility: 'hidden' }}
          >
            Hydroplane Surge
          </div>
          <div
            ref={refs.shortcutBadgeRef}
            className="hud-shadow whitespace-nowrap text-[11px] font-extrabold tracking-[0.18em] text-amber-300 uppercase transition-opacity duration-150 sm:text-xs"
            style={{ opacity: 0, visibility: 'hidden' }}
          >
            Shortcut Cut
          </div>
        </div>

        <div className="flex items-start justify-between gap-2 sm:gap-4">
          <div className="flex min-w-0 flex-1 flex-col items-start">
            <span className="hud-shadow truncate text-[11px] font-bold tracking-[0.18em] text-amber-300/90 uppercase sm:text-xs sm:tracking-[0.22em]">
              POSITION · {activeMap.name}{routeVariantLabel ? ` · ${routeVariantLabel}` : ''}
            </span>
            <span
              ref={refs.posValRef}
              data-testid="hud-position"
              className="font-hud hud-shadow text-4xl leading-none font-extrabold text-[#d8dde8] italic sm:text-6xl"
            >
              6/6
            </span>
            <div className="mt-2 flex items-center gap-2">
              <span
                ref={refs.lapValRef}
                data-testid="hud-lap"
                className="hud-shadow text-xs font-bold tracking-widest text-[#d8dde8]/90 uppercase"
              >
                LAP 1/1
              </span>
              <div className="h-2 w-20 overflow-hidden rounded-sm bg-black/50 sm:w-32">
                <div
                  ref={refs.progressFillRef}
                  className="h-full w-full origin-left bg-[#ff6414]"
                  style={{ transform: 'scaleX(0)' }}
                />
              </div>
            </div>
            <div className="mt-1.5 flex flex-col items-start">
              <span
                ref={refs.modePrimaryRef}
                data-testid="hud-mode-primary"
                className="font-hud hud-shadow text-base leading-tight font-extrabold tracking-wide text-amber-200/95 italic sm:text-lg"
              >
                0:00.0
              </span>
              <span
                ref={refs.modeSecondaryRef}
                className="hud-shadow text-[11px] font-bold tracking-wider text-slate-200/85 uppercase"
              />
            </div>
            <div
              ref={refs.driftBadgeRef}
              className="hud-shadow mt-1 flex items-baseline gap-1.5 text-sm font-extrabold tracking-widest text-amber-300/90 uppercase transition-opacity duration-100"
              style={{ opacity: 0 }}
            >
              <span>DRIFT</span>
              <span ref={refs.driftDegRef} className="font-hud text-xl text-[#d8dde8] italic">
                0°
              </span>
            </div>
          </div>

          <div className="flex shrink-0 flex-col items-end">
            <div
              ref={refs.speedoClusterRef}
              className="relative flex w-36 flex-col items-center justify-center rounded-2xl border border-white/15 bg-[#0a0e16]/82 px-2.5 py-2 shadow-xl transition-transform duration-75 sm:w-44 sm:py-2.5"
            >
              <div className="mb-0.5 flex items-center gap-1">
                {[0, 1, 2, 3, 4, 5, 6, 7].map((idx) => (
                  <span
                    key={idx}
                    ref={(el) => {
                      refs.shiftLedRefs.current[idx] = el;
                    }}
                    className="h-1.5 w-2.5 rounded-xs transition-opacity duration-75"
                    style={{
                      opacity: 0.2,
                      backgroundColor: idx >= 6 ? '#3ef8ff' : idx >= 4 ? '#ff2d1a' : '#ffaa00',
                    }}
                  />
                ))}
              </div>

              <svg viewBox="0 0 140 105" className="w-36 overflow-visible sm:w-40">
                <path
                  d="M 24 88 A 54 54 0 1 1 116 88"
                  fill="none"
                  stroke="rgba(255,255,255,0.14)"
                  strokeWidth="9"
                  strokeLinecap="round"
                />
                <path
                  d="M 106 38 A 54 54 0 0 1 116 88"
                  fill="none"
                  stroke="rgba(255,45,26,0.38)"
                  strokeWidth="9"
                  strokeLinecap="round"
                />
                <path
                  ref={refs.tachArcRef}
                  d="M 24 88 A 54 54 0 1 1 116 88"
                  fill="none"
                  stroke="#ff7a18"
                  strokeWidth="9"
                  strokeLinecap="round"
                  strokeDasharray="236"
                  strokeDashoffset="236"
                />

                {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((t) => {
                  const deg = -128 + (t / 8) * 256;
                  const rad = ((deg - 90) * Math.PI) / 180;
                  const x1 = 70 + Math.cos(rad) * 43;
                  const y1 = 62 + Math.sin(rad) * 43;
                  const x2 = 70 + Math.cos(rad) * 51;
                  const y2 = 62 + Math.sin(rad) * 51;
                  return (
                    <line
                      key={t}
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke={t >= 7 ? '#e64035' : '#cfd6e3'}
                      strokeOpacity={t >= 7 ? 0.9 : 0.55}
                      strokeWidth="2"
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
                  <polygon points="67.8,65 72.2,65 70.6,12 69.4,12" fill="#ff4d1a" />
                  <circle cx="70" cy="62" r="5.5" fill="#1b2232" stroke="#cfd6e3" strokeWidth="1.8" />
                </g>
              </svg>

              <div className="-mt-6 flex items-baseline gap-1">
                <span
                  ref={refs.mphValRef}
                  data-testid="hud-speed"
                  className="font-hud hud-shadow text-4xl leading-none font-extrabold text-[#d8dde8] italic"
                >
                  0
                </span>
                <span
                  ref={refs.unitLabelRef}
                  data-testid="hud-speed-unit"
                  className="hud-shadow text-xs font-extrabold tracking-wider text-amber-300/90 italic"
                >
                  {unitLabel}
                </span>
                <span className="ml-1 rounded bg-white/12 px-1.5 py-0.5 text-[11px] font-extrabold text-cyan-200/90">
                  G<span ref={refs.gearValRef}>1</span>
                </span>
              </div>

              <div className="mt-1 flex w-full items-center gap-1.5 px-1">
                <span className="text-[10px] font-extrabold tracking-wider text-cyan-300">N2O</span>
                <div className="relative h-2 flex-1 overflow-hidden rounded-sm border border-white/25 bg-black/60">
                  <div
                    ref={refs.boostFillRef}
                    className="h-full w-full origin-left bg-[#ff6414]"
                    style={{ transform: 'scaleX(1)' }}
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute top-0 bottom-0 w-px bg-white/45"
                    style={{ left: `${BOOST_REARM_THRESHOLD}%` }}
                  />
                </div>
              </div>

              <div
                ref={refs.overdriveLabelRef}
                className="overdrive-glow mt-0.5 text-[10px] font-extrabold tracking-[0.2em] text-cyan-300 uppercase transition-opacity duration-75"
                style={{ opacity: 0 }}
              >
                Turbo Overdrive
              </div>
            </div>

            {phase === 'playing' && (
              <div className="pointer-events-auto mt-2.5 flex items-center gap-1.5">
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={onMute}
                  aria-label={muted ? 'Unmute audio' : 'Mute audio'}
                  className="forza-btn flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-white/15 bg-black/55 text-[#d8dde8] hover:bg-black/75"
                >
                  {muted ? (
                    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M11 5L6 9H2v6h4l5 4V5z" fill="currentColor" />
                      <line x1="23" y1="9" x2="17" y2="15" />
                      <line x1="17" y1="9" x2="23" y2="15" />
                    </svg>
                  ) : (
                    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M11 5L6 9H2v6h4l5 4V5z" fill="currentColor" />
                      <path d="M15.5 8.5a5 5 0 0 1 0 7" />
                      <path d="M18.5 5.5a9 9 0 0 1 0 13" />
                    </svg>
                  )}
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={onPause}
                  aria-label="Pause race"
                  className="forza-btn flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-white/15 bg-black/55 text-[#d8dde8] hover:bg-black/75"
                >
                  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor">
                    <rect x="6" y="4" width="4.5" height="16" rx="1" />
                    <rect x="13.5" y="4" width="4.5" height="16" rx="1" />
                  </svg>
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={onRestart}
                  aria-label="Restart race"
                  className="forza-btn flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-white/15 bg-black/55 text-[#d8dde8] hover:bg-black/75"
                >
                  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                    <path d="M3 3v5h5" />
                  </svg>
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

        <div className="flex flex-col gap-2">
          {showMinimap && (
            <div className="self-start">
              <MinimapCanvas
                trackData={trackMinimapData}
                visible={showMinimap}
                refHandle={refs.minimapRef}
              />
            </div>
          )}
          {phase === 'playing' && <MobileControls onTouchInput={onTouchInput} />}
        </div>
      </div>

      {/* Centered 3-2-1-GO starting grid flyover countdown */}
      <div
        ref={refs.countdownOverlayRef}
        className="pointer-events-none fixed inset-0 z-15 flex flex-col items-center justify-center"
        style={{ display: 'none' }}
      >
        <span
          ref={refs.countdownTextRef}
          className="font-hud hud-shadow text-8xl font-extrabold tracking-wider text-[#ff6414] italic sm:text-9xl"
        >
          3
        </span>
        <span className="hud-shadow mt-2 text-xs font-bold tracking-[0.25em] text-slate-200 uppercase">
          Hold Gas To Rev · Space To Skip
        </span>
      </div>
    </>
  );
}
