import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useI18n } from '@/lib/i18n';
import { classifySupabaseError } from '@/lib/supabase-errors';

export function QueryError({ error, onRetry, retrying = false, configError }: { error?: unknown; onRetry?: () => void; retrying?: boolean; configError?: string | null }) {
  const { t } = useI18n();
  const friendly = classifySupabaseError(error || configError, configError);
  return (
    <div role="alert" className="rounded-xl border border-danger/30 bg-danger/5 p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-danger/10 text-danger"><AlertTriangle size={19} /></span>
        <div className="min-w-0 flex-1">
          <h2 className="font-extrabold">{t(friendly.titleKey)}</h2>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">{t(friendly.bodyKey)}</p>
          {onRetry && <Button type="button" variant="outline" size="sm" className="mt-4" onClick={onRetry} disabled={retrying}><RefreshCw size={14} className={retrying ? 'animate-spin' : ''} />{retrying ? t('loading') : t('retryInventory')}</Button>}
        </div>
      </div>
    </div>
  );
}
