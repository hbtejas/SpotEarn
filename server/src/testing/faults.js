function failAt(stage) {
  if (process.env.NODE_ENV !== 'test') return;
  if (process.env.SPOTEARN_FAIL_STAGE === stage) {
    throw Object.assign(new Error(`Injected failure at ${stage}`), { status: 500, code: 'INJECTED_FAILURE' });
  }
}

module.exports = { failAt };
