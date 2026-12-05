const { connect, close } = require('./db');
const { startJobs, closeQueue } = require('./jobs');
const { closeRedis } = require('./redis');
const { log } = require('./logging');
const config = require('./config');

async function start() {
  await connect();
  const mode = await startJobs();
  log('info', 'worker.started', { env: config.nodeEnv, redis: config.redisUrl ? 'enabled' : 'disabled', mode });
}

async function shutdown() {
  try {
    await closeQueue();
    await close();
    await closeRedis();
  } catch (error) {
    console.error('[worker] shutdown error', error);
  }
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

start().catch((error) => {
  console.error('[worker] failed to start', error);
  process.exit(1);
});
