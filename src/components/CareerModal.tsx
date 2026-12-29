import { useRef, useState } from 'react';
import { Award, CheckCircle2, Flame, Infinity as InfinityIcon, Trophy, X } from 'lucide-react';
import { CAR_CATALOG } from '../game/cars';
import { formatPrecisionTime, formatTime } from '../game/formatters';
import { MAP_CATALOG } from '../game/maps';
import {
  ACHIEVEMENT_CATALOG,
  DRIVER_TITLES,
  getDailyChallenges,
} from '../game/progression/career';
import { SaveDataV2, xpRequiredForLevel } from '../game/storage/saveSchema';
import { useModalFocus } from '../hooks/useModalFocus';

interface CareerModalProps {
  save: SaveDataV2;
  onSelectTitle?: (titleId: string) => void;
  onClose: () => void;
}

type CareerTab = 'overview' | 'daily' | 'achievements' | 'titles' | 'records';

export function CareerModal({ save, onSelectTitle, onClose }: CareerModalProps) {
  const [tab, setTab] = useState<CareerTab>('overview');
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useModalFocus(dialogRef, { onClose });

  const currLvlXp = xpRequiredForLevel(save.level);
  const nextLvlXp = xpRequiredForLevel(save.level + 1);
  const xpProgress = Math.max(0, Math.min(1, (save.xp - currLvlXp) / Math.max(1, nextLvlXp - currLvlXp)));
  const unlockedCount = ACHIEVEMENT_CATALOG.filter((a) => save.achievements[a.id]?.unlockedAt).length;
  const dailies = getDailyChallenges(save);
  const dailyDone = dailies.filter((d) => d.completed).length;

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Career Log"
        tabIndex={-1}
        className="glass-panel-strong animate-glass-in flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl p-5 select-text sm:p-6"
      >
        <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
          <div>
            <span className="text-xs font-semibold tracking-[0.16em] text-amber-300/90 uppercase">
              Driver Progression · Local Save
            </span>
            <h2 className="font-display mt-0.5 text-2xl leading-none font-bold text-white sm:text-3xl">
              Career &amp; Records
            </h2>
          </div>
          <div className="flex items-center gap-3">
            <div className="text-right">
              <div className="text-[9px] font-semibold tracking-wider text-slate-400 uppercase">Balance</div>
              <div className="font-display flex items-center justify-end gap-1 text-lg font-bold text-cyan-300">
                <InfinityIcon className="h-4 w-4" />
                <span>CR</span>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close career log"
              className="glass-btn flex cursor-pointer items-center justify-center rounded-xl p-2"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Driver Level & XP Bar */}
        <div className="glass-card mt-4 rounded-xl p-3.5">
          <div className="flex items-center justify-between text-xs font-semibold">
            <span className="flex items-center gap-1.5 text-amber-300">
              <Trophy className="h-3.5 w-3.5" />
              Level {save.level}
            </span>
            <span className="font-display text-slate-300">
              {save.xp.toLocaleString()} / {nextLvlXp.toLocaleString()} XP
            </span>
          </div>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-amber-500 to-orange-400 transition-all duration-300"
              style={{ width: `${Math.round(xpProgress * 100)}%` }}
            />
          </div>
        </div>

        {/* Tabs */}
        <div className="glass-scroll mt-4 flex gap-1.5 overflow-x-auto border-b border-white/10 pb-3">
          {(
            [
              { id: 'overview', label: 'Stats' },
              { id: 'daily', label: `Daily (${dailyDone}/${dailies.length})` },
              { id: 'achievements', label: `Achievements (${unlockedCount}/${ACHIEVEMENT_CATALOG.length})` },
              { id: 'titles', label: 'Titles' },
              { id: 'records', label: `Records (${MAP_CATALOG.length})` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`shrink-0 cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                tab === t.id ? 'glass-card-active text-white' : 'glass-card text-slate-300'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="glass-scroll mt-4 flex-1 overflow-y-auto pr-1">
          {tab === 'overview' && (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {[
                { label: 'Events Run', value: save.stats.racesStarted.toString() },
                { label: 'Victories', value: save.stats.racesWon.toString() },
                { label: 'Podiums', value: save.stats.podiums.toString() },
                { label: 'Championships', value: save.stats.championshipsWon.toString() },
                { label: 'Sprint Wins', value: save.stats.sprintsWon.toString() },
                { label: 'Top Speed', value: `${save.stats.bestTopSpeedMph} MPH` },
                { label: 'Career Drift', value: save.stats.totalDriftScore.toLocaleString() },
                { label: 'Distance Driven', value: `${save.stats.totalDistanceKm.toFixed(1)} KM` },
                { label: 'Clean Events', value: save.stats.cleanRaces.toString() },
                { label: 'Barriers Broken', value: save.stats.blockadesShattered.toString() },
                { label: 'Garage Access', value: `${CAR_CATALOG.length}/${CAR_CATALOG.length} Cars` },
                { label: 'Circuits', value: `${MAP_CATALOG.length} Maps` },
              ].map((stat) => (
                <div key={stat.label} className="glass-card rounded-xl px-3.5 py-3">
                  <div className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                    {stat.label}
                  </div>
                  <div className="font-display mt-0.5 text-xl font-bold text-white">
                    {stat.value}
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === 'daily' && (
            <div className="flex flex-col gap-2.5">
              {dailies.map((ch) => {
                const pct = Math.min(100, Math.round((ch.progress / Math.max(1, ch.target)) * 100));
                return (
                  <div
                    key={ch.id}
                    className={`rounded-xl border p-3.5 ${
                      ch.completed
                        ? 'border-emerald-400/40 bg-emerald-500/10'
                        : 'glass-card'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-2.5">
                        {ch.completed ? (
                          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
                        ) : (
                          <Flame className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
                        )}
                        <div>
                          <div className="text-sm font-bold text-white">{ch.title}</div>
                          <p className="mt-0.5 text-xs text-slate-300">{ch.description}</p>
                        </div>
                      </div>
                      <span className="font-display shrink-0 rounded-md bg-cyan-400/15 px-2 py-0.5 text-[11px] font-bold text-cyan-200">
                        +{ch.xpReward} XP
                      </span>
                    </div>
                    <div className="mt-2.5 flex items-center gap-2.5">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
                        <div
                          className={`h-full rounded-full ${ch.completed ? 'bg-emerald-400' : 'bg-amber-400'}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="font-display text-[11px] font-semibold text-slate-300">
                        {ch.progress} / {ch.target}
                      </span>
                    </div>
                  </div>
                );
              })}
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
                        ? 'border-amber-300/40 bg-amber-400/10'
                        : 'glass-card opacity-85'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-bold text-white">{ach.title}</div>
                        <p className="mt-0.5 text-xs text-slate-300">{ach.description}</p>
                      </div>
                      <span
                        className={`font-display shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                          unlocked ? 'bg-amber-300/20 text-amber-200' : 'bg-white/10 text-slate-300'
                        }`}
                      >
                        +{ach.xpReward} XP
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                      <div
                        className={`h-full rounded-full ${unlocked ? 'bg-amber-300' : 'bg-amber-500'}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'titles' && (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {DRIVER_TITLES.map((t) => {
                const unlocked = t.isUnlocked(save);
                const selected = save.selectedTitleId === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    disabled={!unlocked || !onSelectTitle}
                    onClick={() => unlocked && onSelectTitle?.(t.id)}
                    className={`flex items-center justify-between rounded-xl border p-3 text-left transition-all ${
                      selected
                        ? 'glass-card-active'
                        : unlocked
                        ? 'glass-card cursor-pointer'
                        : 'border-white/8 bg-white/2 opacity-50'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <Award className={`h-4 w-4 ${unlocked ? 'text-amber-300' : 'text-slate-500'}`} />
                      <div>
                        <div className="text-sm font-bold text-white">{t.label}</div>
                        <div className="text-[11px] text-slate-400">{t.requirementText}</div>
                      </div>
                    </div>
                    <span className="text-[10px] font-semibold tracking-wider text-amber-200 uppercase">
                      {selected ? 'Equipped' : unlocked ? 'Equip' : 'Locked'}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {tab === 'records' && (
            <div className="flex flex-col gap-2">
              {MAP_CATALOG.map((mp) => {
                const rec = save.trackRecords[mp.id];
                return (
                  <div
                    key={mp.id}
                    className="glass-card flex flex-col gap-2 rounded-xl p-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <div className="text-[9px] font-semibold tracking-wider text-amber-300/90 uppercase">
                        {mp.badge}
                      </div>
                      <div className="text-sm font-bold text-white">{mp.name}</div>
                    </div>
                    <div className="grid grid-cols-3 gap-4 text-right">
                      <div>
                        <div className="text-[9px] font-semibold text-slate-400 uppercase">Best Race</div>
                        <div className="font-display text-sm font-bold text-white">
                          {rec?.bestRaceTime ? formatTime(rec.bestRaceTime) : '--'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[9px] font-semibold text-slate-400 uppercase">Best Lap</div>
                        <div className="font-display text-sm font-bold text-cyan-300">
                          {rec?.bestLapTime ? formatPrecisionTime(rec.bestLapTime) : '--'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[9px] font-semibold text-slate-400 uppercase">Best Drift</div>
                        <div className="font-display text-sm font-bold text-amber-300">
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
