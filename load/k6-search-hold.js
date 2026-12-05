import http from 'k6/http';
import { check, sleep } from 'k6';

const smoke = __ENV.LOAD_PROFILE === 'smoke';

export const options = smoke ? {
  scenarios: {
    search: { executor: 'constant-vus', vus: 5, duration: '15s', exec: 'search' },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    'http_req_duration{endpoint:nearby}': ['p(95)<500'],
    checks: ['rate>0.99'],
  },
} : {
  scenarios: {
    search: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '1m', target: 300 },
        { duration: '3m', target: 1000 },
        { duration: '1m', target: 0 },
      ],
      exec: 'search',
    },
    hold: {
      executor: 'constant-vus',
      vus: 100,
      duration: '4m',
      exec: 'hold',
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.001'],
    http_req_duration: ['p(95)<500'],
    'http_req_duration{endpoint:nearby}': ['p(95)<300'],
    'http_req_duration{endpoint:hold}': ['p(95)<800'],
    checks: ['rate>0.99'],
  },
};

const BASE = __ENV.BASE_URL || 'http://localhost:4000';
const TOKEN = __ENV.ACCESS_TOKEN || '';
const SPOT_ID = __ENV.SPOT_ID || '';

export function search() {
  const response = http.get(`${BASE}/api/spots/nearby?lat=12.9352&lng=77.6245&radius=10`, {
    headers: { Authorization: `Bearer ${TOKEN}` },
    tags: { endpoint: 'nearby' },
  });
  check(response, { 'nearby 200': (r) => r.status === 200 });
  sleep(0.2);
}

export function hold() {
  if (!SPOT_ID) return;
  const start = new Date(Date.now() + 86400000);
  const end = new Date(start.getTime() + 3600000);
  const response = http.post(`${BASE}/api/bookings/hold`, JSON.stringify({
    spotId: SPOT_ID,
    startTime: start.toISOString(),
    endTime: end.toISOString(),
    type: 'hourly',
  }), {
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TOKEN}` },
    tags: { endpoint: 'hold' },
  });
  check(response, { 'hold success or sold out': (r) => [200, 409].includes(r.status) });
  sleep(1);
}
