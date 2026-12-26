import React, { useState } from 'react';
import { formatCredits, formatPrecisionTime, formatTime } from '../game/formatters';
import { MAP_CATALOG } from '../game/maps';
import { ACHIEVEMENT_CATALOG } from '../game/progression/career';
import { SaveDataV2, xpRequiredForLevel } from '../game/storage/saveSchema';

interface CareerModalProps {
  save: SaveDataV2;
  onClose: () => void;
}

export function CareerModal({ save, onClose }: CareerModalProps) {
  const [tab, setTab] = useState<'overview' | 'achievements' | 'records'>('overview');

  const currLvlXp = xpRequiredForLevel(save.level);
  const nextLvlXp = xpRequiredForLevel(save.level + 1);
  const xpProgress = Math.max(0, Math.min(1, (save.xp - currLvlXp) / Math.max(1, nextLvlXp - currLvlXp)));
  const unlockedCount = ACHIEVEMENT_CATALOG.filter((a) => save.achievements[a.id]?.unlockedAt).length;

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/70 p-4">
      <div
        role="dialog"
        aria-label="Career Log"
        className="forza-panel flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl p-5 sm:p-6"
      >
        <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
          <div>
            <span className="text-xs font-bold tracking-[0.22em] text-amber-300/90 uppercase">
              DRIVER PROFILE · LOCAL SAVE
            </span>
            <h2 className="font-hud text-3xl leading-none font-extrabold text-[#d8dde8] italic sm:text-4xl">
              CAREER &amp; GARAGE LOG
            </h2>
          </div>
          <div className="flex items-center gap-3">
            <div className="text-right">
              <div className="text-[10px] font-bold tracking-wider text-slate-300 uppercase">Balance</div>
              <div className="font-hud text-2xl font-extrabold text-amber-300 italic">
                {formatCredits(save.credits)}
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close career log"
              className="forza-btn cursor-pointer rounded-xl border border-white/20 bg-white/10 px-4 py-2 font-hud text-lg font-bold text-[#d8dde8] hover:bg-white/20"
            >
              CLOSE
            </button>
          </div>
        </div>

        {/* Driver Level & XP Bar */}
        <div className="mt-4 rounded-xl border border-white/12 bg-white/5 p-3.5">
          <div className="flex items-center justify-between text-xs font-bold tracking-wider uppercase">
            <span className="text-[#ff6414]">Driver Level {save.level}</span>
            <span className="text-slate-300">
              {save.xp.toLocaleString()} / {nextLvlXp.toLocaleString()} XP
            </span>
          </div>
          <div className="mt-2 h-2.5 w-full overflow-hidden rounded-sm bg-black/55">
            <div
              className="h-full bg-[#ff6414]"
              style={{ width: `${Math.round(xpProgress * 100)}%` }}
            />
          </div>
        </div>

        {/* Sub-navigation Tabs */}
        <div className="mt-4 flex gap-2 border-b border-white/10 pb-3">
          {(
            [
              { id: 'overview', label: 'Career Stats' },
              { id: 'achievements', label: `Achievements (${unlockedCount}/${ACHIEVEMENT_CATALOG.length})` },
              { id: 'records', label: 'Track Records' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`forza-btn cursor-pointer rounded-lg border px-3.5 py-1.5 text-xs font-extrabold tracking-wider uppercase ${
                tab === t.id
                  ? 'border-[#ff6414] bg-[#ff6414]/25 text-[#d8dde8]'
                  : 'border-white/12 bg-white/5 text-slate-300 hover:border-white/30'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="mt-4 flex-1 overflow-y-auto pr-1">
          {tab === 'overview' && (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {[
                { label: 'Events Run', value: save.stats.racesStarted.toString() },
                { label: 'Victories', value: save.stats.racesWon.toString() },
                { label: 'Podiums', value: save.stats.podiums.toString() },
                { label: 'Top Speed', value: `${save.stats.bestTopSpeedMph} MPH` },
                { label: 'Career Drift', value: save.stats.totalDriftScore.toLocaleString() },
                { label: 'Distance Driven', value: `${save.stats.totalDistanceKm.toFixed(1)} KM` },
                { label: 'Clean Events', value: save.stats.cleanRaces.toString() },
                { label: 'Blockades Broken', value: save.stats.blockadesShattered.toString() },
                { label: 'Cars Unlocked', value: `${save.unlockedCars.length}/4` },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-xl border border-white/12 bg-white/5 px-3.5 py-3"
                >
                  <div className="text-[10px] font-bold tracking-widest text-slate-300 uppercase">
                    {stat.label}
                  </div>
                  <div className="font-hud mt-0.5 text-2xl font-extrabold text-[#d8dde8] italic">
                    {stat.value}
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === 'achievements' && (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {ACHIEVEMENT_CATALOG.map((ach) => {
                const st = save.achievements[ach.id];
                const unlocked = Boolean(st?.unlockedAt);
                const prog = Math.min(ach.target, st?.progress ?? 0);
                const pct = Math.round((prog / ach.target) * 100);
                return (
                  <div
                    key={ach.id}
                    className={`rounded-xl border p-3 ${
                      unlocked
                        ? 'border-amber-300/45 bg-amber-400/10'
                        : 'border-white/12 bg-white/5 opacity-80'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-hud text-base font-extrabold tracking-wide text-[#d8dde8] italic">
                          {ach.title}
                        </div>
                        <p className="mt-0.5 text-xs text-slate-300">{ach.description}</p>
                      </div>
                      <span
                        className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-extrabold uppercase ${
                          unlocked
                            ? 'bg-amber-300/20 text-amber-300'
                            : 'bg-white/10 text-slate-300'
                        }`}
                      >
                        +{ach.rewardCredits} CR
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-sm bg-black/50">
                      <div
                        className={`h-full ${unlocked ? 'bg-amber-300' : 'bg-[#ff6414]'}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'records' && (
            <div className="flex flex-col gap-2.5">
              {MAP_CATALOG.map((mp) => {
                const rec = save.trackRecords[mp.id];
                return (
                  <div
                    key={mp.id}
                    className="flex flex-col gap-2 rounded-xl border border-white/12 bg-white/5 p-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <div className="text-[10px] font-bold tracking-wider text-amber-300 uppercase">
                        {mp.badge}
                      </div>
                      <div className="font-hud text-xl font-extrabold text-[#d8dde8] italic">
                        {mp.name}
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-4 text-right">
                      <div>
                        <div className="text-[10px] font-bold text-slate-300 uppercase">Best Race</div>
                        <div className="font-hud text-lg font-extrabold text-[#d8dde8]">
                          {rec?.bestRaceTime ? formatTime(rec.bestRaceTime) : '--'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] font-bold text-slate-300 uppercase">Best Lap</div>
                        <div className="font-hud text-lg font-extrabold text-cyan-300">
                          {rec?.bestLapTime ? formatPrecisionTime(rec.bestLapTime) : '--'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] font-bold text-slate-300 uppercase">Best Drift</div>
                        <div className="font-hud text-lg font-extrabold text-amber-300">
                          {rec?.bestDriftScore ? rec.bestDriftScore.toLocaleString() : '0'}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
