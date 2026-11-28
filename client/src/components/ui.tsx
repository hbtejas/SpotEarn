import React, { InputHTMLAttributes, ReactNode, TextareaHTMLAttributes, useEffect, useId, useRef } from 'react';
import * as SelectPrimitive from '@radix-ui/react-select';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, ChevronDown, Loader2, X } from 'lucide-react';
import { cn } from '../lib/cn';

type BtnProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
};

export function Button({ variant = 'primary', size = 'md', className, children, loading, disabled, type, ...props }: BtnProps) {
  return (
    <button
      type={type || 'button'}
      aria-busy={loading || undefined}
      disabled={disabled || loading}
      className={cn(
        'btn',
        variant === 'primary' && 'btn-primary',
        variant === 'secondary' && 'btn-secondary',
        variant === 'ghost' && 'btn-ghost',
        variant === 'danger' && 'btn-danger',
        size === 'sm' && 'min-h-[44px] px-4 text-[13px]',
        size === 'lg' && 'min-h-[60px] px-8 text-[17px]',
        className
      )}
      {...props}
    >
      {loading && <Loader2 size={17} className="animate-spin" aria-hidden="true" />}
      {children}
    </button>
  );
}

export function Card({ className, children, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('card', className)} {...props}>{children}</div>;
}

type BadgeTone = 'neutral' | 'yellow' | 'green' | 'red' | 'blue' | 'dark';

export function Badge({ children, tone = 'neutral', className }: { children: ReactNode; tone?: BadgeTone; className?: string }) {
  const tones: Record<BadgeTone, string> = {
    neutral: 'border-line bg-surface text-ink-2',
    yellow: 'border-accent bg-tint text-black',
    green: 'border-accent bg-accent text-black',
    red: 'border-black bg-surface text-black border-dashed',
    blue: 'border-line-soft bg-tint text-ink-2',
    dark: 'border-black bg-black text-on-dark',
  };
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-2xl border px-3 py-1.5 font-display text-[11px] font-bold', tones[tone], className)}>
      {children}
    </span>
  );
}

export const Input = React.forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(({ className, ...props }, ref) => (
  <input ref={ref} className={cn('input', className)} {...props} />
));
Input.displayName = 'Input';

export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn('input min-h-[112px] resize-y py-3', className)} {...props} />;
}

export function Select({
  value,
  onChange,
  children,
  className,
  id,
  disabled,
  placeholder,
  'aria-label': ariaLabel,
}: {
  value?: string;
  onChange?: (event: { target: { value: string } }) => void;
  children?: ReactNode;
  className?: string;
  id?: string;
  disabled?: boolean;
  placeholder?: string;
  'aria-label'?: string;
}) {
  const options: { value: string; label: string }[] = [];
  React.Children.forEach(children, (child) => {
    if (!React.isValidElement(child)) return;
    const props = child.props as { value?: string; children?: ReactNode };
    const label = React.Children.toArray(props.children).join('');
    const optionValue = props.value !== undefined ? String(props.value) : label;
    options.push({ value: optionValue === '' ? '__empty__' : optionValue, label: label || optionValue });
  });
  const normalizedValue = value === '' ? '__empty__' : value;

  return (
    <SelectPrimitive.Root
      value={normalizedValue}
      onValueChange={(next) => onChange?.({ target: { value: next === '__empty__' ? '' : next } })}
      disabled={disabled}
    >
      <SelectPrimitive.Trigger
        id={id}
        aria-label={ariaLabel}
        className={cn('group input flex items-center justify-between gap-2 text-left', className)}
      >
        <SelectPrimitive.Value placeholder={placeholder || options[0]?.label || 'Select'} />
        <SelectPrimitive.Icon asChild>
          <ChevronDown size={16} className="shrink-0 text-ink-2 transition-transform duration-150 group-data-[state=open]:rotate-180" aria-hidden="true" />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal>
        <SelectPrimitive.Content
          position="popper"
          sideOffset={6}
          collisionPadding={12}
          className="z-[130] max-h-72 min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-lg border border-line bg-surface p-1 shadow-xl"
        >
          <SelectPrimitive.Viewport>
            {options.map((option) => (
              <SelectPrimitive.Item
                key={option.value}
                value={option.value}
                className="relative flex min-h-[40px] cursor-pointer select-none items-center rounded-lg py-2 pl-3 pr-9 text-[13px] font-bold text-ink-2 outline-none data-[highlighted]:bg-tint data-[highlighted]:text-black data-[state=checked]:bg-black data-[state=checked]:text-on-dark"
              >
                <SelectPrimitive.ItemText>{option.label}</SelectPrimitive.ItemText>
                <SelectPrimitive.ItemIndicator className="absolute right-3 inline-flex">
                  <Check size={14} aria-hidden="true" />
                </SelectPrimitive.ItemIndicator>
              </SelectPrimitive.Item>
            ))}
          </SelectPrimitive.Viewport>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}

export function Switch({ checked, onChange, labels, disabled }: { checked: boolean; onChange: (v: boolean) => void; labels?: [string, string]; disabled?: boolean }) {
  const left = labels?.[0] || 'Not listed';
  const right = labels?.[1] || 'Listed';
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={`${left} / ${right}`}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative flex h-16 w-full max-w-[264px] items-center rounded-2xl border p-1 transition-colors disabled:opacity-50',
        checked ? 'border-accent bg-tint' : 'border-line bg-surface'
      )}
    >
      <motion.span
        layout
        className={cn('absolute top-1 h-14 w-[calc(50%-4px)] rounded-xl', checked ? 'left-[calc(50%+1px)] bg-accent' : 'left-1 bg-black')}
        transition={{ type: 'spring', stiffness: 500, damping: 38 }}
      />
      <span className={cn('relative z-10 flex-1 text-center font-display text-[11px] font-bold', !checked ? 'text-on-dark' : 'text-ink-2')}>{left}</span>
      <span className={cn('relative z-10 flex-1 text-center font-display text-[11px] font-bold', checked ? 'text-black' : 'text-ink-2')}>{right}</span>
    </button>
  );
}

export function Range({ value, onChange, min, max, step = 1, label }: { value: number; onChange: (v: number) => void; min: number; max: number; step?: number; label?: string }) {
  const id = useId();
  return (
    <input
      id={id}
      aria-label={label}
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="h-2 w-full cursor-pointer appearance-none rounded-2xl bg-line accent-accent"
    />
  );
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title?: string; children: ReactNode; wide?: boolean }) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    previousFocus.current = document.activeElement as HTMLElement;
    const node = dialogRef.current;
    const focusables = node?.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
    focusables?.[0]?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
      previousFocus.current?.focus?.();
    };
  }, [open]);

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') { onClose(); return; }
    if (event.key !== 'Tab') return;
    const node = dialogRef.current;
    if (!node) return;
    const focusables = [...node.querySelectorAll<HTMLElement>('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')];
    if (focusables.length === 0) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[100] flex items-end justify-center p-0 sm:items-center sm:p-4"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <div className="absolute inset-0 bg-black/50" onClick={onClose} aria-hidden="true" />
          <motion.div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={title ? titleId : undefined}
            tabIndex={-1}
            onKeyDown={onKeyDown}
            initial={{ y: 32, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 24, opacity: 0 }}
            transition={{ duration: 0.25 }}
            className={cn('relative z-10 max-h-[90vh] w-full overflow-y-auto rounded-t-3xl border border-line bg-surface p-5 shadow-xl sm:rounded-3xl sm:p-6', wide ? 'sm:max-w-2xl' : 'sm:max-w-md')}
          >
            <div className="mb-5 flex items-start justify-between gap-4">
              {title && <h2 id={titleId} className="font-display text-xl font-bold">{title}</h2>}
              <button onClick={onClose} className="ml-auto grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-line text-ink-2 hover:bg-tint hover:text-black" aria-label="Close dialog">
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn('animate-spin text-accent', className)} size={20} aria-hidden="true" />;
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('skeleton rounded-2xl', className)} />;
}

export function EmptyState({ icon, title, body, action }: { icon?: ReactNode; title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-card border border-line bg-surface px-6 py-12 text-center">
      {icon && <div className="mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-tint text-accent">{icon}</div>}
      <p className="font-display text-lg font-bold">{title}</p>
      {body && <p className="mt-2 max-w-sm text-[15px] text-ink-2">{body}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Tabs({ tabs, active, onChange, className }: { tabs: { id: string; label: string }[]; active: string; onChange: (id: string) => void; className?: string }) {
  const onKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    let next = index;
    if (e.key === 'ArrowRight') next = (index + 1) % tabs.length;
    if (e.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length;
    if (e.key === 'Home') next = 0;
    if (e.key === 'End') next = tabs.length - 1;
    onChange(tabs[next].id);
    const parent = e.currentTarget.parentElement;
    if (parent) (parent.children[next] as HTMLElement)?.focus();
  };
  return (
    <div role="tablist" className={cn('no-scrollbar flex gap-1 overflow-x-auto rounded-2xl border border-line bg-surface p-1', className)}>
      {tabs.map((tab, index) => {
        const selected = active === tab.id;
        return (
          <button
            key={tab.id}
            role="tab"
            type="button"
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(tab.id)}
            onKeyDown={(e) => onKeyDown(e, index)}
            className={cn('relative shrink-0 rounded-xl px-4 py-2.5 font-display text-[13px] font-bold transition-colors', selected ? 'text-on-dark' : 'text-ink-2 hover:text-black')}
          >
            {selected && <motion.span layoutId="tab-bg" className="absolute inset-0 rounded-xl bg-black" transition={{ type: 'spring', stiffness: 400, damping: 32 }} />}
            <span className="relative">{tab.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function Stepper({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol className="flex items-center gap-2" aria-label="Progress">
      {steps.map((step, i) => {
        const done = i < current;
        const active = i === current;
        return (
          <li key={step} className="flex flex-1 items-center gap-2">
            <span
              aria-current={active ? 'step' : undefined}
              className={cn('grid h-7 w-7 shrink-0 place-items-center rounded-2xl border font-display text-[11px] font-bold',
                done && 'border-accent bg-accent text-black',
                active && 'border-black bg-black text-on-dark',
                !done && !active && 'border-line bg-surface text-ink-2')}
            >
              {done ? <Check size={13} aria-hidden="true" /> : i + 1}
            </span>
            <span className={cn('hidden text-[11px] font-bold sm:block', active ? 'text-black' : 'text-ink-2')}>{step}</span>
            {i < steps.length - 1 && <span className={cn('h-px flex-1', done ? 'bg-accent' : 'bg-line')} aria-hidden="true" />}
          </li>
        );
      })}
    </ol>
  );
}

export function FieldError({ children }: { children?: ReactNode }) {
  if (!children) return null;
  return <p role="alert" className="mt-1.5 flex items-center gap-1 text-[11px] font-bold text-black">! {children}</p>;
}
