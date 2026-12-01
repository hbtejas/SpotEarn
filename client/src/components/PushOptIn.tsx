import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Bell, BellOff } from 'lucide-react';
import { api, getErrorMessage } from '../lib/api';
import { Button, Card } from './ui';

type Capability = { enabled: boolean; publicKey: string | null };

function urlBase64ToUint8Array(value: string) {
  const padding = '='.repeat((4 - (value.length % 4)) % 4);
  const base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  return Uint8Array.from(Array.from(raw, (char) => char.charCodeAt(0)));
}

export default function PushOptIn() {
  const { data } = useQuery<Capability>({
    queryKey: ['push-capabilities'],
    queryFn: async () => (await api.get('/push/capabilities')).data,
  });
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
    navigator.serviceWorker.ready
      .then((registration) => registration.pushManager.getSubscription())
      .then((subscription) => setSubscribed(Boolean(subscription)))
      .catch(() => setSubscribed(false));
  }, []);

  const enable = async () => {
    if (!data?.enabled || !data.publicKey) {
      toast.error('Push notifications are not configured on this server.');
      return;
    }
    setBusy(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') throw new Error('Notification permission was not granted.');
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(data.publicKey) as BufferSource,
      });
      const json = subscription.toJSON();
      if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) throw new Error('Browser did not return a complete subscription.');
      await api.post('/push/subscribe', { endpoint: json.endpoint, keys: { p256dh: json.keys.p256dh, auth: json.keys.auth }, device: 'web' });
      setSubscribed(true);
      toast.success('Push notifications enabled');
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const disable = async () => {
    setBusy(true);
    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      if (subscription) {
        await api.delete('/push/unsubscribe', { data: { endpoint: subscription.endpoint } });
        await subscription.unsubscribe();
      }
      setSubscribed(false);
      toast.success('Push notifications disabled');
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="flex items-center justify-between gap-3 p-4">
      <div className="min-w-0">
        <p className="flex items-center gap-2 font-display text-[13px] font-bold"><Bell size={16} className="text-accent" aria-hidden="true" /> Booking notifications</p>
        <p className="mt-1 text-[11px] text-ink-2">{data?.enabled ? (subscribed ? 'Enabled on this device.' : 'Get booking, refund, and payout updates.') : 'Push is unavailable until the server is configured.'}</p>
      </div>
      <Button size="sm" variant={subscribed ? 'ghost' : 'secondary'} onClick={subscribed ? disable : enable} disabled={busy || !data?.enabled} loading={busy}>
        {subscribed ? <><BellOff size={14} aria-hidden="true" /> Disable</> : 'Enable'}
      </Button>
    </Card>
  );
}
