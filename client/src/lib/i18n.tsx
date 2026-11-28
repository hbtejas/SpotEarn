import React, { createContext, useContext, useMemo } from 'react';

const en: Record<string, string> = {
  app: 'SpotEarn', tagline: 'Your empty parking should earn for you.',
  findParking: 'Find parking', listMySpot: 'List your spot', login: 'Log in', logout: 'Log out',
  search: 'Search', bookings: 'Bookings', earnings: 'Earnings', profile: 'Profile', host: 'Host', admin: 'Admin', guard: 'Guard',
  heroTitle: 'Your parking sits empty for 10 hours.', heroTitle2: 'Let it earn ₹3,000 a month.',
  heroSub: 'List your society or office parking in one tap. Verified drivers nearby book it. You earn while you work.',
  calculator: 'Earnings calculator', pricePerDay: 'Price per day', daysPerMonth: 'Days per month',
  monthlyGross: 'Monthly gross', platformFee: 'Platform fee (12%)', youEarn: 'You earn',
  howItWorks: 'How it works', step1: 'List in one tap', step1b: 'Flip the switch and your spot goes live instantly.',
  step2: 'A nearby driver books', step2b: 'Verified drivers book by the hour, day or month.',
  step3: 'You earn', step3b: 'Money is held safely and released to your wallet after checkout.',
  liveDemo: 'Live in Bengaluru', liveSpots: 'spots available now', officeMode: 'Office buildings earn at night',
  officeBody: 'List 100+ spots in bulk for nearby residents. Night mode 8 pm – 8 am, monthly passes at ₹999.',
  trustTitle: 'Trust built in', phoneVerified: 'Phone verified', societyApproved: 'Society approved', topHost: 'Top host',
  authTitle: 'Welcome to SpotEarn', phone: 'Phone number', sendOtp: 'Send OTP', otp: 'Enter 6-digit OTP',
  verifyOtp: 'Verify and continue', useDemoOtp: 'Use demo OTP 123456', google: 'Continue with Google (demo)', fullName: 'Full name',
  vehicleNumber: 'Vehicle number', vehicleType: 'Vehicle type', uploadRc: 'Upload RC (optional preview)', driver: 'Driver', hostRole: 'Host',
  demoHost: 'Demo host', demoDriver: 'Demo driver', newHere: 'New here? Details are saved automatically.',
  findSpot: 'Find a spot near you', nearMe: 'Near me', mapView: 'Map', listView: 'List', filters: 'Filters',
  radius: 'Radius', availableNow: 'Available now', monthlyOnly: 'Monthly pass only', apply: 'Apply', reset: 'Reset',
  covered: 'Covered', open: 'Open', cctv: 'CCTV', ev: 'EV charging', maxPrice: 'Max price per hour', all: 'All',
  available: 'Available', booked: 'Booked', viewing: 'people viewing', bookNow: 'Book this spot', perHour: 'per hour', perDay: 'per day', perMonth: 'per month',
  noSpots: 'No spots match. Try a wider radius.', detail: 'Details', amenities: 'Amenities', gateEntry: 'Gate entry instructions',
  rules: 'Society rules', reviews: 'Reviews', availability: 'Next 7 days', noReviews: 'No reviews yet.',
  bookingType: 'Booking type', hourly: 'Hourly', fullDay: 'Full day (10 am – 6 pm)', monthly: 'Monthly pass',
  date: 'Date', startTime: 'Start time', endTime: 'End time', buffer: 'Leave a 15-minute buffer before your next commitment.',
  priceBreakdown: 'Price breakdown', base: 'Base price', gst: 'GST (18% on fee)', total: 'Total', holdNotice: 'We hold this spot for 5 minutes while you pay.',
  pay: 'Pay and confirm', payWallet: 'Wallet', payUpi: 'Mock UPI', payRazorpay: 'Razorpay test', simulateFailure: 'Simulate payment failure',
  payment: 'Payment', payNow: 'Pay now', processing: 'Processing…', holdExpiry: 'Spot held for', expired: 'Hold expired. Please try again.',
  success: 'Payment successful', conflict: 'Just got booked. Please choose another spot.', insufficient: 'Insufficient wallet balance',
  myBookings: 'My bookings', active: 'Active', upcoming: 'Upcoming', past: 'Past', cancelled: 'Cancelled', noBookings: 'No bookings yet.',
  entryPass: 'Entry pass', gateOtp: 'Gate OTP', showAtGate: 'Show this QR or share the OTP at the gate.', navigate: 'Navigate',
  extend30: '+30 min', extend60: '+1 hour', earlyCheckout: 'Check out', cancelBooking: 'Cancel booking', chat: 'Chat with host',
  dispute: 'Raise dispute', review: 'Rate and review', endsIn: 'Ends in', checkedIn: 'Checked in', verifiedEntry: 'Verified entry',
  hostDashboard: 'Host dashboard', mySpots: 'My spots', addSpot: 'Add spot', bulkMode: 'Bulk mode', earningsThisMonth: 'Earnings this month',
  walletBalance: 'Wallet balance', requestPayout: 'Request payout', transactions: 'Transactions', noSpotsHost: 'You have not listed a spot yet.',
  listed: 'Listed', notListed: 'Not listed', liveOnMap: 'Live on map', paused: 'Paused for new bookings', todayTimeline: "Today's bookings",
  edit: 'Edit', view: 'View', smartSchedule: 'Smart schedule', from: 'From', to: 'To', days: 'Days', slots: 'slots',
  spotPhotos: 'Photos (up to 4)', address: 'Address', city: 'City', locality: 'Locality', building: 'Building name', slotNo: 'Slot number',
  vehicleAllowed: 'Vehicles allowed', prices: 'Pricing', gateInstructions: 'Gate entry instructions', societyPermission: 'I have society permission to list this spot',
  saveSpot: 'Publish spot', saving: 'Saving…', bulkTitle: 'Bulk parking for buildings', count: 'Number of spots', slotPrefix: 'Slot prefix',
  residentPrice: 'Resident monthly price', nightStart: 'Night starts', nightEnd: 'Night ends', createBulk: 'Create bulk listing',
  wallet: 'Wallet', topUp: 'Top up wallet', amount: 'Amount', upiId: 'UPI ID', payoutRequested: 'Payout requested', history: 'History',
  settings: 'Settings', language: 'Language', yourStats: 'Your stats', totalEarned: 'Total earned', role: 'Role', guardConsole: 'Guard console',
  scanQr: 'Scan QR', manualEntry: 'Manual entry', qrToken: 'QR or pass token', verifyEntry: 'Verify entry', verified: 'Verified entry',
  offlineQueue: 'Offline. Verifications will sync when you are back online.', queued: 'queued verifications', sync: 'Sync now',
  adminDashboard: 'Admin dashboard', totalUsers: 'Total users', totalSpots: 'Total spots', liveBookings: 'Live bookings', todayRevenue: "Today's revenue",
  pendingApprovals: 'Pending approvals', disputes: 'Disputes', approve: 'Approve', reject: 'Reject', block: 'Block', unblock: 'Unblock',
  users: 'Users', spots: 'Spots', resolve: 'Resolve', refundAmount: 'Refund amount', adminNote: 'Admin note',
  notifications: 'Notifications', markAllRead: 'Mark all as read', noNotifications: 'No notifications yet.',
  error: 'Something went wrong', retry: 'Retry', loading: 'Loading…', confirm: 'Confirm', close: 'Close', back: 'Back',
  youKeep: 'You keep', hostEarningNote: 'Platform fee and GST are added on top for the driver.', min: 'min', save: 'Save',
};

const I18nContext = createContext<{ t: (key: string) => string }>({ t: (key) => en[key] || key });

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const value = useMemo(() => ({ t: (key: string) => en[key] || key }), []);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export const useI18n = () => useContext(I18nContext);
