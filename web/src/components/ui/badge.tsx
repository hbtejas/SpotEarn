import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva('inline-flex items-center rounded-pill border px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.08em]', {
  variants: {
    variant: {
      default: 'border-primary/40 bg-primary text-primary-foreground',
      secondary: 'border-border bg-secondary text-foreground',
      success: 'border-success/40 bg-success/15 text-success',
      danger: 'border-destructive/40 bg-destructive/15 text-destructive',
      warning: 'border-primary/40 bg-primary/15 text-primary',
      outline: 'border-border text-muted-foreground',
    },
  },
  defaultVariants: { variant: 'default' },
});

export function Badge({ className, variant, ...props }: React.HTMLAttributes<HTMLDivElement> & VariantProps<typeof badgeVariants>) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />;
}
