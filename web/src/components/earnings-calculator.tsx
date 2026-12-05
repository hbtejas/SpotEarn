import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { IndianRupee } from 'lucide-react';
import { Slider } from '@/components/ui/slider';
import { cn } from '@/lib/utils';
import { useI18n } from '@/lib/i18n';

export function EarningsCalculator({ compact = false }: { compact?: boolean }) {
  const { t } = useI18n();
  const [price, setPrice] = useState(150);
  const [days, setDays] = useState(20);
  const gross = useMemo(() => price * days, [price, days]);
  const host = Math.round(gross * 0.88);
  return (
    <div className={cn('grid gap-6 rounded-xl border border-border bg-card p-5 sm:p-7 md:grid-cols-[1fr_.8fr]', compact && 'p-4')}>
      <div className="space-y-6">
        <div>
          <div className="mb-3 flex items-center justify-between"><label className="text-sm font-bold">{t('pricePerDay')}</label><span className="rounded-pill bg-secondary px-3 py-1 text-sm font-extrabold">₹{price}</span></div>
          <Slider min={50} max={300} step={10} value={[price]} onValueChange={(value) => setPrice(value[0] || 50)} aria-label="Price per day" />
          <div className="mt-2 flex justify-between text-[10px] text-muted-foreground"><span>₹50</span><span>₹300</span></div>
        </div>
        <div>
          <div className="mb-3 flex items-center justify-between"><label className="text-sm font-bold">{t('daysListedMonth')}</label><span className="rounded-pill bg-secondary px-3 py-1 text-sm font-extrabold">{days} days</span></div>
          <Slider min={1} max={30} step={1} value={[days]} onValueChange={(value) => setDays(value[0] || 1)} aria-label="Days listed per month" />
          <div className="mt-2 flex justify-between text-[10px] text-muted-foreground"><span>1 day</span><span>30 days</span></div>
        </div>
      </div>
      <motion.div key={host} initial={{ opacity: 0.6, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex flex-col justify-center rounded-xl bg-primary p-5 text-primary-foreground sm:p-7">
        <p className="text-xs font-bold uppercase tracking-[.14em]">{t('estimatedHostEarning')}</p>
        <p className="mt-2 flex items-center font-extrabold tracking-[-.05em] text-4xl sm:text-5xl"><IndianRupee size={32} strokeWidth={3} />{host.toLocaleString('en-IN')}</p>
        <p className="mt-2 text-xs text-primary-foreground/80">{t('afterPlatformFee')}</p>
        <div className="mt-4 flex justify-between border-t border-black/15 pt-3 text-xs"><span>{t('grossParkingSales')}</span><strong>₹{gross.toLocaleString('en-IN')}</strong></div>
      </motion.div>
    </div>
  );
}
