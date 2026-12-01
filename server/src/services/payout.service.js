const config = require('../config');

const PROVIDERS = {
  manual: {
    name: 'manual',
    async initiate(payout) {
      return { provider: 'manual', providerRef: null, status: 'approved', payout };
    },
  },
};

function provider() {
  const selected = PROVIDERS[config.payoutProvider];
  if (!selected) throw Object.assign(new Error(`Unsupported payout provider: ${config.payoutProvider}`), { status: 503, code: 'PAYOUT_PROVIDER_UNAVAILABLE' });
  return selected;
}

async function initiate(payout) {
  return provider().initiate(payout);
}

module.exports = { PROVIDERS, provider, initiate, name: () => config.payoutProvider };
