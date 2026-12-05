export const env = {
  supabaseUrl: Deno.env.get('SUPABASE_URL') || '',
  serviceRoleKey: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '',
  anonKey: Deno.env.get('SUPABASE_ANON_KEY') || '',
  appOrigin: Deno.env.get('APP_ORIGIN') || 'http://localhost:5174',
  cookieSecret: Deno.env.get('AUTH_COOKIE_SECRET') || '',
  razorpayKeyId: Deno.env.get('RAZORPAY_KEY_ID') || '',
  razorpayKeySecret: Deno.env.get('RAZORPAY_KEY_SECRET') || '',
  razorpayWebhookSecret: Deno.env.get('RAZORPAY_WEBHOOK_SECRET') || '',
  cronSecret: Deno.env.get('CRON_SECRET') || '',
  demoMode: Deno.env.get('DEMO_MODE') === 'true',
  secureCookies: (Deno.env.get('APP_ORIGIN') || '').startsWith('https://'),
};
