import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Building2 } from 'lucide-react';
import { toast } from 'sonner';
import { AppShell } from '@/components/app-shell';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { rupeesToPaise } from '@/lib/format';

export default function BulkModePage() {
  const navigate = useNavigate();
  const { profile } = useAuth();
  const [building, setBuilding] = useState('TechPark Bellandur');
  const [address, setAddress] = useState('Outer Ring Road, Bellandur, Bengaluru');
  const [area, setArea] = useState('Bellandur');
  const [capacity, setCapacity] = useState('100');
  const [monthly, setMonthly] = useState('999');
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!profile) return;
    const count = Math.min(500, Math.max(1, Number(capacity)));
    setBusy(true);
    const { error } = await supabase.from('spots').insert({
      host_id: profile.id,
      title: `${building} night parking`,
      address,
      area,
      lat: 12.9251,
      lng: 77.6768,
      photos: [],
      slot_no: 'B2-001 to B2-120',
      building_name: building,
      vehicle_types: ['bike','scooter','hatchback','sedan','suv','ev'],
      price_per_hour_paise: rupeesToPaise(50),
      price_per_day_paise: rupeesToPaise(350),
      price_per_month_paise: rupeesToPaise(Number(monthly)),
      amenities: ['Covered','CCTV','EV charging','Night security'],
      is_listed: false,
      auto_schedule: { days: [0,1,2,3,4,5,6], start: '20:00', end: '08:00', night: true },
      status: 'pending',
      capacity: count,
      society_permission: true,
    });
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success(`${count} night spots submitted for approval`);
    navigate('/host');
  };

  return (
    <AppShell>
      <button onClick={() => navigate('/host')} className="mb-4 inline-flex min-h-11 items-center gap-2 text-xs font-bold text-muted-foreground"><ArrowLeft size={16}/> Host dashboard</button>
      <div className="grid gap-5 lg:grid-cols-[1fr_.8fr]">
        <section><p className="text-[10px] font-bold uppercase tracking-[.15em] text-primary">Office parking</p><h1 className="mt-1 text-3xl font-extrabold tracking-[-.05em]">Night bulk mode</h1><p className="mt-3 max-w-xl text-sm leading-6 text-muted-foreground">Turn empty office spaces into safe overnight parking. One listing represents the available capacity; bookings still lock each slot against overlap.</p><Card className="mt-5 grid gap-3 p-5 sm:grid-cols-3"><div><p className="text-2xl font-extrabold text-primary">100+</p><p className="text-[10px] text-muted-foreground">spaces per property</p></div><div><p className="text-2xl font-extrabold">8 PM–8 AM</p><p className="text-[10px] text-muted-foreground">night schedule</p></div><div><p className="text-2xl font-extrabold">₹999</p><p className="text-[10px] text-muted-foreground">resident monthly pass</p></div></Card></section>
        <Card className="p-5 sm:p-7"><div className="flex items-center gap-3"><div className="grid h-11 w-11 place-items-center rounded-md bg-primary text-primary-foreground"><Building2/></div><div><h2 className="font-extrabold">Building setup</h2><p className="text-xs text-muted-foreground">Submitted for admin review</p></div></div><form onSubmit={submit} className="mt-5 space-y-4"><div><Label htmlFor="bulk-building">Building name</Label><Input id="bulk-building" value={building} onChange={(e)=>setBuilding(e.target.value)} required/></div><div><Label htmlFor="bulk-address">Address</Label><Input id="bulk-address" value={address} onChange={(e)=>setAddress(e.target.value)} required/></div><div><Label htmlFor="bulk-area">Area</Label><Input id="bulk-area" value={area} onChange={(e)=>setArea(e.target.value)} required/></div><div><Label htmlFor="bulk-capacity">Available spaces</Label><Input id="bulk-capacity" type="number" min="1" max="500" value={capacity} onChange={(e)=>setCapacity(e.target.value)} required/></div><div><Label htmlFor="bulk-monthly">Monthly resident pass (Rs)</Label><Input id="bulk-monthly" type="number" min="1" value={monthly} onChange={(e)=>setMonthly(e.target.value)} required/></div><Button className="w-full" size="lg" disabled={busy}>{busy?'Submitting…':'Submit office listing'}</Button></form></Card>
      </div>
    </AppShell>
  );
}
