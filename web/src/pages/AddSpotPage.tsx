import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MapContainer, TileLayer, CircleMarker, useMapEvents } from 'react-leaflet';
import { ArrowLeft, LocateFixed, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { AppShell } from '@/components/app-shell';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/skeleton';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { useAuth } from '@/lib/auth';
import { supabase, PHOTO_BUCKET } from '@/lib/supabase';
import { rupeesToPaise } from '@/lib/format';

function ClickMap({ onPick }: { onPick: (lat: number, lng: number) => void }) {
  useMapEvents({ click(event) { onPick(event.latlng.lat, event.latlng.lng); } });
  return null;
}

export default function AddSpotPage() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const [title, setTitle] = useState('');
  const [address, setAddress] = useState('');
  const [area, setArea] = useState('Koramangala 5th Block');
  const [building, setBuilding] = useState('');
  const [slot, setSlot] = useState('');
  const [lat, setLat] = useState(12.9352);
  const [lng, setLng] = useState(77.6245);
  const [hour, setHour] = useState('150');
  const [day, setDay] = useState('900');
  const [month, setMonth] = useState('3000');
  const [vehicles, setVehicles] = useState<string[]>(['sedan']);
  const [covered, setCovered] = useState(false);
  const [cctv, setCctv] = useState(false);
  const [ev, setEv] = useState(false);
  const [societyPermission, setSocietyPermission] = useState(false);
  const [gateInstructions, setGateInstructions] = useState('');
  const [rules, setRules] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);

  const isBengaluru = (nextLat: number, nextLng: number) => nextLat >= 12.70 && nextLat <= 13.25 && nextLng >= 77.35 && nextLng <= 77.90;
  const setPinnedLocation = (nextLat: number, nextLng: number) => {
    if (!isBengaluru(nextLat, nextLng)) return toast.error('SpotEarn is currently available only within Bengaluru Urban.');
    setLat(nextLat); setLng(nextLng);
  };
  const toggleVehicle = (value: string) => setVehicles((items) => items.includes(value) ? items.filter((item) => item !== value) : [...items, value]);
  const useLocation = () => navigator.geolocation?.getCurrentPosition((position) => setPinnedLocation(position.coords.latitude, position.coords.longitude), () => toast.error('Allow location to pin your spot.'));

  const publish = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!profile) return;
    if (!societyPermission) return toast.error('Confirm society permission before submitting.');
    if (files.some((file) => !['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 2 * 1024 * 1024)) return toast.error('Use JPG, PNG, or WebP photos up to 2 MB.');
    setBusy(true);
    try {
      const photos: string[] = [];
      for (const file of files) {
        const path = `${profile.id}/${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
        const { error } = await supabase.storage.from(PHOTO_BUCKET).upload(path, file, { contentType: file.type, upsert: false });
        if (error) throw error;
        photos.push(path);
      }
      const amenities = [covered ? 'Covered' : null, cctv ? 'CCTV' : null, ev ? 'EV charging' : null].filter(Boolean) as string[];
      const { data, error } = await supabase.from('spots').insert({
        host_id: profile.id, title, address, area, lat, lng, photos, slot_no: slot || null, building_name: building || null,
        vehicle_types: vehicles, price_per_hour_paise: rupeesToPaise(Number(hour)), price_per_day_paise: day ? rupeesToPaise(Number(day)) : null,
        price_per_month_paise: month ? rupeesToPaise(Number(month)) : null, amenities, is_listed: false, status: 'pending', capacity: 1,
        gate_instructions: gateInstructions, rules, society_permission: societyPermission,
        auto_schedule: { days: [1,2,3,4,5], start: '09:00', end: '19:00' },
      }).select('id').single();
      if (error) throw error;
      toast.success('Spot submitted for review');
      navigate('/host');
    } catch (error: any) { toast.error(error.message || 'Could not submit spot'); }
    finally { setBusy(false); }
  };

  return (
    <AppShell>
      <button onClick={() => navigate('/host')} className="mb-4 inline-flex min-h-11 items-center gap-2 text-xs font-bold text-muted-foreground"><ArrowLeft size={16}/> Host dashboard</button>
      <div className="mb-5"><p className="text-[10px] font-bold uppercase tracking-[.15em] text-primary">List a parking spot</p><h1 className="mt-1 text-3xl font-extrabold tracking-[-.05em]">Add your spot</h1><p className="mt-2 text-sm text-muted-foreground">Listings are reviewed before going live. Exact address is shared after a booking is confirmed.</p></div>
      <form onSubmit={publish} className="grid gap-4 lg:grid-cols-[1fr_.85fr]">
        <div className="space-y-4">
          <Card className="space-y-4 p-5">
            <div><Label htmlFor="spot-title">Spot title</Label><Input id="spot-title" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Covered parking near Koramangala 5th Block" /></div>
            <div className="grid gap-3 sm:grid-cols-2"><div><Label htmlFor="spot-area">Area or landmark</Label><Input id="spot-area" required value={area} onChange={(e) => setArea(e.target.value)} /></div><div><Label htmlFor="spot-building">Building name</Label><Input id="spot-building" value={building} onChange={(e) => setBuilding(e.target.value)} /></div></div>
            <div className="grid gap-3 sm:grid-cols-2"><div><Label htmlFor="spot-address">Full address</Label><Input id="spot-address" required value={address} onChange={(e) => setAddress(e.target.value)} /></div><div><Label htmlFor="spot-slot">Slot number</Label><Input id="spot-slot" value={slot} onChange={(e) => setSlot(e.target.value)} placeholder="B2-18" /></div></div>
            <div><Label>Pin your Bengaluru spot</Label><p className="mt-1 text-[10px] text-muted-foreground">Listings are limited to Bengaluru Urban for this pilot.</p><div className="mt-2 h-56 overflow-hidden rounded-md border border-border"><MapContainer center={[lat,lng]} zoom={14} minZoom={10} maxZoom={19} maxBounds={[[12.70,77.35],[13.25,77.90]]} maxBoundsViscosity={0.8} scrollWheelZoom={false} style={{width:'100%',height:'100%'}}><TileLayer attribution='&copy; OpenStreetMap' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"/><ClickMap onPick={setPinnedLocation}/><CircleMarker center={[lat,lng]} radius={10} pathOptions={{color:'#FFFFFF',weight:3,fillColor:'#3333CC',fillOpacity:1}}/></MapContainer></div><div className="mt-2 flex items-center justify-between text-[10px] text-muted-foreground"><span>{lat.toFixed(5)}, {lng.toFixed(5)}</span><Button type="button" size="sm" variant="outline" onClick={useLocation}><LocateFixed size={14}/> Use my location</Button></div></div>
            <div><Label htmlFor="photos">Photos · JPG, PNG, WebP · max 2 MB each</Label><Input id="photos" type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(e) => setFiles(Array.from(e.target.files || []).slice(0,6))} className="mt-1 file:mr-3 file:rounded-pill file:border-0 file:bg-primary file:px-3 file:py-1 file:text-xs file:font-bold file:text-primary-foreground" /></div>
          </Card>
          <Card className="space-y-4 p-5"><h2 className="font-extrabold">Vehicle access</h2><div className="grid grid-cols-3 gap-2">{['bike','scooter','hatchback','sedan','suv','ev'].map((vehicle) => <button key={vehicle} type="button" aria-pressed={vehicles.includes(vehicle)} onClick={() => toggleVehicle(vehicle)} className={`min-h-11 rounded-md border text-xs font-bold capitalize ${vehicles.includes(vehicle)?'border-primary bg-primary/10 text-primary':'border-border bg-secondary text-muted-foreground'}`}>{vehicle}</button>)}</div><div className="grid gap-2 sm:grid-cols-3">{[[covered,setCovered,'Covered'],[cctv,setCctv,'CCTV'],[ev,setEv,'EV charging']].map(([value,setter,label]:any)=><label key={label} className="flex min-h-11 items-center justify-between rounded-md border border-border bg-secondary px-3 text-xs"><span>{label}</span><Switch checked={value} onCheckedChange={setter} aria-label={label}/></label>)}</div></Card>
          <Card className="space-y-3 p-5"><h2 className="font-extrabold">Access details</h2><div><Label htmlFor="gate">Gate instructions</Label><Textarea id="gate" value={gateInstructions} onChange={(e)=>setGateInstructions(e.target.value)} maxLength={500} placeholder="Share after booking, e.g. enter through Gate 2"/></div><div><Label htmlFor="rules">Society rules</Label><Textarea id="rules" value={rules} onChange={(e)=>setRules(e.target.value)} maxLength={1000} placeholder="Quiet hours, visitor rules, vehicle restrictions"/></div><label className="flex items-start gap-2 text-xs text-muted-foreground"><input type="checkbox" checked={societyPermission} onChange={(e)=>setSocietyPermission(e.target.checked)} className="mt-0.5 accent-[#3333CC]"/><span>I confirm I have permission from the society/building to list this spot for paid parking.</span></label></Card>
        </div>
        <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start"><Card className="space-y-4 p-5"><h2 className="font-extrabold">Set your price</h2>{[['hour','priceHour','50'],['day','priceDay','300'],['month','priceMonth','999']].map(([key,state,placeholder])=><div key={key}><Label htmlFor={`price-${key}`}>Price per {key} (Rs)</Label><Input id={`price-${key}`} type="number" min="1" required={key==='hour'} value={state==='priceHour'?hour:state==='priceDay'?day:month} onChange={(e)=>state==='priceHour'?setHour(e.target.value):state==='priceDay'?setDay(e.target.value):setMonth(e.target.value)} placeholder={placeholder}/></div>)}<div className="rounded-md bg-secondary p-3 text-xs"><p className="font-bold">Smart schedule</p><p className="mt-1 text-muted-foreground">Auto-list weekdays, 9 AM–7 PM. You can edit this after review.</p></div></Card><Button type="submit" size="lg" className="w-full" disabled={busy}>{busy?<Spinner/>:<Upload size={17}/>} Submit for review</Button></aside>
      </form>
    </AppShell>
  );
}
