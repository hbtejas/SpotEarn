import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ReceiptText } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { INR } from '../lib/format';
import { useI18n } from '../lib/i18n';
import { PageTransition } from '../components/common';
import { Badge, Button, Card, EmptyState, Spinner } from '../components/ui';
import type { YoupiOrder } from '../lib/types';

function statusTone(status: string): 'neutral' | 'yellow' | 'green' | 'red' {
  if (status === 'RECONCILED') return 'green';
  if (status === 'OBSERVED') return 'yellow';
  if (['FAILED', 'EXPIRED', 'CANCELLED'].includes(status)) return 'red';
  return 'neutral';
}

export default function PaymentsPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { data, isLoading } = useQuery({
    queryKey: ['payment-history'],
    queryFn: async () => (await api.get('/payments/history')).data,
  });
  const payments: YoupiOrder[] = data?.payments || [];

  return (
    <PageTransition>
      <div className="mx-auto max-w-3xl space-y-4">
        <button onClick={() => navigate(-1)} className="flex min-h-[44px] items-center gap-1.5 text-[13px] font-bold text-ink-2 hover:text-black"><ArrowLeft size={15} aria-hidden="true" /> {t('back')}</button>
        <div>
          <p className="eyebrow text-accent">Wallet activity</p>
          <h1 className="section-title mt-2">Payment history</h1>
          <p className="mt-2 text-[15px] text-ink-2">Only reconciled payments are marked successful.</p>
        </div>
        {isLoading && <div className="flex justify-center py-16"><Spinner className="h-8 w-8" /></div>}
        {!isLoading && payments.length === 0 && <EmptyState icon={<ReceiptText size={26} />} title="No payments yet" body="Your booking and wallet payments will appear here." action={<Button size="sm" onClick={() => navigate('/app/search')}>{t('findParking')}</Button>} />}
        <div className="space-y-2">
          {payments.map((payment) => (
            <Card key={payment._id} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <p className="font-display text-[14px] font-bold">{payment.purpose === 'wallet_topup' ? 'Wallet top-up' : 'Parking booking'}</p>
                  <Badge tone={statusTone(payment.status)}>{payment.status}</Badge>
                </div>
                <p className="mt-1 truncate text-[11px] text-ink-2">Order {payment.orderId} {payment.gatewayStatus && `· Gateway ${payment.gatewayStatus}`}</p>
                <p className="mt-0.5 text-[10px] text-ink-2">{payment.createdAt ? new Date(payment.createdAt).toLocaleString('en-IN') : ''}{payment.utr ? ` · UTR ${payment.utr}` : ''}</p>
              </div>
              <div className="text-right">
                <p className="font-display text-lg font-bold">{INR(payment.amount)}</p>
                <p className="text-[10px] text-ink-2">{payment.currency} · {payment.gateway === 'youpi' ? 'YouPI UPI' : payment.method === 'wallet' ? 'Wallet' : payment.method || 'Payment'}</p>
              </div>
            </Card>
          ))}
        </div>
      </div>
    </PageTransition>
  );
}
