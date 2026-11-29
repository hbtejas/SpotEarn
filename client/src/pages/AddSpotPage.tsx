import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ArrowLeft, ImagePlus, Loader2, MapPin, ShieldCheck, Trash2 } from 'lucide-react';
import { api, getErrorMessage } from '../lib/api';
import { uploadImage, readPreview } from '../lib/upload';
import { useI18n } from '../lib/i18n';
import { Button, Card, Input, Select, Textarea } from '../components/ui';
import { MapPicker } from '../components/maps';
import type { Spot, VehicleType } from '../lib/types';
import { cn } from '../lib/cn';

const VEHICLES: VehicleType[] = ['bike', 'scooter', 'hatchback', 'sedan', 'suv', 'ev'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export default function AddSpotPage() {
  const { id } = useParams();
  const editing = !!id;
  const { t } = useI18n();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    title: '', address: '', city: 'Bengaluru', locality: '', lat: 12.9352, lng: 77.6245,
    buildingName: '', slotNo: '', vehicleTypes: ['hatchback', 'sedan'] as VehicleType[],
    pricePerHour: 45, pricePerDay: 220, pricePerMonth: 3200,
    covered: true, cctv: true, evCharging: false,
    gateInstructions: '', societyRules: 'No overnight parking\nFollow security instructions',
    photos: [] as string[], start: '09:00', end: '19:00', days: [1, 2, 3, 4, 5],
    capacity: 1, permission: false, societyPermissionPhoto: '',
  });

  const { data } = useQuery({ queryKey: ['my-spots'], queryFn: async () => (await api.get('/spots/my')).data, enabled: editing });
  useEffect(() => {
    if (!editing || !data || !Array.isArray(data)) return;
    const spot: Spot | undefined = data.find((s: Spot) => s._id === id);
    if (!spot) return;
    setForm((f) => ({
      ...f, title: spot.title, address: spot.address, city: spot.city, locality: spot.locality || '',
      lat: spot.lat, lng: spot.lng, buildingName: spot.buildingName || '', slotNo: spot.slotNo || '',
      vehicleTypes: spot.vehicleTypes, pricePerHour: spot.pricePerHour, pricePerDay: spot.pricePerDay || 0, pricePerMonth: spot.pricePerMonth || 0,
      covered: !!spot.amenities?.covered, cctv: !!spot.amenities?.cctv, evCharging: !!spot.amenities?.evCharging,
      gateInstructions: spot.gateInstructions || '', societyPermissionPhoto: (spot as any).societyPermissionPhoto || '', societyRules: (spot.societyRules || []).join('\n'),
      photos: spot.photos || [], start: spot.autoSchedule?.start || '09:00', end: spot.autoSchedule?.end || '19:00',
      days: spot.autoSchedule?.days || [1, 2, 3, 4, 5], capacity: spot.capacity, permission: true,
    }));
  }, [editing, data, id]);

  const update = (k: string, v: any) => setForm((f) => ({ ...f, [k]: v }));

  const addPhotos = (files: FileList | null) => {
    if (!files) return;
    const remaining = 4 - form.photos.length;
    Array.from(files).slice(0, remaining).forEach(async (file) => {
      if (file.size > 4 * 1024 * 1024) { toast.error(`${file.name} is larger than 4 MB`); return; }
      try {
        const uploaded = await uploadImage(file, 'spots');
        const preview = uploaded || await readPreview(file);
        setForm((f) => ({ ...f, photos: [...f.photos, preview].slice(0, 4) }));
      } catch (error) {
        toast.error(getErrorMessage(error));
      }
    });
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.permission) { toast.error('Please confirm society permission'); return; }
    if (form.vehicleTypes.length === 0) { toast.error('Choose at least one vehicle type'); return; }
    setBusy(true);
    try {
      const payload = {
        title: form.title, address: form.address, city: form.city, locality: form.locality, lat: form.lat, lng: form.lng,
        photos: form.photos, slotNo: form.slotNo, buildingName: form.buildingName, vehicleTypes: form.vehicleTypes,
        pricePerHour: Number(form.pricePerHour), pricePerDay: Number(form.pricePerDay) || undefined, pricePerMonth: Number(form.pricePerMonth) || undefined,
        amenities: { covered: form.covered, cctv: form.cctv, evCharging: form.evCharging },
        gateInstructions: form.gateInstructions, societyRules: form.societyRules.split('\n').map((s) => s.trim()).filter(Boolean),
        societyPermissionPhoto: form.societyPermissionPhoto || undefined,
        autoSchedule: { start: form.start, end: form.end, days: form.days }, capacity: Number(form.capacity) || 1,
      };
      if (editing) await api.patch(`/spots/${id}`, payload);
      else await api.post('/spots', payload);
      toast.success(editing ? 'Spot updated' : 'Spot published');
      qc.invalidateQueries({ queryKey: ['my-spots'] });
      qc.invalidateQueries({ queryKey: ['nearby'] });
      navigate('/app/list');
    } catch (err) { toast.error(getErrorMessage(err)); }
    finally { setBusy(false); }
  };

  return (
    <div className="mx-auto max-w-3xl">
      <button onClick={() => navigate(-1)} className="mb-4 flex min-h-[44px] items-center gap-1.5 text-[13px] font-bold text-ink-2 hover:text-black"><ArrowLeft size={15} aria-hidden="true" /> {t('back')}</button>
      <p className="eyebrow text-accent">Host tools</p>
      <h1 className="section-title mt-2">{editing ? 'Edit spot' : t('addSpot')}</h1>
      <p className="mb-6 mt-2 text-[15px] text-ink-2">Your exact address is only shown to a driver after booking.</p>
      <form onSubmit={submit} className="space-y-4">
        <Card className="space-y-5 p-5 md:p-6">
          <p className="font-display text-lg font-bold">Photos and basics</p>
          <div>
            <label className="label">{t('spotPhotos')}</label>
            <div className="grid grid-cols-4 gap-2">
              {form.photos.map((p, i) => (
                <div key={i} className="relative aspect-square overflow-hidden rounded-xl border border-white/10">
                  <img src={p} alt="" className="h-full w-full object-cover" />
                  <button type="button" aria-label={`Remove photo ${i + 1}`} onClick={() => update('photos', form.photos.filter((_, idx) => idx !== i))} className="absolute right-1 top-1 rounded-full bg-black/70 p-1 text-on-dark"><Trash2 size={12} aria-hidden="true" /></button>
                </div>
              ))}
              {form.photos.length < 4 && (
                <label className="grid aspect-square cursor-pointer place-items-center rounded-xl border border-dashed border-white/15 bg-white/[0.02] text-muted hover:border-black">
                  <ImagePlus size={20} aria-hidden="true" />
                  <input type="file" accept="image/*" multiple aria-label="Add parking photos" className="hidden" onChange={(e) => addPhotos(e.target.files)} />
                </label>
              )}
            </div>
          </div>
          <div><label className="label">Listing title</label><Input required aria-label="Listing title" value={form.title} onChange={(e) => update('title', e.target.value)} placeholder="Covered slot near Forum Mall" /></div>
          <div><label className="label">{t('address')}</label><Input required aria-label={t('address')} value={form.address} onChange={(e) => update('address', e.target.value)} placeholder="Street, area, landmark" /></div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div><label className="label">{t('city')}</label><Select aria-label={t('city')} value={form.city} onChange={(e) => update('city', e.target.value)}><option>Bengaluru</option><option>Mumbai</option></Select></div>
            <div><label className="label">{t('locality')}</label><Input aria-label={t('locality')} value={form.locality} onChange={(e) => update('locality', e.target.value)} placeholder="Koramangala" /></div>
            <div><label className="label">{t('building')}</label><Input aria-label={t('building')} value={form.buildingName} onChange={(e) => update('buildingName', e.target.value)} placeholder="Jain Heights" /></div>
            <div><label className="label">{t('slotNo')}</label><Input aria-label={t('slotNo')} value={form.slotNo} onChange={(e) => update('slotNo', e.target.value)} placeholder="B1-12" /></div>
          </div>
          <div>
            <label className="label flex items-center gap-1"><MapPin size={13} /> Pin the exact spot</label>
            <MapPicker lat={form.lat} lng={form.lng} onPick={(lat, lng) => { update('lat', lat); update('lng', lng); }} />
            <p className="mt-1 text-[10px] text-muted">{form.lat.toFixed(5)}, {form.lng.toFixed(5)} · tap map or drag pin</p>
          </div>
        </Card>

        <Card className="space-y-5 p-5 md:p-6">
          <p className="font-display text-lg font-bold">Pricing, schedule and access</p>
          <div>
            <label className="label">{t('vehicleAllowed')}</label>
            <div className="flex flex-wrap gap-2">
              {VEHICLES.map((v) => (
                <button type="button" key={v} onClick={() => update('vehicleTypes', form.vehicleTypes.includes(v) ? form.vehicleTypes.filter((x) => x !== v) : [...form.vehicleTypes, v])} className={cn('rounded-xl border px-3 py-2 text-xs font-bold capitalize', form.vehicleTypes.includes(v) ? 'border-accent bg-tint text-black' : 'border-line bg-surface text-ink-2')}>{v}</button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div><label className="label">{t('perHour')} (₹)</label><Input type="number" aria-label={`${t('perHour')} in rupees`} min={5} value={form.pricePerHour} onChange={(e) => update('pricePerHour', e.target.value)} /></div>
            <div><label className="label">{t('perDay')} (₹)</label><Input type="number" aria-label={`${t('perDay')} in rupees`} min={0} value={form.pricePerDay} onChange={(e) => update('pricePerDay', e.target.value)} /></div>
            <div><label className="label">{t('perMonth')} (₹)</label><Input type="number" aria-label={`${t('perMonth')} in rupees`} min={0} value={form.pricePerMonth} onChange={(e) => update('pricePerMonth', e.target.value)} /></div>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {[['covered', t('covered')], ['cctv', 'CCTV'], ['evCharging', t('ev')]].map(([k, label]) => (
              <button type="button" key={k} onClick={() => update(k, !(form as any)[k])} className={cn('rounded-xl border px-2 py-3 text-xs font-bold', (form as any)[k] ? 'border-accent bg-tint text-black' : 'border-line bg-surface text-ink-2')}>{label}</button>
            ))}
          </div>
          <div>
            <label className="label">{t('smartSchedule')}</label>
            <div className="grid grid-cols-2 gap-3">
              <div><span className="text-[10px] text-muted">{t('from')}</span><Input type="time" aria-label={`${t('smartSchedule')} ${t('from')}`} value={form.start} onChange={(e) => update('start', e.target.value)} /></div>
              <div><span className="text-[10px] text-muted">{t('to')}</span><Input type="time" aria-label={`${t('smartSchedule')} ${t('to')}`} value={form.end} onChange={(e) => update('end', e.target.value)} /></div>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {DAYS.map((d, i) => (
                <button type="button" key={d} onClick={() => update('days', form.days.includes(i) ? form.days.filter((x: number) => x !== i) : [...form.days, i])} className={cn('rounded-lg border px-2.5 py-1.5 text-[11px] font-bold', form.days.includes(i) ? 'border-accent bg-tint text-black' : 'border-line bg-surface text-ink-2')}>{d}</button>
              ))}
            </div>
          </div>
          <div><label className="label">{t('gateInstructions')}</label><Textarea aria-label={t('gateInstructions')} value={form.gateInstructions} onChange={(e) => update('gateInstructions', e.target.value)} placeholder="Use gate 2, tell security the slot number and show QR." /></div>
          <div><label className="label">Society rules (one per line)</label><Textarea aria-label="Society rules, one per line" value={form.societyRules} onChange={(e) => update('societyRules', e.target.value)} /></div>
          <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-3">
            <input type="checkbox" checked={form.permission} onChange={(e) => update('permission', e.target.checked)} className="mt-1 accent-accent" />
            <span className="flex items-start gap-2 text-xs text-muted"><ShieldCheck size={16} className="shrink-0 text-accent" aria-hidden="true" /> {t('societyPermission')}. I understand false listings can be removed.</span>
          </label>
          <div>
            <label className="label">Society permission photo (optional)</label>
            <label className="flex cursor-pointer items-center gap-3 rounded-2xl border border-dashed border-white/15 bg-white/[0.02] p-3 text-sm text-muted">
              <ImagePlus size={18} className="text-accent" />
              <span className="flex-1">{form.societyPermissionPhoto ? 'Permission photo ready' : 'Upload society NOC / permission letter'}</span>
              <input type="file" accept="image/*" aria-label="Upload society permission photo" className="hidden" onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const reader = new FileReader();
                reader.onload = () => update('societyPermissionPhoto', String(reader.result));
                reader.readAsDataURL(file);
              }} />
            </label>
            {form.societyPermissionPhoto && <img src={form.societyPermissionPhoto} alt="Society permission preview" className="mt-2 h-24 w-full rounded-xl object-cover" />}
          </div>
        </Card>

        <Button type="submit" size="lg" className="w-full" disabled={busy} loading={busy}>{t('saveSpot')}</Button>
      </form>
    </div>
  );
}
