import { useEffect, useState } from 'react';
import { Heart } from 'lucide-react';
import { toast } from 'sonner';
import { api, getErrorMessage } from '../lib/api';
import { useAuth } from '../store/auth';
import { Button } from './ui';

export default function FavoriteButton({ spotId }: { spotId: string }) {
  const token = useAuth((s) => s.token);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!token) return;
    api.get('/favorites').then(({ data }) => {
      setSaved((data.spots || []).some((spot: any) => String(spot._id) === String(spotId)));
    }).catch(() => {});
  }, [spotId, token]);

  const toggle = async () => {
    if (!token) {
      toast.error('Log in to save this parking spot.');
      return;
    }
    setBusy(true);
    try {
      if (saved) await api.delete(`/favorites/${spotId}`);
      else await api.post(`/favorites/${spotId}`);
      setSaved(!saved);
      toast.success(saved ? 'Removed from favorites' : 'Saved to favorites');
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button variant="ghost" size="sm" onClick={toggle} disabled={busy} aria-pressed={saved} className="border border-line bg-surface">
      <Heart size={16} className={saved ? 'fill-accent text-accent' : ''} aria-hidden="true" /> {saved ? 'Saved' : 'Save'}
    </Button>
  );
}
