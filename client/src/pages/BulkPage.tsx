import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ArrowLeft, Building2, ImagePlus, Loader2, Moon, Trash2 } from 'lucide-react';
import { api, getErrorMessage } from '../lib/api';
import { uploadImage, readPreview } from '../lib/upload';
import { useI18n } from '../lib/i18n';
import { Button, Card, Input, Range, Select, Textarea } from '../components/ui';
import { MapPicker } from '../components/maps';

export default function BulkPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    buildingName: '', address: '', city: 'Bengaluru', locality: '', lat: 12.9304, lng: 77.6784,
    count: 100, slotPrefix: 'SLOT', pricePerMonth: 999, nightStart: '20:00', nightEnd: '08:00',
    gateInstructions: '', photos: [] as string[],
  });

  const update = (k: string, v: any) => setForm((f) => ({ ...f, [k]: v }));

  const addPhotos = (files: FileList | null) => {
    if (!files) return;
    Array.from(files).slice(0, 4 - form.photos.length).forEach(async (file) => {
      if (file.size > 4 * 1024 * 1024) { toast.error(`${file.name} is larger than 4 MB`); return; }
      try {
        const uploaded = await uploadImage(file, 'buildings');
        const preview = uploaded || await readPreview(file);
        setForm((f) => ({ ...f, photos: [...f.photos, preview].slice(0, 4) }));
      } catch (error) {
        toast.error(getErrorMessage(error));
      }
    });
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post('/spots/bulk', {
        buildingName: form.buildingName, address: form.address, city: form.city, locality: form.locality,
        lat: form.lat, lng: form.lng, count: Number(form.count), slotPrefix: form.slotPrefix,
        pricePerMonth: Number(form.pricePerMonth), nightStart: form.nightStart, nightEnd: form.nightEnd,
        photos: form.photos, gateInstructions: form.gateInstructions,
      });
      toast.success(`Bulk listing created with ${form.count} shared spots`);
      qc.invalidateQueries({ queryKey: ['my-spots'] });
      navigate('/app/list');
    } catch (err) { toast.error(getErrorMessage(err)); }
    finally { setBusy(false); }
  };

  return (
    <div className="mx-auto max-w-3xl">
      <button onClick={() => navigate(-1)} className="mb-4 flex min-h-[44px] items-center gap-1.5 text-[13px] font-bold text-ink-2 hover:text-black"><ArrowLeft size={15} aria-hidden="true" /> {t('back')}</button>
      <p className="eyebrow text-accent">Office mode</p>
      <div className="mt-2 flex items-center gap-2"><Building2 className="text-accent" size={24} aria-hidden="true" /><h1 className="section-title">{t('bulkTitle')}</h1></div>
      <p className="mb-6 mt-2 text-[15px] leading-6 text-ink-2">Office buildings and tech parks can list shared parking capacity for nearby residents on monthly night passes.</p>
      <form onSubmit={submit} className="space-y-4">
        <Card className="space-y-5 p-5 md:p-6">
          <p className="font-display text-lg font-bold">Building details</p>
          <div><label className="label">{t('building')} / Park name</label><Input required aria-label={`${t('building')} or park name`} value={form.buildingName} onChange={(e) => update('buildingName', e.target.value)} placeholder="TechPark Bellandur" /></div>
          <div><label className="label">{t('address')}</label><Input required aria-label={t('address')} value={form.address} onChange={(e) => update('address', e.target.value)} placeholder="Bellandur, Bengaluru" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="label">{t('city')}</label><Select aria-label={t('city')} value={form.city} onChange={(e) => update('city', e.target.value)}><option>Bengaluru</option><option>Mumbai</option></Select></div>
            <div><label className="label">{t('locality')}</label><Input aria-label={t('locality')} value={form.locality} onChange={(e) => update('locality', e.target.value)} placeholder="Bellandur" /></div>
          </div>
          <div>
            <label className="label">Building location</label>
            <MapPicker lat={form.lat} lng={form.lng} onPick={(lat, lng) => { update('lat', lat); update('lng', lng); }} />
          </div>
        </Card>
        <Card className="space-y-5 p-5 md:p-6">
          <p className="font-display text-lg font-bold">Capacity, price and night mode</p>
          <div>
            <div className="flex items-center justify-between"><span className="label mb-0">{t('count')}</span><span className="font-display text-xl font-bold">{form.count}</span></div>
            <Range min={10} max={200} step={10} value={form.count} onChange={(v) => update('count', v)} label={t('count')} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="label">{t('slotPrefix')}</label><Input aria-label={t('slotPrefix')} value={form.slotPrefix} onChange={(e) => update('slotPrefix', e.target.value.toUpperCase())} /></div>
            <div><label className="label">{t('residentPrice')} (₹)</label><Input type="number" aria-label={`${t('residentPrice')} in rupees`} min={99} value={form.pricePerMonth} onChange={(e) => update('pricePerMonth', e.target.value)} /></div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="label flex items-center gap-1"><Moon size={13} /> {t('nightStart')}</label><Input type="time" aria-label={t('nightStart')} value={form.nightStart} onChange={(e) => update('nightStart', e.target.value)} /></div>
            <div><label className="label">{t('nightEnd')}</label><Input type="time" aria-label={t('nightEnd')} value={form.nightEnd} onChange={(e) => update('nightEnd', e.target.value)} /></div>
          </div>
          <div><label className="label">{t('gateInstructions')}</label><Textarea aria-label={t('gateInstructions')} value={form.gateInstructions} onChange={(e) => update('gateInstructions', e.target.value)} placeholder="Residents scan QR at the north gate after 8 PM." /></div>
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
                <label className="grid aspect-square cursor-pointer place-items-center rounded-xl border border-dashed border-white/15 text-muted hover:border-black">
                  <ImagePlus size={20} aria-hidden="true" />
                  <input type="file" accept="image/*" multiple aria-label="Add parking photos" className="hidden" onChange={(e) => addPhotos(e.target.files)} />
                </label>
              )}
            </div>
          </div>
        </Card>
        <Button type="submit" size="lg" className="w-full" disabled={busy} loading={busy}>{t('createBulk')}</Button>
      </form>
    </div>
  );
}
