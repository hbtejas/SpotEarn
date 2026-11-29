export type VehicleType = 'bike' | 'scooter' | 'hatchback' | 'sedan' | 'suv' | 'ev';
export type BookingStatus = 'hold' | 'confirmed' | 'checkedIn' | 'checkedOut' | 'cancelled' | 'noShow';

export interface User {
  _id: string;
  name: string;
  phone: string;
  email?: string;
  role: 'driver' | 'host' | 'admin';
  vehicleNumber?: string;
  vehicleType?: VehicleType;
  walletBalance: number;
  rating: number;
  reviewCount: number;
  isVerified: boolean;
  badges: string[];
  blocked?: boolean;
}

export interface HostLite { _id: string; name: string; rating: number; isVerified?: boolean; badges?: string[]; phone?: string }

export interface Spot {
  _id: string;
  hostId: string;
  host?: HostLite;
  title: string;
  address: string;
  city: string;
  locality?: string;
  lat: number;
  lng: number;
  photos: string[];
  slotNo?: string;
  buildingName?: string;
  vehicleTypes: VehicleType[];
  pricePerHour: number;
  pricePerDay?: number;
  pricePerMonth?: number;
  amenities: { covered?: boolean; cctv?: boolean; evCharging?: boolean };
  isListed: boolean;
  autoSchedule?: { start: string; end: string; days: number[] };
  rating: number;
  reviewCount: number;
  status: 'pending' | 'approved' | 'rejected';
  capacity: number;
  availableSlots?: number | null;
  distanceKm?: number | null;
  availableNow?: boolean;
  activeStatus?: 'AVAILABLE' | 'BOOKED';
  gateInstructions?: string;
  societyRules?: string[];
  isBulk?: boolean;
  todayBookings?: Booking[];
}

export interface Booking {
  _id: string;
  spotId: string | Spot;
  spot?: Spot;
  driverId: string | User;
  driver?: User;
  hostId: string | User;
  host?: User;
  startTime: string;
  endTime: string;
  type: 'hourly' | 'fullDay' | 'monthly';
  autoRenew?: boolean;
  status: BookingStatus;
  baseAmount: number;
  commission: number;
  gst: number;
  totalAmount: number;
  hostEarning: number;
  holdExpiresAt?: string;
  qrToken?: string;
  gateOtp?: string;
  checkInPhoto?: string;
  checkOutPhoto?: string;
  checkedInAt?: string;
  checkedOutAt?: string;
  overstayAmount?: number;
  refundAmount?: number;
  hostEarlyReturnAt?: string;
  createdAt: string;
  vehicleNumber?: string;
  reviewRequested?: boolean;
}

export interface Review { _id: string; rating: number; comment: string; from: { name: string }; createdAt: string }
export interface YoupiOrder {
  _id: string;
  orderId: string;
  gatewayOrderId: string;
  gatewayPaymentId?: string;
  amount: number;
  currency: string;
  purpose: 'booking' | 'wallet_topup';
  method?: string;
  gateway?: string;
  status: 'CREATED' | 'PENDING' | 'OBSERVED' | 'RECONCILED' | 'FAILED' | 'EXPIRED' | 'CANCELLED';
  gatewayStatus?: string;
  checkoutUrl: string | null;
  utr?: string | null;
  verificationLevel?: number;
  expiresAt?: string;
  createdAt?: string;
  updatedAt?: string;
}
export interface Message { _id: string; senderId: string | { _id: string; name: string }; text: string; createdAt: string }
export interface Notification { _id: string; type: string; title: string; body: string; read: boolean; createdAt: string; data?: any }
export interface Dispute { _id: string; bookingId: Booking | string; raisedBy: User | string; reason: string; description: string; status: string; refundAmount: number; adminNote: string; createdAt: string }

export interface Earnings {
  walletBalance: number;
  monthEarning: number;
  chart: { date: string; amount: number }[];
  todayBookings: any[];
  totalBookings: number;
  pendingEscrow: number;
  transactions: { _id: string; amount: number; status: string; method: string; createdAt: string }[];
  payouts: { _id: string; amount: number; upiId: string; status: string; createdAt: string }[];
}

export interface AdminStats {
  totalUsers: number; totalSpots: number; activeSpots: number; liveBookings: number;
  todayRevenue: number; totalRevenue: number; pendingApprovals: number; disputes: number; recentBookings: Booking[];
}
