import { env } from './env.ts';

const allowed = new Set([env.appOrigin, 'http://localhost:5174', 'http://localhost:5173']);

export function corsHeaders(req: Request) {
  const origin = req.headers.get('origin') || '';
  return {
    'Access-Control-Allow-Origin': allowed.has(origin) ? origin : env.appOrigin,
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization,Content-Type,Idempotency-Key,X-Requested-With,X-Cron-Secret,X-Razorpay-Signature',
    'Vary': 'Origin',
  };
}

export function assertOrigin(req: Request) {
  const origin = req.headers.get('origin');
  const mutating = !['GET','HEAD','OPTIONS'].includes(req.method.toUpperCase());
  if (mutating && !origin) throw Object.assign(new Error('Origin header required'), { status: 403, code: 'ORIGIN_REQUIRED' });
  if (origin && !allowed.has(origin)) throw Object.assign(new Error('Origin not allowed'), { status: 403, code: 'FORBIDDEN_ORIGIN' });
}

export function preflight(req: Request) {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(req) });
  return null;
}
