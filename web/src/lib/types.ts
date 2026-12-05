export interface PublicSpot {
  id: string;
  host_id: string;
  title: string;
  city: string;
  area: string;
  lat: number;
  lng: number;
  photos: string[];
  building_name?: string | null;
  vehicle_types: string[];
  price_per_hour_paise: number;
  price_per_day_paise?: number | null;
  price_per_month_paise?: number | null;
  amenities: string[];
  is_listed: boolean;
  rating: number;
  review_count: number;
  capacity: number;
  host_name: string;
  available_slots?: number;
  is_available?: boolean;
  viewers?: number;
  distance_km?: number;
}

export interface BookingRow {
  id: string;
  spot_id: string;
  driver_id: string;
  host_id: string;
  type: 'hourly' | 'full_day' | 'monthly';
  start_time: string;
  end_time: string;
  status: 'hold' | 'confirmed' | 'checked_in' | 'checked_out' | 'cancelled' | 'no_show';
  base_amount_paise: number;
  commission_paise: number;
  gst_paise: number;
  total_amount_paise: number;
  host_earning_paise: number;
  hold_expires_at?: string | null;
  qr_token?: string | null;
  gate_otp?: string | null;
  refund_amount_paise: number;
  overstay_amount_paise: number;
  created_at: string;
  checked_in_at?: string | null;
  checked_out_at?: string | null;
  early_return_at?: string | null;
  exit_verified_at?: string | null;
}

export interface PrivateBooking {
  id: string;
  status: BookingRow['status'];
  start_time: string;
  end_time: string;
  qr_token?: string | null;
  gate_otp?: string | null;
  total_amount_paise: number;
  refund_amount_paise: number;
  overstay_amount_paise: number;
  address: string;
  slot_no?: string | null;
  building_name?: string | null;
  host_name: string;
  host_phone: string;
  driver_name: string;
  driver_phone: string;
  spot_title: string;
  lat: number;
  lng: number;
}

export type Role = 'driver' | 'host' | 'guard' | 'admin' | 'gov';
