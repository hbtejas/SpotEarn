const mongoose = require('mongoose');
const { User, Spot, Booking, Payment, Review, Payout, Dispute, Otp, LedgerEntry } = require('./models');
const { connect, close } = require('./db');
const { moneyBreakdown, RUPEE } = require('./utils');
const { toPaise } = require('./money');
const config = require('./config');

const PHOTOS = {
  car1: 'https://images.unsplash.com/photo-1506521781263-d8422e82f27a?auto=format&fit=crop&w=800&q=70',
  car2: 'https://images.unsplash.com/photo-1492144534655-ae79c964c9d7?auto=format&fit=crop&w=800&q=70',
  car3: 'https://images.unsplash.com/photo-1503376780353-7e6692767b70?auto=format&fit=crop&w=800&q=70',
  car4: 'https://images.unsplash.com/photo-1449824913935-59a10b8d2000?auto=format&fit=crop&w=800&q=70',
  car5: 'https://images.unsplash.com/photo-1502877338535-766e1452684a?auto=format&fit=crop&w=800&q=70',
  car6: 'https://images.unsplash.com/photo-1511919884226-fd3cad34687c?auto=format&fit=crop&w=800&q=70',
  building: 'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?auto=format&fit=crop&w=800&q=70',
};

async function clear() {
  for (const m of [User, Spot, Booking, Payment, Review, Payout, Dispute, Otp, LedgerEntry]) await m.deleteMany({});
}

async function seed() {
  const hosts = [
    await User.create({ name: 'Rahul Sharma', phone: '9876543210', role: 'host', rating: 4.8, reviewCount: 24, badges: ['Phone Verified', 'Top Host'], isVerified: true, vehicleNumber: 'KA01AB1234', vehicleType: 'sedan' }),
    await User.create({ name: 'Priya Nair', phone: '9988776655', role: 'host', rating: 4.9, reviewCount: 41, badges: ['Phone Verified', 'Society Approved', 'Top Host'], isVerified: true, vehicleNumber: 'KA02CD5678', vehicleType: 'hatchback' }),
    await User.create({ name: 'Admin', phone: '9000000000', role: 'admin', rating: 5, reviewCount: 0, isVerified: true }),
  ];
  const drivers = [
    await User.create({ name: 'Arjun Mehta', phone: '9123456789', role: 'driver', rating: 4.7, reviewCount: 12, isVerified: true, vehicleNumber: 'KA03EF9012', vehicleType: 'hatchback', walletBalance: 500 }),
    await User.create({ name: 'Sneha Iyer', phone: '9234567890', role: 'driver', rating: 4.9, reviewCount: 18, isVerified: true, vehicleNumber: 'KA04GH3456', vehicleType: 'suv' }),
    await User.create({ name: 'Vikram Rao', phone: '9345678901', role: 'driver', rating: 4.6, reviewCount: 9, isVerified: true, vehicleNumber: 'KA05JK7890', vehicleType: 'ev' }),
  ];

  const spotDefs = [
    { title: 'Covered slot near Forum Mall', city: 'Bengaluru', locality: 'Koramangala', lat: 12.9352, lng: 77.6245, buildingName: 'Jain Heights', slotNo: 'B1-12', pricePerHour: 45, pricePerDay: 220, pricePerMonth: 3200, amenities: { covered: true, cctv: true, evCharging: false }, gateInstructions: 'Use intercom 101, collect token from security.', societyRules: ['No overnight parking for guests.', 'Visitor pass mandatory.'] },
    { title: 'Open spot in HSR Sector 2', city: 'Bengaluru', locality: 'HSR Layout', lat: 12.9116, lng: 77.6446, buildingName: 'Greenwood Apartments', slotNo: 'G-03', pricePerHour: 30, pricePerDay: 160, pricePerMonth: 2400, amenities: { covered: false, cctv: true, evCharging: false } },
    { title: 'EV charging slot HSR', city: 'Bengaluru', locality: 'HSR Layout', lat: 12.9176, lng: 77.6512, buildingName: 'DSR Plaza', slotNo: 'EV-2', pricePerHour: 55, pricePerDay: 280, pricePerMonth: 3800, amenities: { covered: true, cctv: true, evCharging: true } },
    { title: 'Indiranagar 12th main covered', city: 'Bengaluru', locality: 'Indiranagar', lat: 12.9784, lng: 77.6408, buildingName: 'Sterling Residency', slotNo: 'A-7', pricePerHour: 60, pricePerDay: 300, pricePerMonth: 4200, amenities: { covered: true, cctv: true, evCharging: false } },
    { title: 'Budget spot Indiranagar', city: 'Bengaluru', locality: 'Indiranagar', lat: 12.9716, lng: 77.6412, buildingName: 'Old School Lane', slotNo: 'OS-1', pricePerHour: 25, pricePerDay: 130, pricePerMonth: 1900, amenities: { covered: false, cctv: false, evCharging: false } },
    { title: 'Bellandur office associate slot', city: 'Bengaluru', locality: 'Bellandur', lat: 12.9304, lng: 77.6784, buildingName: 'RMZ Ecospace', slotNo: 'Tower-A P2', pricePerHour: 50, pricePerDay: 250, pricePerMonth: 3500, amenities: { covered: true, cctv: true, evCharging: true }, gateInstructions: 'Take left after gate 2, level P2.' },
    { title: 'Bellandur apartment slot', city: 'Bengaluru', locality: 'Bellandur', lat: 12.9378, lng: 77.6845, buildingName: 'Prestige Lake Ridge', slotNo: 'T2-B1', pricePerHour: 35, pricePerDay: 180, pricePerMonth: 2600, amenities: { covered: true, cctv: false, evCharging: false } },
    { title: 'MG Road metro linked spot', city: 'Bengaluru', locality: 'MG Road', lat: 12.9756, lng: 77.6068, buildingName: 'Brigade Gateway', slotNo: 'UG-14', pricePerHour: 70, pricePerDay: 350, pricePerMonth: 4800, amenities: { covered: true, cctv: true, evCharging: false } },
    { title: 'Koramangala 5th block', city: 'Bengaluru', locality: 'Koramangala', lat: 12.9423, lng: 77.6201, buildingName: 'SJR Luminare', slotNo: 'B2-05', pricePerHour: 40, pricePerDay: 200, pricePerMonth: 2900, amenities: { covered: true, cctv: true, evCharging: false } },
    { title: 'Koramangala 1st block EV', city: 'Bengaluru', locality: 'Koramangala', lat: 12.9289, lng: 77.6302, buildingName: 'Applewoods', slotNo: 'EV-1', pricePerHour: 50, pricePerDay: 240, pricePerMonth: 3300, amenities: { covered: false, cctv: true, evCharging: true } },
    { title: 'Bellandur Sarjapur road', city: 'Bengaluru', locality: 'Bellandur', lat: 12.9211, lng: 77.6978, buildingName: 'Embassy Golf Links', slotNo: 'P1-22', pricePerHour: 45, pricePerDay: 230, pricePerMonth: 3400, amenities: { covered: true, cctv: true, evCharging: false } },
    { title: 'MG Road night friendly', city: 'Bengaluru', locality: 'MG Road', lat: 12.9683, lng: 77.6189, buildingName: 'Young Men\'s Indian Association', slotNo: 'V-3', pricePerHour: 28, pricePerDay: 140, pricePerMonth: 2100, amenities: { covered: false, cctv: true, evCharging: false } },
    { title: 'Andheri West building', city: 'Mumbai', locality: 'Andheri', lat: 19.1136, lng: 72.8697, buildingName: 'Oberoi Splendor', slotNo: 'P2-08', pricePerHour: 48, pricePerDay: 240, pricePerMonth: 3600, amenities: { covered: true, cctv: true, evCharging: false } },
    { title: 'Andheri MIDC office slot', city: 'Mumbai', locality: 'Andheri', lat: 19.1278, lng: 72.8356, buildingName: 'MIDC IT Park', slotNo: 'B-15', pricePerHour: 42, pricePerDay: 210, pricePerMonth: 3100, amenities: { covered: true, cctv: true, evCharging: true } },
    { title: 'Andheri budget open', city: 'Mumbai', locality: 'Andheri', lat: 19.1023, lng: 72.8765, buildingName: 'Shanti Nagar Society', slotNo: 'S-4', pricePerHour: 22, pricePerDay: 110, pricePerMonth: 1700, amenities: { covered: false, cctv: false, evCharging: false } },
    { title: 'Bandra Hill Road', city: 'Mumbai', locality: 'Bandra', lat: 19.0596, lng: 72.8296, buildingName: 'Pali Hill Residency', slotNo: 'A-11', pricePerHour: 65, pricePerDay: 320, pricePerMonth: 4600, amenities: { covered: true, cctv: true, evCharging: false } },
    { title: 'Bandra Kurla complex', city: 'Mumbai', locality: 'Bandra', lat: 19.0656, lng: 72.8678, buildingName: 'One BKC', slotNo: 'L1-03', pricePerHour: 55, pricePerDay: 270, pricePerMonth: 3900, amenities: { covered: true, cctv: true, evCharging: true } },
    { title: 'Bandra linking road', city: 'Mumbai', locality: 'Bandra', lat: 19.0712, lng: 72.8401, buildingName: 'Khar Gymkhana', slotNo: 'G-2', pricePerHour: 32, pricePerDay: 160, pricePerMonth: 2300, amenities: { covered: false, cctv: true, evCharging: false } },
  ];
  const photoKeys = [PHOTOS.car1, PHOTOS.car2, PHOTOS.car3, PHOTOS.car4, PHOTOS.car5, PHOTOS.car6];
  const spots = [];
  spotDefs.forEach((d, i) => {
    d.address = d.address || `${d.locality || 'Central'}, ${d.city}`;
    const host = i < 6 ? hosts[0] : i < 12 ? hosts[0] : hosts[1];
    spots.push({
      ...d,
      pricePerHourPaise: toPaise(d.pricePerHour, 'pricePerHour'),
      pricePerDayPaise: d.pricePerDay != null ? toPaise(d.pricePerDay, 'pricePerDay') : undefined,
      pricePerMonthPaise: d.pricePerMonth != null ? toPaise(d.pricePerMonth, 'pricePerMonth') : undefined,
      location: { type: 'Point', coordinates: [d.lng, d.lat] },
      hostId: host._id,
      photos: [photoKeys[i % photoKeys.length], PHOTOS.building],
      status: i === 12 ? 'pending' : 'approved',
      isListed: i !== 12,
      rating: RUPEE(4 + Math.random()),
      reviewCount: Math.floor(Math.random() * 40) + 5,
      capacity: 1,
      autoSchedule: { start: '00:00', end: '23:59', days: [0, 1, 2, 3, 4, 5, 6] },
    });
  });
  const createdSpots = await Spot.insertMany(spots);

  const techpark = await Spot.create({
    hostId: hosts[1]._id,
    title: 'TechPark Bellandur - 120 spots',
    address: 'Bellandur, Bengaluru, Karnataka',
    city: 'Bengaluru', locality: 'Bellandur', lat: 12.9304, lng: 77.6784,
    location: { type: 'Point', coordinates: [77.6784, 12.9304] },
    photos: [PHOTOS.building, PHOTOS.car1],
    buildingName: 'TechPark Bellandur', slotNo: 'Shared zone A-H',
    vehicleTypes: ['bike', 'scooter', 'hatchback', 'sedan', 'suv', 'ev'],
    pricePerHour: 60, pricePerDay: 300, pricePerMonth: 999,
    amenities: { covered: true, cctv: true, evCharging: true },
    isListed: true, isBulk: true, capacity: 120,
    autoSchedule: { start: '20:00', end: '08:00', days: [0,1,2,3,4,5,6] },
    status: 'approved', rating: 4.7, reviewCount: 88,
    gateInstructions: 'Scan QR at TechPark north gate after 8 PM.',
    societyRules: ['Monthly pass holders only during night mode.', 'Resident ID mandatory.'],
  });

  const now = Date.now();
  const day = 86400000;
  const reviewed = [
    { driver: drivers[0], hostEarning: 150, daysAgo: 26, rating: 5, comment: 'Perfect spot, secure and easy entry.' },
    { driver: drivers[1], hostEarning: 150, daysAgo: 21, rating: 4, comment: 'Great value, CCTV footage felt safe.' },
    { driver: drivers[2], hostEarning: 150, daysAgo: 17, rating: 5, comment: 'Host was responsive, loved the EV charger.' },
    { driver: drivers[0], hostEarning: 150, daysAgo: 12, rating: 4, comment: 'Convenient for office, slight walk from gate.' },
    { driver: drivers[1], hostEarning: 150, daysAgo: 8, rating: 5, comment: 'Reliable daily parking, recommended.' },
  ];
  const bookings = [];
  for (const r of reviewed) {
    const spot = createdSpots[Math.floor(Math.random() * 12)];
    const start = new Date(now - r.daysAgo * day);
    start.setHours(10, 0, 0, 0);
    const end = new Date(start); end.setHours(19, 0, 0, 0);
    const money = moneyBreakdown(r.hostEarning);
    const b = await Booking.create({ spotId: spot._id, driverId: r.driver._id, hostId: spot.hostId, startTime: start, endTime: end, type: 'fullDay', status: 'checkedOut', ...money, checkedInAt: new Date(start.getTime() + 10 * 60000), checkedOutAt: end, qrToken: Math.random().toString(36).slice(2), gateOtp: String(Math.floor(1000 + Math.random() * 9000)) });
    bookings.push(b);
    await Review.create({ bookingId: b._id, fromId: r.driver._id, toId: spot.hostId, rating: r.rating, comment: r.comment });
  }

  // Exactly 19 total current-month completed bookings for host Rahul totaling 2850.
  for (let i = 0; i < 14; i++) {
    const spot = createdSpots[i % 6];
    const start = new Date(now - (2 + i) * day);
    start.setHours(10, 0, 0, 0);
    const end = new Date(start); end.setHours(19, 0, 0, 0);
    const money = moneyBreakdown(150);
    bookings.push(await Booking.create({ spotId: spot._id, driverId: drivers[i % 3]._id, hostId: hosts[0]._id, startTime: start, endTime: end, type: 'fullDay', status: 'checkedOut', ...money, checkedInAt: new Date(start.getTime() + 10 * 60000), checkedOutAt: end, qrToken: Math.random().toString(36).slice(2), gateOtp: String(Math.floor(1000 + Math.random() * 9000)) }));
  }

  const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
  const tomorrow = new Date(todayStart.getTime() + day);
  const mkBooking = async (spot, driver, host, start, end, type, status, extra = {}) => {
    const money = moneyBreakdown(type === 'monthly' ? spot.pricePerMonth : type === 'fullDay' ? spot.pricePerDay : Math.round((end - start) / 3600000) * spot.pricePerHour);
    return Booking.create({ spotId: spot._id, driverId: driver._id, hostId: host._id, startTime: start, endTime: end, type, status, ...money, ...extra, qrToken: Math.random().toString(36).slice(2), gateOtp: String(Math.floor(1000 + Math.random() * 9000)) });
  };
  const activeBooking = await mkBooking(createdSpots[0], drivers[0], hosts[0], new Date(now - 3600000), new Date(now + 4 * 3600000), 'fullDay', 'checkedIn', { checkedInAt: new Date(now - 3300000) });
  await Payment.create({ bookingId: activeBooking._id, userId: drivers[0]._id, method: 'wallet', gateway: 'internal', amount: activeBooking.totalAmount, status: 'escrow', meta: { seeded: true } });
  const todayBooking = await mkBooking(createdSpots[1], drivers[1], hosts[0], new Date(now - 2 * 3600000), new Date(now + 2 * 3600000), 'fullDay', 'checkedIn', { checkedInAt: new Date(now - 7200000) });
  await Payment.create({ bookingId: todayBooking._id, userId: drivers[1]._id, method: 'upi', amount: todayBooking.totalAmount, status: 'escrow', meta: { simulate: true } });
  await mkBooking(techpark, drivers[2], hosts[1], new Date(todayStart.getTime() + 20 * 3600000), new Date(tomorrow.getTime() + 8 * 3600000), 'monthly', 'confirmed');

  await Payment.create({ bookingId: bookings[0]._id, userId: bookings[0].driverId, method: 'wallet', amount: bookings[0].totalAmount, status: 'released', meta: { reason: 'seed' } });
  await Payout.create({ hostId: hosts[0]._id, amount: 1500, upiId: 'rahul@upi', status: 'requested' });
  await Payout.create({ hostId: hosts[0]._id, amount: 3000, upiId: 'rahul@upi', status: 'paid', processedAt: new Date(now - 3 * day) });
  await Dispute.create({ bookingId: bookings[1]._id, raisedBy: drivers[0]._id, reason: 'gateDenied', description: 'Guard did not accept the OTP.', status: 'open' });

  await User.findByIdAndUpdate(hosts[0]._id, { walletBalance: 2850, walletBalancePaise: toPaise(2850) });
  const agg = await Review.aggregate([{ $group: { _id: '$toId', avg: { $avg: '$rating' }, count: { $sum: 1 } } }]);
  for (const row of agg) {
    await User.findByIdAndUpdate(row._id, { rating: RUPEE(row.avg), reviewCount: row.count });
  }
  console.log(`[seed] done: hosts=${hosts.length} drivers=${drivers.length} spots=${createdSpots.length + 1} bookings=${bookings.length + 4}`);
}

async function main() {
  await connect();
  const force = process.argv.includes('--force');
  const count = await User.countDocuments();
  if (count === 0 || force) {
    if (force) await clear();
    await seed();
    console.log('[seed] completed');
  } else {
    console.log('[seed] already seeded, skipping (use --force to reseed)');
  }
  await close();
}

if (require.main === module) {
  main().catch((err) => { console.error('[seed] failed', err); process.exit(1); });
}

module.exports = { seed, main, clear };
