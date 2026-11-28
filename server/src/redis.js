const config = require('./config');

let client = null;
let pubClient = null;
let subClient = null;

function getRedis() {
  if (!config.redisUrl) return null;
  if (!client) {
    const Redis = require('ioredis');
    client = new Redis(config.redisUrl, { maxRetriesPerRequest: null, enableReadyCheck: true });
    client.on('error', (err) => console.error('[redis]', err.message));
  }
  return client;
}

function getSocketClients() {
  if (!config.redisUrl) return null;
  if (!pubClient) {
    const Redis = require('ioredis');
    pubClient = new Redis(config.redisUrl, { maxRetriesPerRequest: null });
    subClient = pubClient.duplicate();
    pubClient.on('error', (err) => console.error('[redis:pub]', err.message));
    subClient.on('error', (err) => console.error('[redis:sub]', err.message));
  }
  return { pubClient, subClient };
}

const RELEASE_SCRIPT = `if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) else return 0 end`;

async function withRedisLock(key, ttlMs, fn) {
  const redis = getRedis();
  if (!redis) return { acquired: false, value: await fn() };
  const owner = `${process.pid}:${Date.now()}:${Math.random().toString(36).slice(2)}`;
  for (let attempt = 0; attempt < 5; attempt++) {
    const acquired = await redis.set(key, owner, 'PX', ttlMs, 'NX');
    if (acquired === 'OK') {
      try {
        return { acquired: true, value: await fn() };
      } finally {
        try { await redis.eval(RELEASE_SCRIPT, 1, key, owner); } catch (err) { console.error('[redis:release]', err.message); }
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return { acquired: false, value: null };
}

async function closeRedis() {
  for (const connection of [client, pubClient, subClient]) {
    if (connection) {
      try { await connection.quit(); } catch {}
    }
  }
  client = null;
  pubClient = null;
  subClient = null;
}

module.exports = { getRedis, getSocketClients, withRedisLock, closeRedis };
