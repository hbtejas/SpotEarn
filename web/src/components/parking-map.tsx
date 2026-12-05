import { useEffect } from 'react';
import { MapContainer, TileLayer, CircleMarker, Popup, useMap } from 'react-leaflet';
import { Link } from 'react-router-dom';
import type { PublicSpot } from '@/lib/types';
import { paiseToRupees } from '@/lib/format';

function Recenter({ center }: { center: [number, number] }) {
  const map = useMap();
  useEffect(() => { map.setView(center, map.getZoom(), { animate: true }); }, [center[0], center[1]]);
  return null;
}

export function ParkingMap({ spots, center = [12.9352, 77.6245], height = '320px', selectedId, onSelect }: { spots: PublicSpot[]; center?: [number, number]; height?: string; selectedId?: string | null; onSelect?: (spot: PublicSpot) => void }) {
  const selectedSpot = spots.find((spot) => spot.id === selectedId);
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-secondary" style={{ height }}>
      <MapContainer center={center} zoom={13} scrollWheelZoom={false} style={{ height: '100%', width: '100%' }}>
        <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
        <Recenter center={center} />
        {selectedSpot && <Recenter center={[Number(selectedSpot.lat), Number(selectedSpot.lng)]} />}
        {spots.map((spot) => (
          <CircleMarker
            key={spot.id}
            center={[Number(spot.lat), Number(spot.lng)]}
            radius={11}
            pathOptions={{ color: spot.id === selectedId ? '#FFC700' : '#FFFFFF', weight: spot.id === selectedId ? 6 : 4, fillColor: spot.id === selectedId ? '#1F1F1F' : '#3333CC', fillOpacity: 1 }}
            eventHandlers={{ click: () => onSelect?.(spot) }}
          >
            <Popup>
              <div className="min-w-[180px]">
                <p className="font-bold">{spot.title}</p>
                <p className="mt-1 text-xs">{spot.area} · ₹{paiseToRupees(spot.price_per_hour_paise)}/hr</p>
                <Link to={`/spot/${spot.id}`} className="mt-2 block rounded-md bg-[#3333CC] px-3 py-2 text-center text-xs font-bold text-white">View & book</Link>
              </div>
            </Popup>
          </CircleMarker>
        ))}
      </MapContainer>
    </div>
  );
}
