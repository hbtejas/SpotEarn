import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, Check } from 'lucide-react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { Card } from '@/components/ui/card';

export function NotificationCenter() {
  const { profile } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const query = useQuery({ queryKey: ['challenge-notifications', profile?.id], enabled: Boolean(profile), queryFn: async () => {
    const { data, error } = await supabase.from('notifications').select('*').eq('user_id', profile!.id).order('created_at', { ascending: false }).limit(20);
    if (error) throw error;
    return data || [];
  } });

  useEffect(() => {
    if (!profile) return;
    const channel = supabase.channel(`notifications:${profile.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${profile.id}` }, () => { void qc.invalidateQueries({ queryKey: ['challenge-notifications', profile.id] }); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [profile?.id, qc]);

  if (!profile) return null;
  const unread = (query.data || []).filter((item: any) => !item.read_at).length;
  const markAll = async () => {
    const { error } = await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('user_id', profile.id).is('read_at', null);
    if (error) toast.error(error.message); else await qc.invalidateQueries({ queryKey: ['challenge-notifications', profile.id] });
  };

  return (
    <div className="relative">
      <button type="button" data-testid="notification-toggle" aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`} aria-expanded={open} onClick={() => setOpen((value) => !value)} className="relative grid h-10 w-10 place-items-center rounded-full border border-border bg-card text-foreground hover:bg-secondary">
        <Bell size={17} />{unread > 0 && <span className="absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-primary px-1 text-[9px] font-bold text-primary-foreground">{unread > 9 ? '9+' : unread}</span>}
      </button>
      {open && <Card className="absolute right-0 top-12 z-50 w-[min(92vw,360px)] overflow-hidden border-border bg-card shadow-lift">
        <div className="flex items-center justify-between border-b border-border p-3"><div><p className="text-sm font-extrabold">Notifications</p><p className="text-[10px] text-muted-foreground">Booking and account updates</p></div><button onClick={markAll} className="flex min-h-9 items-center gap-1 text-[10px] font-bold text-primary"><Check size={13}/> Mark all read</button></div>
        <div className="max-h-[55vh] overflow-y-auto">
          {(query.data || []).length === 0 && <p className="p-5 text-xs text-muted-foreground">No notifications yet.</p>}
          {(query.data || []).map((item: any) => {
            const bookingId = item.data?.bookingId || item.data?.booking_id;
            const content = <div className={`border-b border-border/70 p-3 ${item.read_at ? 'opacity-65' : 'bg-primary/5'}`}><p className="text-xs font-bold">{item.title}</p><p className="mt-1 text-[11px] leading-5 text-muted-foreground">{item.body}</p><p className="mt-1 text-[9px] text-muted-foreground">{new Date(item.created_at).toLocaleString('en-IN')}</p></div>;
            return bookingId ? <Link key={item.id} to={`/bookings/${bookingId}`} onClick={() => setOpen(false)}>{content}</Link> : <div key={item.id}>{content}</div>;
          })}
        </div>
      </Card>}
    </div>
  );
}
