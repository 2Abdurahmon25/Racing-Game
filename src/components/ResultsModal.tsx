import React from 'react';
import { FinishSummary } from '../game/desertScene';
import { formatOrdinal, formatPrecisionTime, formatTime } from '../game/formatters';
import { RacePayoutSummary } from '../game/progression/career';

interface ResultsModalProps {
  finishSummary: FinishSummary;
  rewards: RacePayoutSummary | null;
  hasReplay: boolean;
  onStartReplay: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onEnterPhoto: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onOpenGarage: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onRestart: (e: React.MouseEvent<HTMLButtonElement>) => void;
}

export function ResultsModal({
  finishSummary,
  rewards,
  hasReplay,
  onStartReplay,
  onEnterPhoto,
  onOpenGarage,
  onRestart,
}: ResultsModalProps) {
  const headline = finishSummary.failedReason
    ? finishSummary.failedReason.toUpperCase()
    : finishSummary.mode === 'time-trial'
    ? 'SESSION COMPLETE'
    : finishSummary.mode === 'drift-challenge'
    ? finishSummary.won
      ? 'TARGET SMASHED!'
      : 'RUN COMPLETE'
    : finishSummary.mode === 'checkpoint-challenge'
    ? 'COURSE CLEARED!'
    : finishSummary.position === 1
    ? 'VICTORY!'
    : `${formatOrdinal(finishSummary.position)} PLACE`;

  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center bg-black/55 p-4">
      <div className="forza-panel flex w-full max-w-md flex-col items-center gap-4 rounded-2xl p-6 text-center sm:p-7">
        <div>
          <span className="text-xs font-bold tracking-[0.22em] text-amber-300/90 uppercase">
            {finishSummary.modeName} · {finishSummary.mapName} · {finishSummary.carName}
          </span>
          <h2
            className={`font-hud mt-1 text-4xl leading-none font-extrabold italic sm:text-5xl ${
              finishSummary.failedReason ? 'text-rose-400' : 'text-[#ff6414]'
            }`}
          >
            {headline}
          </h2>
        </div>

        <div className="grid w-full grid-cols-3 gap-2">
          {finishSummary.mode === 'drift-challenge' ? (
            <>
              <div className="rounded-xl border border-white/15 bg-white/5 px-2 py-2.5">
                <div className="text-[11px] font-bold tracking-wider text-slate-300">DRIFT PTS</div>
                <div className="font-hud text-2xl font-extrabold text-amber-300">
                  {finishSummary.driftScore.toLocaleString()}
                </div>
              </div>
              <div className="rounded-xl border border-white/15 bg-white/5 px-2 py-2.5">
                <div className="text-[11px] font-bold tracking-wider text-slate-300">TARGET</div>
                <div className="font-hud text-2xl font-extrabold text-[#d8dde8]">
                  {finishSummary.driftTarget.toLocaleString()}
                </div>
              </div>
              <div className="rounded-xl border border-white/15 bg-white/5 px-2 py-2.5">
                <div className="text-[11px] font-bold tracking-wider text-slate-300">BEST CHAIN</div>
                <div className="font-hud text-2xl font-extrabold text-[#d8dde8]">
                  {finishSummary.bestDriftChain.toLocaleString()}
                </div>
              </div>
            </>
          ) : finishSummary.mode === 'time-trial' ? (
            <>
              <div className="rounded-xl border border-white/15 bg-white/5 px-2 py-2.5">
                <div className="text-[11px] font-bold tracking-wider text-slate-300">BEST LAP</div>
                <div className="font-hud text-2xl font-extrabold text-cyan-300">
                  {finishSummary.bestLapTime !== null ? formatPrecisionTime(finishSummary.bestLapTime) : '--'}
                </div>
              </div>
              <div className="rounded-xl border border-white/15 bg-white/5 px-2 py-2.5">
                <div className="text-[11px] font-bold tracking-wider text-slate-300">TOTAL TIME</div>
                <div className="font-hud text-2xl font-extrabold text-[#d8dde8]">
                  {formatTime(finishSummary.elapsed)}
                </div>
              </div>
              <div className="rounded-xl border border-white/15 bg-white/5 px-2 py-2.5">
                <div className="text-[11px] font-bold tracking-wider text-slate-300">TOP MPH</div>
                <div className="font-hud text-2xl font-extrabold text-[#d8dde8]">
                  {finishSummary.topSpeedMph}
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="rounded-xl border border-white/15 bg-white/5 px-2 py-2.5">
                <div className="text-[11px] font-bold tracking-wider text-slate-300">
                  {finishSummary.mode === 'checkpoint-challenge' ? 'GATES' : 'PLACE'}
                </div>
                <div className="font-hud text-2xl font-extrabold text-[#d8dde8]">
                  {finishSummary.mode === 'checkpoint-challenge'
                    ? finishSummary.checkpointsCleared
                    : `${finishSummary.position}/${finishSummary.totalRacers}`}
                </div>
              </div>
              <div className="rounded-xl border border-white/15 bg-white/5 px-2 py-2.5">
                <div className="text-[11px] font-bold tracking-wider text-slate-300">TIME</div>
                <div className="font-hud text-2xl font-extrabold text-[#d8dde8]">
                  {formatTime(finishSummary.elapsed)}
                </div>
              </div>
              <div className="rounded-xl border border-white/15 bg-white/5 px-2 py-2.5">
                <div className="text-[11px] font-bold tracking-wider text-slate-300">TOP MPH</div>
                <div className="font-hud text-2xl font-extrabold text-[#d8dde8]">
                  {finishSummary.topSpeedMph}
                </div>
              </div>
            </>
          )}
        </div>

        {rewards && (
          <div className="w-full rounded-xl border border-amber-300/25 bg-amber-400/8 px-3.5 py-2.5 text-left">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold tracking-wider text-amber-300 uppercase">
                Career Payout {rewards.leveledUp ? `· Level Up ${rewards.newLevel}!` : ''}
              </span>
              <span className="font-hud text-lg font-extrabold text-amber-300 italic">
                +{rewards.totalCredits.toLocaleString()} CR · +{rewards.xpEarned} XP
              </span>
            </div>
            {(rewards.newBestLap || rewards.newBestTime || rewards.cleanBonus > 0) && (
              <div className="mt-1 flex flex-wrap gap-2 text-[10px] font-bold tracking-wider text-cyan-300 uppercase">
                {rewards.newBestTime && <span>New Track Record</span>}
                {rewards.newBestLap && <span>New Best Lap &amp; Ghost Saved</span>}
                {rewards.cleanBonus > 0 && <span>Clean Driving +{rewards.cleanBonus} CR</span>}
              </div>
            )}
            {rewards.newlyUnlockedAchievements.length > 0 && (
              <div className="mt-1.5 border-t border-white/10 pt-1.5 text-xs font-bold text-amber-200">
                Unlocked: {rewards.newlyUnlockedAchievements.map((a) => a.title).join(', ')}
              </div>
            )}
          </div>
        )}

        <div className="flex w-full gap-2">
          <button
            type="button"
            disabled={!hasReplay}
            onClick={onStartReplay}
            className="forza-btn flex-1 cursor-pointer rounded-xl border border-white/15 bg-white/5 py-2 font-hud text-sm font-bold tracking-wider text-cyan-200 italic hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-40"
          >
            WATCH REPLAY
          </button>
          <button
            type="button"
            onClick={onEnterPhoto}
            className="forza-btn flex-1 cursor-pointer rounded-xl border border-white/15 bg-white/5 py-2 font-hud text-sm font-bold tracking-wider text-slate-200 italic hover:bg-white/15"
          >
            PHOTO MODE
          </button>
        </div>

        <div className="flex w-full gap-2.5">
          <button
            type="button"
            onClick={onOpenGarage}
            className="forza-btn flex-1 cursor-pointer rounded-xl border border-white/20 bg-white/10 py-3 font-hud text-xl font-bold tracking-wider text-amber-300/90 italic hover:bg-white/20"
          >
            3D GARAGE
          </button>
          <button
            type="button"
            data-start="true"
            onClick={onRestart}
            className="forza-btn flex-1 cursor-pointer rounded-xl bg-[#ff6414] py-3 font-hud text-xl font-extrabold tracking-wider text-[#ece8e1] italic hover:bg-[#ff7a33]"
          >
            RACE AGAIN
          </button>
        </div>
      </div>
    </div>
  );
}
