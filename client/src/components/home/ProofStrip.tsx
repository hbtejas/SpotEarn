import { cn } from '../../lib/cn';

export function ProofStrip({
  loading,
  count,
  rating,
  ratedCount,
}: {
  loading: boolean;
  count: number;
  rating: number | null;
  ratedCount: number;
}) {
  const stats = [
    {
      kicker: 'Live now',
      value: loading ? '—' : String(count),
      label: count === 1 ? 'verified spot near Bengaluru' : 'verified spots near Bengaluru',
    },
    {
      kicker: 'Host rating',
      value: rating != null ? rating.toFixed(1) : '—',
      label: ratedCount ? `from ${ratedCount} rated ${ratedCount === 1 ? 'spot' : 'spots'}` : 'no ratings yet',
    },
    { kicker: 'Driver fee', value: '12%', label: 'platform fee, shown up front' },
    { kicker: 'To list', value: '₹0', label: 'no listing fee for hosts' },
  ];

  return (
    <section aria-label="SpotEarn in numbers" className="border-y border-line bg-surface">
      <div className="mx-auto grid max-w-[1280px] grid-cols-2 md:grid-cols-4">
        {stats.map((stat, index) => (
          <div
            key={stat.kicker}
            className={cn(
              'px-5 py-6 md:px-8 md:py-9',
              index % 2 === 1 && 'border-l border-line',
              index >= 2 && 'border-t border-line md:border-t-0',
              index > 0 && 'md:border-l md:border-line'
            )}
          >
            <p className="eyebrow text-ink-2">{stat.kicker}</p>
            <p className="mt-3 font-display text-[32px] font-bold leading-none tracking-[-0.04em] md:text-[40px]">{stat.value}</p>
            <p className="mt-2 max-w-[22ch] text-[11px] leading-4 text-ink-2">{stat.label}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
