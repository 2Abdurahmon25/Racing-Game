import React, { useEffect, useRef } from 'react';
import { useModalFocus } from '../hooks/useModalFocus';
import {
  Camera,
  ChevronRight,
  Film,
  Gauge,
  Home,
  Medal,
  RotateCcw,
  Timer,
  Trophy,
  Wrench,
} from 'lucide-react';
import { FinishSummary } from '../game/desertScene';
import { formatOrdinal, formatPrecisionTime, formatTime } from '../game/formatters';
import { RacePayoutSummary } from '../game/progression/career';
import { xpRequiredForLevel } from '../game/storage/saveSchema';
import { ChampionshipSession } from '../game/types';

interface ResultsModalProps {
  finishSummary: FinishSummary;
  rewards: RacePayoutSummary | null;
  hasReplay: boolean;
  totalXp?: number;
  unitLabel?: 'MPH' | 'KM/H';
  championship?: ChampionshipSession | null;
  onStartReplay: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onEnterPhoto: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onOpenGarage: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onRestart: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onNextRound?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onExitToTitle?: (e: React.MouseEvent<HTMLButtonElement>) => void;
}

export function ResultsModal({
  finishSummary,
  rewards,
  hasReplay,
  totalXp = 0,
  unitLabel = 'MPH',
  championship,
  onStartReplay,
  onEnterPhoto,
  onOpenGarage,
  onRestart,
  onNextRound,
  onExitToTitle,
}: ResultsModalProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const isVictory = !finishSummary.failedReason && (finishSummary.won || finishSummary.position === 1);
  const isKmh = unitLabel === 'KM/H';
  const topSpeedDisp = isKmh ? Math.round(finishSummary.topSpeedMph * 1.60934) : finishSummary.topSpeedMph;
  const avgSpeedDisp = isKmh ? Math.round(finishSummary.avgSpeedMph * 1.60934) : finishSummary.avgSpeedMph;

  const headline = finishSummary.failedReason
    ? finishSummary.failedReason
    : finishSummary.mode === 'time-trial'
    ? 'SESSION COMPLETE'
    : finishSummary.mode === 'drift-challenge'
    ? finishSummary.won
      ? 'TARGET SMASHED'
      : 'RUN COMPLETE'
    : finishSummary.mode === 'checkpoint-challenge'
    ? 'COURSE CLEARED'
    : finishSummary.position === 1
    ? 'VICTORY'
    : `${formatOrdinal(finishSummary.position)} PLACE`;

  const rankBadge = finishSummary.failedReason
    ? 'DNF'
    : finishSummary.mode === 'drift-challenge'
    ? finishSummary.won ? 'GOLD' : 'DONE'
    : finishSummary.mode === 'time-trial'
    ? 'TIMED'
    : formatOrdinal(finishSummary.position).toUpperCase();

  const hasNextChampRound =
    Boolean(championship?.active) &&
    championship!.roundIndex < championship!.mapIds.length - 1 &&
    Boolean(onNextRound);

  useModalFocus(dialogRef, {
    initialFocusSelector: '[data-start="true"]',
    onClose: onExitToTitle
      ? () => onExitToTitle({} as React.MouseEvent<HTMLButtonElement>)
      : undefined,
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      const synth = {} as React.MouseEvent<HTMLButtonElement>;
      if (e.code === 'KeyR' && hasReplay) {
        e.preventDefault();
        onStartReplay(synth);
      } else if (e.code === 'KeyP') {
        e.preventDefault();
        onEnterPhoto(synth);
      } else if (e.code === 'KeyG') {
        e.preventDefault();
        onOpenGarage(synth);
      } else if (e.code === 'Enter' && target?.tagName !== 'BUTTON') {
        e.preventDefault();
        if (hasNextChampRound && onNextRound) onNextRound(synth);
        else onRestart(synth);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [hasNextChampRound, hasReplay, onEnterPhoto, onNextRound, onOpenGarage, onRestart, onStartReplay]);

  // Real XP progress within current driver level
  const displayLevel = rewards?.newLevel ?? 1;
  const lvlStartXp = xpRequiredForLevel(displayLevel);
  const lvlNextXp = xpRequiredForLevel(displayLevel + 1);
  const lvlSpan = Math.max(1, lvlNextXp - lvlStartXp);
  const lvlProgressPct = Math.max(8, Math.min(100, ((totalXp - lvlStartXp) / lvlSpan) * 100));

  // Best lap line
  let bestLapIdx = -1;
  let bestLapVal = Infinity;
  finishSummary.lapTimes.forEach((t, i) => {
    if (t < bestLapVal) {
      bestLapVal = t;
      bestLapIdx = i;
    }
  });

  // Left-side reward highlight text
  const rewardHighlight = rewards?.newlyCompletedDailies.length
    ? `DAILY COMPLETE: ${rewards.newlyCompletedDailies[0].title.toUpperCase()}`
    : rewards?.newlyUnlockedAchievements.length
    ? `UNLOCKED: ${rewards.newlyUnlockedAchievements[0].title.toUpperCase()}`
    : rewards?.newBestTime
    ? 'NEW TRACK RECORD SET'
    : rewards?.newBestLap
    ? 'BEST LAP & GHOST SAVED'
    : rewards && rewards.cleanBonus > 0
    ? 'CLEAN RACE BONUS'
    : 'KEEP PUSHING FOR NEW RECORDS';

  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[3px]">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Race Results"
        tabIndex={-1}
        className="animate-glass-in relative flex max-h-[92vh] w-full max-w-[540px] flex-col gap-3 overflow-y-auto select-text rounded-2xl border border-white/18 bg-[#18202c]/90 p-5 text-center shadow-[0_32px_80px_rgba(0,0,0,0.68),inset_0_1px_0_rgba(255,255,255,0.18)] backdrop-blur-xl sm:p-6"
      >
        {/* Top Metadata & Gold VICTORY Banner */}
        <div className="flex flex-col items-center">
          <span className="text-[10px] font-bold tracking-[0.2em] text-amber-300/95 uppercase">
            {finishSummary.modeName} · {finishSummary.mapName} · {finishSummary.carName}
          </span>

          {/* Flanked geometric wings + metallic gold title */}
          <div className="mt-1.5 flex w-full items-center justify-center gap-3">
            <div className="hidden h-[2px] flex-1 items-center justify-end gap-1.5 sm:flex">
              <span className="h-[1px] flex-1 bg-gradient-to-l from-amber-400/75 to-transparent" />
              <span className="h-2.5 w-8 -skew-x-[24deg] border border-amber-400/45 bg-amber-400/18" />
            </div>

            <h2
              className={`font-display text-4xl leading-none font-extrabold tracking-wide italic sm:text-[48px] ${
                finishSummary.failedReason
                  ? 'text-rose-400'
                  : isVictory
                  ? 'bg-gradient-to-b from-[#fef3c7] via-[#fbbf24] to-[#d97706] bg-clip-text text-transparent drop-shadow-[0_4px_16px_rgba(245,158,11,0.35)]'
                  : 'text-white'
              }`}
            >
              {headline}
            </h2>

            <div className="hidden h-[2px] flex-1 items-center justify-start gap-1.5 sm:flex">
              <span className="h-2.5 w-8 skew-x-[24deg] border border-amber-400/45 bg-amber-400/18" />
              <span className="h-[1px] flex-1 bg-gradient-to-r from-amber-400/75 to-transparent" />
            </div>
          </div>

          {/* Slanted Rank Badge Pill */}
          <div className="mt-1.5 flex items-center gap-2">
            <span className="h-px w-8 bg-amber-400/45" />
            <span
              className={`font-display -skew-x-[12deg] rounded-[4px] px-4 py-0.5 text-sm font-extrabold tracking-widest uppercase shadow-[0_4px_14px_rgba(245,158,11,0.35)] ${
                finishSummary.failedReason
                  ? 'bg-rose-500 text-white'
                  : 'bg-gradient-to-b from-[#fde68a] via-[#f59e0b] to-[#b45309] text-[#11151d]'
              }`}
            >
              <span className="inline-block skew-x-[12deg]">{rankBadge}</span>
            </span>
            <span className="h-px w-8 bg-amber-400/45" />
          </div>
        </div>

        {/* Primary 3-Card Metric Row */}
        <div className="mt-0.5 grid w-full grid-cols-3 gap-2.5">
          {finishSummary.mode === 'drift-challenge' ? (
            <>
              <div className="flex flex-col items-center justify-center rounded-xl border border-white/14 bg-[#222b3a]/72 px-2.5 py-3 shadow-inner">
                <div className="text-[10px] font-bold tracking-[0.14em] text-slate-300/90 uppercase">DRIFT PTS</div>
                <div className="font-display mt-1 text-2xl leading-none font-extrabold text-amber-300 sm:text-[28px]">
                  {finishSummary.driftScore.toLocaleString()}
                </div>
                <div className="mt-1 text-[9.5px] font-bold text-slate-300 uppercase">
                  TARGET {finishSummary.driftTarget.toLocaleString()}
                </div>
              </div>
              <div className="flex flex-col items-center justify-center rounded-xl border border-white/14 bg-[#222b3a]/72 px-2.5 py-3 shadow-inner">
                <div className="flex items-center gap-1 text-[10px] font-bold tracking-[0.14em] text-slate-300/90 uppercase">
                  <Timer className="h-3.5 w-3.5 text-slate-300" />
                  <span>TIME</span>
                </div>
                <div className="font-display mt-1 text-2xl leading-none font-extrabold text-white sm:text-[32px]">
                  {formatTime(finishSummary.elapsed)}
                </div>
              </div>
              <div className="flex flex-col items-center justify-center rounded-xl border border-white/14 bg-[#222b3a]/72 px-2.5 py-3 shadow-inner">
                <div className="flex items-center gap-1 text-[10px] font-bold tracking-[0.14em] text-slate-300/90 uppercase">
                  <Gauge className="h-3.5 w-3.5 text-slate-300" />
                  <span>BEST CHAIN</span>
                </div>
                <div className="font-display mt-1 text-2xl leading-none font-extrabold text-cyan-300 sm:text-[28px]">
                  {finishSummary.bestDriftChain.toLocaleString()}
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="flex flex-col items-center justify-center rounded-xl border border-white/14 bg-[#222b3a]/72 px-2.5 py-3 shadow-inner">
                <div className="text-[10px] font-bold tracking-[0.14em] text-slate-300/90 uppercase">
                  {finishSummary.mode === 'checkpoint-challenge' ? 'GATES' : 'PLACE'}
                </div>
                <div className="font-display mt-1 text-3xl leading-none font-extrabold text-white sm:text-[32px]">
                  {finishSummary.mode === 'checkpoint-challenge'
                    ? finishSummary.checkpointsCleared
                    : `${finishSummary.position}/${finishSummary.totalRacers}`}
                </div>
                <div className="mt-1 flex items-center gap-1 text-[9.5px] font-bold tracking-wider text-amber-300 uppercase">
                  <Medal className="h-3 w-3 text-amber-400" />
                  <span>{formatOrdinal(finishSummary.position)} PLACE</span>
                </div>
              </div>

              <div className="flex flex-col items-center justify-center rounded-xl border border-white/14 bg-[#222b3a]/72 px-2.5 py-3 shadow-inner">
                <div className="flex items-center gap-1 text-[10px] font-bold tracking-[0.14em] text-slate-300/90 uppercase">
                  <Timer className="h-3.5 w-3.5 text-slate-300" />
                  <span>TIME</span>
                </div>
                <div className="font-display mt-1 text-3xl leading-none font-extrabold text-white tabular-nums sm:text-[34px]">
                  {formatTime(finishSummary.elapsed)}
                </div>
              </div>

              <div className="flex flex-col items-center justify-center rounded-xl border border-white/14 bg-[#222b3a]/72 px-2.5 py-3 shadow-inner">
                <div className="flex items-center gap-1 text-[10px] font-bold tracking-[0.14em] text-slate-300/90 uppercase">
                  <Gauge className="h-3.5 w-3.5 text-slate-300" />
                  <span>TOP SPEED</span>
                </div>
                <div className="font-display mt-1 flex items-baseline gap-1 leading-none">
                  <span className="text-3xl font-extrabold text-white sm:text-[34px]">{topSpeedDisp}</span>
                  <span className="text-xs font-bold text-slate-300 uppercase">{unitLabel}</span>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Secondary 4-Card Telemetry Row */}
        <div className="grid grid-cols-4 gap-2 text-center">
          <div className="rounded-xl border border-white/10 bg-[#1f2734]/68 px-2 py-2">
            <div className="text-[9px] font-bold tracking-[0.1em] text-slate-400 uppercase">AVG {unitLabel}</div>
            <div className="font-display mt-0.5 text-base leading-none font-bold text-white">{avgSpeedDisp}</div>
          </div>
          <div className="rounded-xl border border-white/10 bg-[#1f2734]/68 px-2 py-2">
            <div className="text-[9px] font-bold tracking-[0.1em] text-slate-400 uppercase">PEAK DRIFT</div>
            <div className="font-display mt-0.5 text-base leading-none font-bold text-white">{finishSummary.peakDriftDeg}°</div>
          </div>
          <div className="rounded-xl border border-white/10 bg-[#1f2734]/68 px-2 py-2">
            <div className="text-[9px] font-bold tracking-[0.1em] text-slate-400 uppercase">BOOST TIME</div>
            <div className="font-display mt-0.5 text-base leading-none font-bold text-white">{finishSummary.boostTimeSec.toFixed(1)}s</div>
          </div>
          <div className="rounded-xl border border-white/10 bg-[#1f2734]/68 px-2 py-2">
            <div className="text-[9px] font-bold tracking-[0.1em] text-slate-400 uppercase">CONTACTS</div>
            <div className="font-display mt-0.5 text-base leading-none font-bold text-white">{finishSummary.crashCount}</div>
          </div>
        </div>

        {/* Centered Best Lap Hairline Divider */}
        {bestLapIdx >= 0 && (
          <div className="flex items-center gap-3">
            <span className="h-px flex-1 bg-white/12" />
            <span className="rounded-md border border-white/12 bg-[#141a24]/80 px-3 py-0.5 font-display text-[10.5px] font-bold tracking-[0.12em] text-slate-200 uppercase">
              <span className="text-slate-400">BEST LAP · L{bestLapIdx + 1}</span>{' '}
              <span className="text-white">{formatPrecisionTime(bestLapVal)}</span>
            </span>
            <span className="h-px flex-1 bg-white/12" />
          </div>
        )}

        {/* Championship Standings (when active) */}
        {championship?.active && (
          <div className="rounded-xl border border-white/12 bg-[#1f2734]/68 p-3 text-left">
            <div className="mb-1.5 flex items-center justify-between text-[10px] font-bold tracking-wider text-amber-300 uppercase">
              <span className="flex items-center gap-1">
                <Trophy className="h-3 w-3" />
                Round {championship.roundIndex + 1}/{championship.mapIds.length} Standings
              </span>
              <span>Points</span>
            </div>
            <div className="space-y-1">
              {championship.standings.slice(0, 6).map((st, idx) => (
                <div
                  key={st.id}
                  className={`flex items-center justify-between rounded-md px-2 py-1 text-xs ${
                    st.isPlayer ? 'bg-orange-500/20 font-bold text-white' : 'text-slate-300'
                  }`}
                >
                  <span>
                    {idx + 1}. {st.name}
                  </span>
                  <span className="font-display text-amber-300">{st.points} pts</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* XP Earned / Level Progress Card */}
        {rewards && (
          <div className="flex items-center gap-3.5 rounded-xl border border-white/14 bg-[#1f2734]/75 px-4 py-3 text-left">
            <div className="min-w-0 flex-1">
              <div className="font-display text-xs font-extrabold tracking-[0.06em] text-amber-300 uppercase">
                XP EARNED {rewards.leveledUp ? `· LEVEL UP ${rewards.newLevel}!` : ''}
              </div>
              <div className="mt-0.5 truncate text-[10px] font-semibold tracking-[0.06em] text-slate-300 uppercase">
                {rewardHighlight}
              </div>
            </div>
            <div className="h-8 w-px shrink-0 bg-white/12" />
            <div className="flex w-[44%] shrink-0 flex-col gap-1.5">
              <div className="flex items-center justify-between font-display text-[11px] font-bold uppercase">
                <span className="text-white">LEVEL {rewards.newLevel}</span>
                <span className="text-amber-300">+{rewards.xpEarned} XP</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-black/50 p-[1px]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#f97316] via-[#fbbf24] to-[#fde68a] shadow-[0_0_10px_rgba(249,115,22,0.5)] transition-all duration-500"
                  style={{ width: `${lvlProgressPct.toFixed(1)}%` }}
                />
              </div>
            </div>
          </div>
        )}

        {/* Secondary Action Row: Replay | Photo | Menu */}
        <div className="grid w-full grid-cols-3 gap-2">
          <button
            type="button"
            disabled={!hasReplay}
            onClick={onStartReplay}
            className="flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-[#222b3a]/75 py-2.5 text-[11px] font-bold tracking-[0.1em] text-slate-100 uppercase transition hover:border-white/30 hover:bg-[#2d384b] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Film className="h-3.5 w-3.5 text-slate-200" />
            REPLAY
          </button>
          <button
            type="button"
            onClick={onEnterPhoto}
            className="flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-[#222b3a]/75 py-2.5 text-[11px] font-bold tracking-[0.1em] text-slate-100 uppercase transition hover:border-white/30 hover:bg-[#2d384b]"
          >
            <Camera className="h-3.5 w-3.5 text-slate-200" />
            PHOTO
          </button>
          {onExitToTitle && (
            <button
              type="button"
              onClick={onExitToTitle}
              className="flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-[#222b3a]/75 py-2.5 text-[11px] font-bold tracking-[0.1em] text-slate-100 uppercase transition hover:border-white/30 hover:bg-[#2d384b]"
            >
              <Home className="h-3.5 w-3.5 text-slate-200" />
              MENU
            </button>
          )}
        </div>

        {/* Bottom CTA Row: Garage + Wide Glowing Orange Race Again */}
        <div className="flex w-full gap-2.5">
          <button
            type="button"
            onClick={onOpenGarage}
            className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-[#222b3a]/75 py-3 text-xs font-bold tracking-[0.1em] text-slate-100 uppercase transition hover:border-white/30 hover:bg-[#2d384b]"
          >
            <Wrench className="h-4 w-4 text-slate-200" />
            GARAGE
          </button>
          {hasNextChampRound ? (
            <button
              type="button"
              data-start="true"
              onClick={onNextRound}
              className="font-display flex flex-[1.55] cursor-pointer items-center justify-center gap-2 rounded-lg border border-orange-300/60 bg-gradient-to-b from-[#ff6a1a] to-[#ea580c] py-3 text-sm font-extrabold tracking-[0.12em] text-white uppercase shadow-[0_8px_28px_rgba(249,115,22,0.45),inset_0_1px_0_rgba(255,255,255,0.35)] transition hover:brightness-110"
            >
              NEXT ROUND
              <ChevronRight className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              data-start="true"
              onClick={onRestart}
              className="font-display flex flex-[1.55] cursor-pointer items-center justify-center gap-2 rounded-lg border border-orange-300/60 bg-gradient-to-b from-[#ff6a1a] to-[#ea580c] py-3 text-sm font-extrabold tracking-[0.12em] text-white uppercase shadow-[0_8px_28px_rgba(249,115,22,0.45),inset_0_1px_0_rgba(255,255,255,0.35)] transition hover:brightness-110"
            >
              <RotateCcw className="h-4 w-4" />
              RACE AGAIN
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
