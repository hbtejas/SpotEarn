import { useEffect } from 'react';
import { MapContainer, TileLayer, Marker, Popup, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import { Link } from 'react-router-dom';
import type { Spot } from '../lib/types';

function pinIcon(price?: number, active?: boolean) {
  return L.divIcon({
    className: `spot-pin${active ? ' spot-pin-active' : ''}`,
    html: `<div class="spot-pin-inner"><span>${price ? `₹${price}` : 'P'}</span></div>`,
    iconSize: [38, 38],
    iconAnchor: [19, 34],
  });
}

function FitSpots({ spots }: { spots: { lat: number; lng: number }[] }) {
  const map = useMap();
  useEffect(() => {
    if (!spots.length) return;
    if (spots.length === 1) { map.setView([spots[0].lat, spots[0].lng], 14); return; }
    const bounds = L.latLngBounds(spots.map((spot) => [spot.lat, spot.lng] as [number, number]));
    map.fitBounds(bounds.pad(0.18), { maxZoom: 15 });
  }, [spots, map]);
  return null;
}

export function SpotMap({ spots, center = { lat: 12.9352, lng: 77.6245 }, height = '420px', selectedId }: { spots: Spot[]; center?: { lat: number; lng: number }; height?: string; onSelect?: (s: Spot) => void; selectedId?: string }) {
  return (
    <div className="overflow-hidden rounded-card border border-line" style={{ height }}>
      <MapContainer center={[center.lat, center.lng]} zoom={12} scrollWheelZoom style={{ height: '100%', width: '100%' }} attributionControl>
        <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution='&copy; OpenStreetMap contributors' />
        <FitSpots spots={spots} />
        {spots.map((spot) => (
          <Marker key={spot._id} position={[spot.lat, spot.lng]} icon={pinIcon(spot.pricePerHour, spot._id === selectedId)}>
            <Popup>
              <div className="min-w-[190px] font-body">
                <p className="font-display text-sm font-bold">{spot.title}</p>
                <p className="mt-1 text-[11px] text-ink-2">{spot.locality} · ₹{spot.pricePerHour}/hour</p>
                <Link to={`/app/spot/${spot._id}`} className="mt-3 block rounded-xl bg-accent px-3 py-2 text-center font-display text-[12px] font-bold text-black">
                  View spot
                </Link>
              </div>
            </Popup>
          </Marker>
        ))}
      </MapContainer>
    </div>
  );
}

function ClickPin({ onPick }: { onPick: (lat: number, lng: number) => void }) {
  useMapEvents({ click(e) { onPick(e.latlng.lat, e.latlng.lng); } });
  return null;
}

export function MapPicker({ lat, lng, onPick, height = '260px' }: { lat: number; lng: number; onPick: (lat: number, lng: number) => void; height?: string }) {
  return (
    <div className="overflow-hidden rounded-card border border-line" style={{ height }}>
      <MapContainer center={[lat, lng]} zoom={14} scrollWheelZoom style={{ height: '100%', width: '100%' }}>
        <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution='&copy; OpenStreetMap contributors' />
        <Marker position={[lat, lng]} icon={pinIcon()} draggable eventHandlers={{ dragend: (e) => { const ll = (e.target as any).getLatLng(); onPick(ll.lat, ll.lng); } }} />
        <ClickPin onPick={onPick} />
      </MapContainer>
    </div>
  );
}
