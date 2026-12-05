import { env } from '../_shared/env.ts';
import { admin } from '../_shared/supabase.ts';

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  if (!env.cronSecret || req.headers.get('x-cron-secret') !== env.cronSecret) return new Response('Forbidden', { status: 403 });
  try {
    const [holds, noShows, overstays, notifications] = await Promise.all([
      admin.rpc('expire_holds'),
      admin.rpc('process_no_shows'),
      admin.rpc('process_overstays'),
      admin.rpc('drain_notifications'),
    ]);
    return new Response(JSON.stringify({
      holds: holds.data ?? 0,
      noShows: noShows.data ?? 0,
      overstays: overstays.data ?? 0,
      notifications: notifications.data ?? 0,
    }), { headers: { 'Content-Type': 'application/json' } });
  } catch (error) {
    console.error('[scheduled]', (error as Error).message);
    return new Response(JSON.stringify({ error: 'Scheduled job failed' }), { status: 500, headers: { 'Content-Type': 'application/json' } });
  }
});
