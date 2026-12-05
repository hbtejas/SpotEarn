import { env } from '../_shared/env.ts';
import { admin } from '../_shared/supabase.ts';

Deno.serve(async () => {
  const started = Date.now();
  let db = false;
  try {
    const { error } = await admin.from('pilot_config').select('key').limit(1);
    db = !error;
  } catch { db = false; }
  return new Response(JSON.stringify({
    status: db ? 'ok' : 'degraded',
    db,
    transactions: db,
    demoMode: env.demoMode,
    razorpayConfigured: Boolean(env.razorpayKeyId && env.razorpayKeySecret),
    webhookConfigured: Boolean(env.razorpayWebhookSecret),
    latencyMs: Date.now() - started,
  }), { status: db ? 200 : 503, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
});
