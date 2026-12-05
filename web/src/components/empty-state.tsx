import { cn } from '@/lib/utils';
import type { ReactNode } from 'react';

export function EmptyState({ icon, title, body, action, className }: { icon?: ReactNode; title: string; body?: string; action?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-col items-center justify-center rounded-xl border border-dashed border-border p-8 text-center', className)}>
      {icon && <div className="mb-3 grid h-12 w-12 place-items-center rounded-full bg-secondary text-primary">{icon}</div>}
      <p className="font-bold">{title}</p>
      {body && <p className="mt-1 max-w-sm text-sm text-muted-foreground">{body}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
