require('dotenv').config();
require('../seed.js').main().catch((err) => { console.error('[seed] failed', err); process.exit(1); });
