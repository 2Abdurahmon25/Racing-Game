export function StatBar({
  label,
  value,
  bonus = 0,
  color,
}: {
  label: string;
  value: number;
  bonus?: number;
  color: string;
}) {
  const basePct = Math.max(0, Math.min(100, value));
  const totalPct = Math.max(0, Math.min(100, value + bonus));
  return (
    <div className="flex items-center gap-2">
      <span className="w-12 text-[11px] font-bold tracking-wider text-slate-300">{label}</span>
      <div className="relative h-2 flex-1 overflow-hidden rounded-sm bg-white/15">
        <div
          className="h-full origin-left transition-transform duration-200"
          style={{ transform: `scaleX(${basePct / 100})`, backgroundColor: color }}
        />
        {bonus > 0 && (
          <div
            className="absolute inset-y-0 left-0 origin-left transition-transform duration-200"
            style={{
              width: `${totalPct - basePct}%`,
              left: `${basePct}%`,
              backgroundColor: '#3ef8ff',
            }}
          />
        )}
      </div>
      <span className="font-hud w-8 text-right text-sm font-bold text-[#d8dde8]">
        {Math.round(totalPct)}
      </span>
    </div>
  );
}
