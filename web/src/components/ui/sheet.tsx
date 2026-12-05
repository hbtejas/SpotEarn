import * as React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

export const Sheet = DialogPrimitive.Root;
export const SheetTrigger = DialogPrimitive.Trigger;
export const SheetClose = DialogPrimitive.Close;

export const SheetContent = React.forwardRef<React.ElementRef<typeof DialogPrimitive.Content>, React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & { side?: 'bottom' | 'right' }>(({ className, children, side = 'bottom', ...props }, ref) => (
  <DialogPrimitive.Portal>
    <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-[#1F1F1F]/30 backdrop-blur-sm" />
    <DialogPrimitive.Content
      ref={ref}
      className={cn(
        'fixed z-50 border-border bg-card shadow-lift focus:outline-none',
        side === 'bottom' ? 'inset-x-0 bottom-0 max-h-[90dvh] overflow-y-auto rounded-t-[28px] border-t p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]' : 'inset-y-0 right-0 w-[88vw] max-w-md overflow-y-auto border-l p-5',
        className
      )}
      {...props}
    >
      <div className={cn(side === 'bottom' && 'mx-auto mb-4 h-1.5 w-12 rounded-pill bg-border')} />
      {children}
      <DialogPrimitive.Close className="absolute right-4 top-4 grid h-9 w-9 place-items-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground" aria-label="Close">
        <X size={18} />
      </DialogPrimitive.Close>
    </DialogPrimitive.Content>
  </DialogPrimitive.Portal>
));
SheetContent.displayName = 'SheetContent';
export const SheetTitle = DialogPrimitive.Title;
