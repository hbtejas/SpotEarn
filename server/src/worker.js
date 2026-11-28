const { connect, close } = require('./db');
const { startJobs } = require('./jobs');
const { closeRedis } = require('./redis');
const config = require('./config');

async function start() {
  await connect();
  if (config.runJobs) startJobs();
  console.log(`[worker] started env=${config.nodeEnv} redis=${config.redisUrl ? 'enabled' : 'disabled'}`);
}

async function shutdown() {
  await close();
  await closeRedis();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

start().catch((error) => {
  console.error('[worker] failed to start', error);
  process.exit(1);
});
