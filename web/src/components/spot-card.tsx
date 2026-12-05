import { Link } from 'react-router-dom';
import { ArrowUpRight, MapPin, ShieldCheck, Star } from 'lucide-react';
import type { PublicSpot } from '@/lib/types';
import { paiseToRupees } from '@/lib/format';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Photo } from './photo';

export function SpotCard({ spot, featured = false, viewers = 0 }: { spot: PublicSpot; featured?: boolean; viewers?: number }) {
  return (
    <Link to={`/spot/${spot.id}`} className="block focus-visible:outline-none">
      <Card className={featured ? 'overflow-hidden border-primary/40' : 'overflow-hidden'}>
        <div className="relative h-36 w-full overflow-hidden sm:h-44">
          <Photo path={spot.photos?.[0]} alt={spot.title} className="h-full w-full object-cover transition-transform duration-500 hover:scale-105" />
          <div className="absolute left-3 top-3 flex flex-wrap gap-1"><Badge variant={spot.is_available===false?'danger':'success'}><span className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-current"/>{spot.is_available===false?'Booked':'Available'}</Badge>{Number(viewers || spot.viewers || 0)>1&&<Badge variant="warning">{viewers || spot.viewers} viewing</Badge>}</div>
          <div className="absolute right-3 top-3 rounded-pill border border-[#D2DFF9] bg-white/90 px-2.5 py-1 text-[10px] font-bold text-[#1F1F1F]">{spot.area}</div>
        </div>
        <div className="p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="line-clamp-1 font-bold">{spot.title}</h3>
              <p className="mt-1 flex items-center gap-1 text-[11px] text-muted-foreground"><MapPin size={12} /> {spot.area}{spot.distance_km!=null&&<span> · {spot.distance_km.toFixed(1)} km</span>}</p>
            </div>
            <div className="text-right">
              <p className="font-extrabold text-primary">₹{paiseToRupees(spot.price_per_hour_paise)}</p>
              <p className="text-[10px] text-muted-foreground">per hour</p>
            </div>
          </div>
          <div className="mt-3 flex items-center justify-between border-t border-border/70 pt-3 text-[11px]">
            <span className="flex items-center gap-1"><Star size={12} className="fill-primary text-primary" /> {Number(spot.rating).toFixed(1)} · {spot.review_count} reviews</span>
            <span className="flex items-center gap-1 text-muted-foreground"><ShieldCheck size={12} /> {spot.host_name}</span>
            <ArrowUpRight size={15} className="text-primary" />
          </div>
        </div>
      </Card>
    </Link>
  );
}
