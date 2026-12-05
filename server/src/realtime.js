const { Server } = require('socket.io');
const { createAdapter } = require('@socket.io/redis-adapter');
const config = require('./config');
const { tokenFor } = require('./utils');
const { getSocketClients } = require('./redis');
const { resolveScope, canAccessBooking } = require('./middleware/scope');
const { sendToUser } = require('./services/push.service');

const viewers = new Map(); // spotId -> Set<socket.id>
const socketsByUser = new Map();

function addViewer(spotId, socketId) {
  if (!viewers.has(spotId)) viewers.set(spotId, new Set());
  viewers.get(spotId).add(socketId);
  broadcastCount(spotId);
}

function removeViewer(spotId, socketId) {
  const set = viewers.get(spotId);
  if (set) {
    set.delete(socketId);
    if (set.size === 0) viewers.delete(spotId);
    broadcastCount(spotId);
  }
}

function broadcastCount(spotId) {
  const real = viewers.get(spotId)?.size || 0;
  const demo = config.demoViewers ? Math.floor(Math.random() * 3) + 1 : 0;
  const count = Math.max(real, demo);
  global.io?.to(`spot:${spotId}`)?.emit('viewing_count', { spotId, count });
}

function init(server) {
  const io = new Server(server, {
    cors: { origin: config.clientOrigin.split(',').map((s) => s.trim()), credentials: true },
    path: '/socket.io',
  });

  global.io = io;
  const redisClients = getSocketClients();
  if (redisClients) {
    io.adapter(createAdapter(redisClients.pubClient, redisClients.subClient));
    console.log('[realtime] Redis adapter enabled');
  }

  io.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    if (!token) return next(new Error('unauthorized'));
    try {
      const payload = require('jsonwebtoken').verify(token, config.jwtSecret);
      socket.user = payload;
      next();
    } catch (err) {
      next(new Error('unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    const userId = socket.user?.userId;
    if (userId) {
      if (!socketsByUser.has(userId)) socketsByUser.set(userId, new Set());
      socketsByUser.get(userId).add(socket.id);
      socket.join(`user:${userId}`);
    }
    socket.on('join-city', (city) => city && socket.join(`city:${city}`));
    socket.on('leave-city', (city) => city && socket.leave(`city:${city}`));
    socket.on('join-spot', (spotId) => spotId && (socket.join(`spot:${spotId}`), addViewer(spotId, socket.id)));
    socket.on('leave-spot', (spotId) => spotId && (socket.leave(`spot:${spotId}`), removeViewer(spotId, socket.id)));
    socket.on('join-booking', async (bookingId) => {
      if (!bookingId) return;
      try {
        const { Booking } = require('./models');
        const booking = await Booking.findById(bookingId).select('driverId hostId spotId buildingId organizationId');
        if (!booking) return;
        const user = socket.user || {};
        const resolved = user.userId ? await resolveScope(user.userId, user.permissions || []) : { scope: { global: false, legacy: true }, permissions: [] };
        const actor = { user: { ...user, permissions: resolved.permissions }, scope: resolved.scope };
        if (await canAccessBooking(actor, booking)) socket.join(`booking:${String(bookingId)}`);
        else socket.emit('booking:error', { code: 'FORBIDDEN', message: 'Not allowed' });
      } catch (err) {
        socket.emit('booking:error', { code: 'FORBIDDEN', message: 'Not allowed' });
      }
    });
    socket.on('ping', () => socket.emit('pong'));
  });

  return io;
}

function emitSpot(spot, event = 'spot_listed') {
  if (!global.io || !spot) return;
  const payload = spot.toJSON ? spot.toJSON() : spot;
  global.io.to(`city:${payload.city}`).emit(event, payload);
  global.io.to(`spot:${payload._id}`).emit(event, payload);
}

function emitBooking(booking, event = 'spot_booked') {
  if (!global.io || !booking) return;
  const payload = booking.toJSON ? booking.toJSON() : booking;
  const spotRef = payload.spotId;
  const spotId = spotRef && typeof spotRef === 'object' ? String(spotRef._id) : String(spotRef || '');
  const city = payload.city || (spotRef && typeof spotRef === 'object' ? spotRef.city : '');
  if (spotId) global.io.to(`spot:${spotId}`).emit(event, payload);
  if (city) global.io.to(`city:${city}`).emit(event, payload);
  if (payload.hostId) global.io.to(`user:${String(payload.hostId._id || payload.hostId)}`).emit(event, payload);
  if (payload.driverId) global.io.to(`user:${String(payload.driverId._id || payload.driverId)}`).emit(event, payload);
  global.io.to(`booking:${payload._id}`).emit('booking_status', payload);
}

function emitToUser(userId, event, payload) {
  global.io?.to(`user:${userId}`).emit(event, payload);
}

async function notify(userId, notification) {
  try {
    const { Notification } = require('./models');
    const saved = await Notification.create({ userId, type: notification.type || 'info', title: notification.title || 'SpotEarn', body: notification.body || '', data: notification.data });
    global.io?.to(`user:${userId}`).emit('notification', saved.toJSON());
    void sendToUser(userId, notification).catch((error) => console.error('[notify:push]', error.message));
    return saved;
  } catch (err) {
    console.error('[notify] failed', err.message);
    return null;
  }
}

module.exports = { init, emitSpot, emitBooking, emitToUser, notify };
