import { env } from '../_shared/env.ts';
import { admin } from '../_shared/supabase.ts';

const encoder = new TextEncoder();

async function hmacHex(value: string, secret: string) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(value));
  return [...new Uint8Array(signature)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  try {
    const raw = await req.text();
    const signature = req.headers.get('x-razorpay-signature') || '';
    const expected = await hmacHex(raw, env.razorpayWebhookSecret);
    if (!env.razorpayWebhookSecret || signature.length !== expected.length) return json({ error: 'Invalid signature' }, 401);
    let mismatch = 0;
    for (let i = 0; i < signature.length; i++) mismatch |= signature.charCodeAt(i) ^ expected.charCodeAt(i);
    if (mismatch !== 0) return json({ error: 'Invalid signature' }, 401);

    const payload = JSON.parse(raw);
    const event = String(payload.event || 'unknown');
    const paymentEntity = payload.payload?.payment?.entity;
    const eventId = req.headers.get('x-razorpay-event-id') || `${event}:${paymentEntity?.id || payload.created_at || 'unknown'}`;
    const payloadHash = await hmacHex(raw, env.razorpayWebhookSecret);

    let eventRow: any;
    const { data: inserted, error: eventError } = await admin.from('webhook_events').insert({ provider: 'razorpay', event_id: eventId, payload_hash: payloadHash }).select('id').maybeSingle();
    if (eventError?.code === '23505') {
      const { data: existing, error: lookupError } = await admin.from('webhook_events').select('id,processed_at,payload_hash').eq('provider','razorpay').eq('event_id',eventId).maybeSingle();
      if (lookupError) throw lookupError;
      if (!existing || existing.payload_hash !== payloadHash) return json({ error: 'Webhook replay payload mismatch' }, 409);
      if (existing.processed_at) return json({ ok: true, duplicate: true });
      eventRow = existing;
    } else {
      if (eventError) throw eventError;
      eventRow = inserted;
    }

    if (event !== 'payment.captured' || !paymentEntity?.order_id || paymentEntity.status !== 'captured' || paymentEntity.currency !== 'INR') {
      await admin.from('webhook_events').update({ processed_at: new Date().toISOString() }).eq('id', eventRow.id);
      return json({ ok: true, ignored: true });
    }

    const orderId = paymentEntity.order_id;
    const { data: payment, error: paymentError } = await admin.from('payments').select('*').eq('razorpay_order_id', orderId).maybeSingle();
    if (paymentError) throw paymentError;
    if (!payment) return json({ error: 'Payment not found' }, 404);
    if (Number(paymentEntity.amount) !== Number(payment.expected_amount_paise)) return json({ error: 'Amount mismatch' }, 409);

    if (payment.status === 'released' || payment.status === 'escrow') {
      await admin.from('webhook_events').update({ processed_at: new Date().toISOString() }).eq('id', eventRow.id);
      return json({ ok: true, duplicate: true });
    }

    await admin.from('payments').update({ razorpay_payment_id: paymentEntity.id, signature_verified: true, status: 'escrow' }).eq('id', payment.id);
    if (payment.purpose === 'booking') {
      const { error: rpcError } = await admin.rpc('confirm_booking_paid', { p_booking_id: payment.booking_id, p_payment_id: payment.id });
      if (rpcError) throw rpcError;
    } else {
      const { error: rpcError } = await admin.rpc('credit_wallet_topup', { p_payment_id: payment.id });
      if (rpcError) throw rpcError;
    }
    await admin.from('webhook_events').update({ processed_at: new Date().toISOString() }).eq('id', eventRow.id);
    return json({ ok: true });
  } catch (error) {
    console.error('[razorpay-webhook]', (error as Error).message);
    return json({ error: 'Webhook processing failed' }, 500);
  }
});
