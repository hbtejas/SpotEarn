const IORedis = require('ioredis');
const { Queue, Worker } = require('bullmq');
const config = require('../config');
const { log } = require('../logging');

const QUEUE_NAME = 'spotearn-jobs';
let connection = null;
let queue = null;
let worker = null;

function getConnection() {
  if (!connection) {
    connection = new IORedis(config.redisUrl, { maxRetriesPerRequest: null, enableReadyCheck: true });
    connection.on('error', (error) => log('error', 'queue.redis', { message: error.message }));
  }
  return connection;
}

async function enqueue(name, data = {}, options = {}) {
  if (!config.useQueue) return { queued: false, mode: 'cron' };
  if (!queue) queue = new Queue(QUEUE_NAME, { connection: getConnection() });
  const job = await queue.add(name, data, {
    attempts: 3,
    backoff: { type: 'exponential', delay: 2000 },
    removeOnComplete: 100,
    removeOnFail: 500,
    ...options,
  });
  return { queued: true, id: job.id };
}

async function registerRepeats(repeats) {
  if (!config.useQueue) return { queued: false, jobs: [] };
  if (!queue) queue = new Queue(QUEUE_NAME, { connection: getConnection() });
  const result = [];
  for (const repeat of repeats) {
    const job = await queue.add(repeat.name, repeat.data || {}, {
      jobId: repeat.jobId,
      repeat: repeat.pattern
        ? { pattern: repeat.pattern, tz: 'Asia/Kolkata' }
        : { every: repeat.every },
      attempts: 3,
      backoff: { type: 'exponential', delay: 2000 },
      removeOnComplete: 100,
      removeOnFail: 500,
    });
    result.push({ name: repeat.name, id: job.id });
  }
  return { queued: true, jobs: result };
}

async function startWorkers(handlers) {
  if (!config.useQueue) return { started: false, mode: 'cron' };
  worker = new Worker(QUEUE_NAME, async (job) => {
    const handler = handlers[job.name];
    if (!handler) throw new Error(`No queue handler for ${job.name}`);
    return handler(job.data || {}, job);
  }, { connection: getConnection(), concurrency: 5 });

  worker.on('failed', (job, error) => {
    log('error', 'queue.jobFailed', { jobId: job?.id, name: job?.name, message: error?.message });
  });
  worker.on('completed', (job) => log('info', 'queue.jobCompleted', { jobId: job.id, name: job.name }));
  return { started: true, mode: 'bullmq' };
}

async function closeQueue() {
  if (worker) await worker.close();
  if (queue) await queue.close();
  if (connection) await connection.quit();
  worker = null;
  queue = null;
  connection = null;
}

module.exports = { QUEUE_NAME, enqueue, registerRepeats, startWorkers, closeQueue };
