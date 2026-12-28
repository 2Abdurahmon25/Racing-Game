import React from 'react';
import { Camera, ChevronRight, Film, Home, RotateCcw, Trophy, Wrench } from 'lucide-react';
import { FinishSummary } from '../game/desertScene';
import { formatOrdinal, formatPrecisionTime, formatTime } from '../game/formatters';
import { RacePayoutSummary } from '../game/progression/career';
import { ChampionshipSession } from '../game/types';

interface ResultsModalProps {
  finishSummary: FinishSummary;
  rewards: RacePayoutSummary | null;
  hasReplay: boolean;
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
  championship,
  onStartReplay,
  onEnterPhoto,
  onOpenGarage,
  onRestart,
  onNextRound,
  onExitToTitle,
}: ResultsModalProps) {
  const headline = finishSummary.failedReason
    ? finishSummary.failedReason
    : finishSummary.mode === 'time-trial'
    ? 'Session Complete'
    : finishSummary.mode === 'drift-challenge'
    ? finishSummary.won
      ? 'Target Smashed'
      : 'Run Complete'
    : finishSummary.mode === 'checkpoint-challenge'
    ? 'Course Cleared'
    : finishSummary.position === 1
    ? 'Victory'
    : `${formatOrdinal(finishSummary.position)} Place`;

  const hasNextChampRound =
    Boolean(championship?.active) &&
    championship!.roundIndex < championship!.mapIds.length - 1 &&
    Boolean(onNextRound);

  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
      <div className="glass-panel-strong animate-glass-in flex max-h-[90vh] w-full max-w-lg flex-col gap-3.5 overflow-y-auto rounded-2xl p-5 text-center sm:p-6">
        <div>
          <span className="text-[10px] font-semibold tracking-[0.2em] text-amber-300/90 uppercase">
            {finishSummary.modeName} · {finishSummary.mapName} · {finishSummary.carName}
          </span>
          <h2
            className={`font-display mt-1 text-3xl leading-none font-bold sm:text-4xl ${
              finishSummary.failedReason ? 'text-rose-400' : 'text-white'
            }`}
          >
            {headline}
          </h2>
          {finishSummary.mode === 'sprint-race' && (
            <p className="mt-1 text-xs font-medium text-cyan-200/90">
              Par Target: {formatTime(finishSummary.sprintTargetSeconds)} ·{' '}
              {finishSummary.elapsed <= finishSummary.sprintTargetSeconds ? 'Beat Target!' : 'Keep Pushing'}
            </p>
          )}
        </div>

        {/* Primary Results Grid */}
        <div className="grid w-full grid-cols-3 gap-2">
          {finishSummary.mode === 'drift-challenge' ? (
            <>
              <div className="glass-card rounded-xl px-2 py-2.5">
                <div className="text-[10px] font-semibold text-slate-400 uppercase">Drift Pts</div>
                <div className="font-display text-xl font-bold text-amber-300">
                  {finishSummary.driftScore.toLocaleString()}
                </div>
              </div>
              <div className="glass-card rounded-xl px-2 py-2.5">
                <div className="text-[10px] font-semibold text-slate-400 uppercase">Target</div>
                <div className="font-display text-xl font-bold text-white">
                  {finishSummary.driftTarget.toLocaleString()}
                </div>
              </div>
              <div className="glass-card rounded-xl px-2 py-2.5">
                <div className="text-[10px] font-semibold text-slate-400 uppercase">Best Chain</div>
                <div className="font-display text-xl font-bold text-cyan-300">
                  {finishSummary.bestDriftChain.toLocaleString()}
                </div>
              </div>
            </>
          ) : finishSummary.mode === 'time-trial' ? (
            <>
              <div className="glass-card rounded-xl px-2 py-2.5">
                <div className="text-[10px] font-semibold text-slate-400 uppercase">Best Lap</div>
                <div className="font-display text-xl font-bold text-cyan-300">
                  {finishSummary.bestLapTime !== null ? formatPrecisionTime(finishSummary.bestLapTime) : '--'}
                </div>
              </div>
              <div className="glass-card rounded-xl px-2 py-2.5">
                <div className="text-[10px] font-semibold text-slate-400 uppercase">Total Time</div>
                <div className="font-display text-xl font-bold text-white">
                  {formatTime(finishSummary.elapsed)}
                </div>
              </div>
              <div className="glass-card rounded-xl px-2 py-2.5">
                <div className="text-[10px] font-semibold text-slate-400 uppercase">Top MPH</div>
                <div className="font-display text-xl font-bold text-amber-300">
                  {finishSummary.topSpeedMph}
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="glass-card rounded-xl px-2 py-2.5">
                <div className="text-[10px] font-semibold text-slate-400 uppercase">
                  {finishSummary.mode === 'checkpoint-challenge' ? 'Gates' : 'Place'}
                </div>
                <div className="font-display text-xl font-bold text-white">
                  {finishSummary.mode === 'checkpoint-challenge'
                    ? finishSummary.checkpointsCleared
                    : `${finishSummary.position}/${finishSummary.totalRacers}`}
                </div>
              </div>
              <div className="glass-card rounded-xl px-2 py-2.5">
                <div className="text-[10px] font-semibold text-slate-400 uppercase">Time</div>
                <div className="font-display text-xl font-bold text-white">
                  {formatTime(finishSummary.elapsed)}
                </div>
              </div>
              <div className="glass-card rounded-xl px-2 py-2.5">
                <div className="text-[10px] font-semibold text-slate-400 uppercase">Top MPH</div>
                <div className="font-display text-xl font-bold text-amber-300">
                  {finishSummary.topSpeedMph}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Detailed Race Telemetry */}
        <div className="grid grid-cols-4 gap-1.5 text-center">
          <div className="rounded-lg bg-white/5 px-1.5 py-2">
            <div className="text-[9px] font-semibold text-slate-400 uppercase">Avg MPH</div>
            <div className="font-display text-sm font-bold text-slate-100">{finishSummary.avgSpeedMph}</div>
          </div>
          <div className="rounded-lg bg-white/5 px-1.5 py-2">
            <div className="text-[9px] font-semibold text-slate-400 uppercase">Peak Drift</div>
            <div className="font-display text-sm font-bold text-amber-300">{finishSummary.peakDriftDeg}°</div>
          </div>
          <div className="rounded-lg bg-white/5 px-1.5 py-2">
            <div className="text-[9px] font-semibold text-slate-400 uppercase">Boost Time</div>
            <div className="font-display text-sm font-bold text-cyan-300">{finishSummary.boostTimeSec.toFixed(1)}s</div>
          </div>
          <div className="rounded-lg bg-white/5 px-1.5 py-2">
            <div className="text-[9px] font-semibold text-slate-400 uppercase">Contacts</div>
            <div className="font-display text-sm font-bold text-slate-100">{finishSummary.crashCount}</div>
          </div>
        </div>

        {/* Lap Splits */}
        {finishSummary.lapTimes.length > 0 && (
          <div className="glass-card flex flex-wrap items-center justify-center gap-2 rounded-xl px-3 py-2 text-[11px]">
            {finishSummary.lapTimes.map((lt, idx) => (
              <span key={idx} className="font-display text-slate-200">
                <span className="text-slate-400">L{idx + 1} </span>
                {formatPrecisionTime(lt)}
              </span>
            ))}
          </div>
        )}

        {/* Championship Standings */}
        {championship?.active && (
          <div className="glass-card rounded-xl p-3 text-left">
            <div className="mb-1.5 flex items-center justify-between text-[10px] font-semibold tracking-wider text-amber-300 uppercase">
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
                    st.isPlayer ? 'bg-amber-400/18 font-bold text-white' : 'text-slate-300'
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

        {/* XP / Progression Card */}
        {rewards && (
          <div className="rounded-xl border border-amber-300/25 bg-amber-400/8 px-3.5 py-2.5 text-left">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-amber-300">
                XP Earned {rewards.leveledUp ? `· Level Up ${rewards.newLevel}!` : ''}
              </span>
              <span className="font-display text-base font-bold text-cyan-300">
                +{rewards.xpEarned} XP
              </span>
            </div>
            {(rewards.newBestLap || rewards.newBestTime || rewards.cleanBonus > 0) && (
              <div className="mt-1 flex flex-wrap gap-2 text-[10px] font-semibold text-slate-200 uppercase">
                {rewards.newBestTime && <span className="text-amber-200">New Track Record</span>}
                {rewards.newBestLap && <span className="text-cyan-200">Best Lap &amp; Ghost Saved</span>}
                {rewards.cleanBonus > 0 && <span className="text-emerald-200">Clean Race</span>}
              </div>
            )}
            {rewards.newlyUnlockedAchievements.length > 0 && (
              <div className="mt-1.5 border-t border-white/10 pt-1.5 text-[11px] font-semibold text-amber-200">
                Achievements: {rewards.newlyUnlockedAchievements.map((a) => a.title).join(', ')}
              </div>
            )}
            {rewards.newlyCompletedDailies.length > 0 && (
              <div className="mt-1 text-[11px] font-semibold text-emerald-200">
                Daily Complete: {rewards.newlyCompletedDailies.map((d) => d.title).join(', ')}
              </div>
            )}
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex w-full gap-2">
          <button
            type="button"
            disabled={!hasReplay}
            onClick={onStartReplay}
            className="glass-btn flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold text-cyan-200 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Film className="h-3.5 w-3.5" />
            Replay
          </button>
          <button
            type="button"
            onClick={onEnterPhoto}
            className="glass-btn flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold"
          >
            <Camera className="h-3.5 w-3.5" />
            Photo
          </button>
          {onExitToTitle && (
            <button
              type="button"
              onClick={onExitToTitle}
              className="glass-btn flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold text-slate-300"
            >
              <Home className="h-3.5 w-3.5" />
              Menu
            </button>
          )}
        </div>

        <div className="flex w-full gap-2.5">
          <button
            type="button"
            onClick={onOpenGarage}
            className="glass-btn flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl py-3 text-sm font-semibold text-amber-200"
          >
            <Wrench className="h-4 w-4" />
            Garage
          </button>
          {hasNextChampRound ? (
            <button
              type="button"
              data-start="true"
              onClick={onNextRound}
              className="glass-btn-primary font-display flex flex-[1.4] cursor-pointer items-center justify-center gap-1.5 rounded-xl py-3 text-sm font-extrabold tracking-wider uppercase"
            >
              Next Round
              <ChevronRight className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              data-start="true"
              onClick={onRestart}
              className="glass-btn-primary font-display flex flex-[1.4] cursor-pointer items-center justify-center gap-1.5 rounded-xl py-3 text-sm font-extrabold tracking-wider uppercase"
            >
              <RotateCcw className="h-4 w-4" />
              Race Again
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
