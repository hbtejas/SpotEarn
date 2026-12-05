import type { FormEvent } from 'react';
import { ArrowRight, MapPin, Search } from 'lucide-react';
import { Button, Card, Input, Select } from '../ui';

export type SearchIntent = {
  city: string;
  area: string;
  vehicleType: string;
  date: string;
  time: string;
  hours: string;
};

const VEHICLES = ['bike', 'scooter', 'hatchback', 'sedan', 'suv', 'ev'];
const DURATIONS = ['1', '2', '4', '8', '10'];

export function SearchSurface({
  intent,
  onChange,
  onSubmit,
  error,
  minDate,
}: {
  intent: SearchIntent;
  onChange: (next: SearchIntent) => void;
  onSubmit: (event: FormEvent) => void;
  error: string;
  minDate: string;
}) {
  const update = (patch: Partial<SearchIntent>) => onChange({ ...intent, ...patch });

  return (
    <Card id="quick-search" className="mt-4 min-w-0 scroll-mt-28 overflow-hidden p-0 shadow-[0_24px_60px_-52px_rgba(0,0,0,0.6)]">
      <div className="flex items-center justify-between gap-3 border-b border-line bg-surface px-4 py-3 sm:px-5">
        <div className="min-w-0">
          <p className="eyebrow text-accent">Find parking</p>
          <h2 className="mt-1 truncate font-display text-[17px] font-bold tracking-[-0.02em] sm:text-lg">Where are you headed?</h2>
        </div>
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-tint text-accent" aria-hidden="true">
          <Search size={17} />
        </span>
      </div>

      <form onSubmit={onSubmit} className="min-w-0 space-y-2.5 p-3.5 sm:p-4">
        <div className="grid min-w-0 gap-2.5 sm:grid-cols-[minmax(0,1fr)_150px]">
          <div className="min-w-0">
            <label className="label mb-1.5" htmlFor="landing-area">Locality or landmark</label>
            <div className="relative">
              <MapPin size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-2" aria-hidden="true" />
              <Input
                id="landing-area"
                value={intent.area}
                onChange={(event) => update({ area: event.target.value })}
                placeholder="Koramangala, HSR Layout, BKC…"
                className="pl-10"
                aria-invalid={!!error}
                aria-describedby={error ? 'landing-area-error' : undefined}
              />
            </div>
          </div>
          <div className="min-w-0">
            <label className="label mb-1.5" htmlFor="landing-city">City</label>
            <Select id="landing-city" value={intent.city} onChange={(event) => update({ city: event.target.value })}>
              <option>Bengaluru</option>
              <option>Mumbai</option>
            </Select>
          </div>
        </div>

        <div className="grid min-w-0 grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="min-w-0">
            <label className="label mb-1.5" htmlFor="landing-date">Date</label>
            <Input id="landing-date" type="date" value={intent.date} min={minDate} onChange={(event) => update({ date: event.target.value })} />
          </div>
          <div className="min-w-0">
            <label className="label mb-1.5" htmlFor="landing-time">Start time</label>
            <Input id="landing-time" type="time" value={intent.time} onChange={(event) => update({ time: event.target.value })} />
          </div>
          <div className="min-w-0">
            <label className="label mb-1.5" htmlFor="landing-hours">Duration</label>
            <Select id="landing-hours" value={intent.hours} onChange={(event) => update({ hours: event.target.value })}>
              {DURATIONS.map((hour) => (
                <option key={hour} value={hour}>{hour} {hour === '1' ? 'hour' : 'hours'}</option>
              ))}
            </Select>
          </div>
          <div className="min-w-0">
            <label className="label mb-1.5" htmlFor="landing-vehicle">Vehicle</label>
            <Select id="landing-vehicle" value={intent.vehicleType} onChange={(event) => update({ vehicleType: event.target.value })}>
              {VEHICLES.map((vehicle) => (
                <option key={vehicle} value={vehicle}>{vehicle[0].toUpperCase() + vehicle.slice(1)}</option>
              ))}
            </Select>
          </div>
        </div>

        {error && <p id="landing-area-error" role="alert" className="text-[11px] font-bold">! {error}</p>}

        <Button type="submit" size="lg" className="group w-full justify-between pl-6 pr-3">
          <span>Search parking</span>
          <span className="grid h-9 w-9 place-items-center rounded-full bg-black/10 transition-colors group-hover:bg-on-dark/15" aria-hidden="true">
            <ArrowRight size={18} />
          </span>
        </Button>

        <p className="text-center text-[10px] font-bold tracking-[0.02em] text-ink-2">
          Live availability today · platform fee and GST shown before you pay
        </p>
      </form>
    </Card>
  );
}
