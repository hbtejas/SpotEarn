function resolveJobScheduler(config) {
  if (!config.runJobs) return 'off';
  return config.useQueue ? 'bullmq' : 'cron';
}

module.exports = { resolveJobScheduler };
