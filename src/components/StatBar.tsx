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
    <div className="flex items-center gap-2.5">
      <span className="w-12 text-[10px] font-semibold tracking-[0.14em] text-slate-300/85 uppercase">
        {label}
      </span>
      <div className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
        <div
          className="h-full origin-left rounded-full transition-transform duration-300"
          style={{ transform: `scaleX(${basePct / 100})`, backgroundColor: color }}
        />
        {bonus > 0 && (
          <div
            className="absolute inset-y-0 rounded-r-full transition-all duration-300"
            style={{
              width: `${totalPct - basePct}%`,
              left: `${basePct}%`,
              backgroundColor: '#38bdf8',
            }}
          />
        )}
      </div>
      <span className="font-display w-7 text-right text-xs font-bold text-slate-100">
        {Math.round(totalPct)}
      </span>
    </div>
  );
}
