import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, Clock3, ExternalLink, Loader2, XCircle } from 'lucide-react';
import { api, getErrorMessage } from '../lib/api';
import { INR } from '../lib/format';
import { Button, Spinner } from './ui';
import type { YoupiOrder } from '../lib/types';
import { cn } from '../lib/cn';

const PENDING = new Set(['CREATED', 'PENDING', 'OBSERVED']);

export default function YoupiCheckoutModal({ order, onClose, onSettled }: { order: YoupiOrder | null; onClose: () => void; onSettled?: (order: YoupiOrder) => void }) {
  const [current, setCurrent] = useState<YoupiOrder | null>(order);
  const [error, setError] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const settled = useRef(false);

  useEffect(() => { setCurrent(order); setError(''); settled.current = false; }, [order?._id]);

  useEffect(() => {
    if (!current || !PENDING.has(current.status)) return;
    let stopped = false;
    const poll = async () => {
      try {
        const { data } = await api.get(`/payments/youpi/orders/${current.orderId}`);
        if (stopped) return;
        setCurrent(data);
        if (data.status === 'RECONCILED' && !settled.current) {
          settled.current = true;
          onSettled?.(data);
        }
      } catch (err) {
        if (!stopped) setError(getErrorMessage(err));
      }
    };
    poll();
    const timer = setInterval(poll, 2500);
    return () => { stopped = true; clearInterval(timer); };
  }, [current?.orderId, current?.status]);

  const cancel = async () => {
    if (!current || !PENDING.has(current.status)) { onClose(); return; }
    setCancelling(true);
    try {
      const { data } = await api.post(`/payments/youpi/orders/${current.orderId}/cancel`);
      setCurrent(data);
    } catch (err) { setError(getErrorMessage(err)); }
    finally { setCancelling(false); }
  };

  const status = current?.status || 'PENDING';
  const isSuccess = status === 'RECONCILED';
  const isFailure = ['FAILED', 'EXPIRED', 'CANCELLED'].includes(status);

  return (
    <AnimatePresence>
      {order && (
        <motion.div className="fixed inset-0 z-[120] flex items-end justify-center bg-black/60 sm:items-center sm:p-5" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="absolute inset-0" onClick={onClose} aria-hidden="true" />
          <motion.section
            role="dialog"
            aria-modal="true"
            aria-label="YouPI payment checkout"
            initial={{ y: 30, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 30, opacity: 0 }}
            className="relative z-10 flex h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-t-card border border-line bg-surface shadow-xl sm:h-[88vh] sm:rounded-card"
          >
            <header className="flex items-start justify-between gap-3 border-b border-line p-4 md:p-5">
              <div>
                <p className="eyebrow text-accent">Secure UPI checkout</p>
                <h2 className="mt-1 font-display text-xl font-bold">Complete payment</h2>
                <p className="mt-0.5 text-[11px] text-ink-2">{current?.purpose === 'wallet_topup' ? 'Wallet top-up' : 'Parking booking'} · Order {current?.orderId}</p>
              </div>
              <div className="text-right">
                <p className="font-display text-2xl font-bold">{INR(current?.amount || 0)}</p>
                <BadgeStatus status={status} />
              </div>
            </header>

            {isSuccess ? (
              <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
                <CheckCircle2 size={52} className="text-accent" aria-hidden="true" />
                <h3 className="mt-4 font-display text-2xl font-bold">Payment reconciled</h3>
                <p className="mt-2 max-w-sm text-[15px] text-ink-2">Your UPI payment has been verified against the gateway settlement.</p>
                {current?.utr && <p className="mt-3 rounded-xl border border-accent bg-tint px-3 py-2 font-display text-[11px] font-bold">UTR {current.utr}</p>}
                <Button className="mt-5" onClick={onClose}>Done</Button>
              </div>
            ) : isFailure ? (
              <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
                <XCircle size={52} className="text-black" aria-hidden="true" />
                <h3 className="mt-4 font-display text-2xl font-bold">{status === 'CANCELLED' ? 'Payment cancelled' : status === 'EXPIRED' ? 'Payment expired' : 'Payment failed'}</h3>
                <p className="mt-2 max-w-sm text-[15px] text-ink-2">No booking or wallet credit is applied unless the gateway reconciliation succeeds.</p>
                <Button className="mt-5" onClick={onClose}>Close</Button>
              </div>
            ) : (
              <>
                <div className="flex items-center gap-3 border-b border-line bg-canvas px-4 py-3 text-[12px] md:px-5">
                  {status === 'OBSERVED' ? <Clock3 size={16} className="shrink-0 text-accent" /> : <Loader2 size={16} className="shrink-0 animate-spin text-accent" />}
                  <p className="flex-1 font-bold">
                    {status === 'OBSERVED' ? 'Payment detected. Waiting for bank reconciliation — do not pay again.' : 'Waiting for payment / bank observation…'}
                  </p>
                  {current?.checkoutUrl && <a href={current.checkoutUrl} target="_blank" rel="noreferrer" className="hidden items-center gap-1 font-bold underline underline-offset-4 sm:flex">Open checkout <ExternalLink size={12} /></a>}
                </div>
                <div className="relative min-h-0 flex-1 bg-canvas">
                  {current?.checkoutUrl ? (
                    <iframe title="YouPI secure checkout" src={current.checkoutUrl} className="h-full w-full border-0" allow="payment; clipboard-write" />
                  ) : (
                    <div className="grid h-full place-items-center p-6 text-center text-[15px] text-ink-2">Checkout session is being prepared. Keep this window open or retry from the booking page.</div>
                  )}
                </div>
                {error && <p role="alert" className="border-t border-line bg-surface px-4 py-2 text-[11px] font-bold">{error}</p>}
                <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-line p-3 md:p-4">
                  <p className="text-[10px] text-ink-2">Only a reconciled gateway settlement confirms this payment.</p>
                  <div className="flex gap-2">
                    {current?.checkoutUrl && <Button variant="secondary" size="sm" onClick={() => window.open(current.checkoutUrl!, '_blank', 'noopener,noreferrer')}>Open in new tab</Button>}
                    <Button variant="danger" size="sm" onClick={cancel} disabled={cancelling}>{cancelling ? <Spinner className="h-4 w-4" /> : null} Cancel</Button>
                    <Button variant="secondary" size="sm" onClick={onClose}>Close</Button>
                  </div>
                </footer>
              </>
            )}
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function BadgeStatus({ status }: { status: string }) {
  return <span className={cn('mt-1 inline-flex rounded-2xl border px-2 py-0.5 font-display text-[9px] font-bold', status === 'RECONCILED' ? 'border-accent bg-accent text-black' : status === 'OBSERVED' ? 'border-accent bg-tint text-black' : ['FAILED', 'EXPIRED', 'CANCELLED'].includes(status) ? 'border-black border-dashed text-black' : 'border-line bg-surface text-ink-2')}>{status}</span>;
}
