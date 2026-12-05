import { preflight } from '../_shared/cors.ts';
import { json, error, handleError } from '../_shared/response.ts';
import { admin } from '../_shared/supabase.ts';

Deno.serve(async (req) => {
  const options = preflight(req);
  if (options) return options;
  try {
    const path = new URL(req.url).searchParams.get('path') || '';
    if (!path || path.includes('..') || !/\.(jpe?g|png|webp)$/i.test(path)) return error(req, 'Invalid photo path', 400, 'BAD_PATH');
    const { data: referenced, error: referenceError } = await admin.from('spots').select('id').eq('status', 'approved').eq('is_listed', true).contains('photos', [path]).maybeSingle();
    if (referenceError) throw referenceError;
    if (!referenced) return error(req, 'Photo unavailable', 404, 'NOT_FOUND');
    const { data, error: signError } = await admin.storage.from('spot-photos').createSignedUrl(path, 3600);
    if (signError || !data?.signedUrl) return error(req, 'Photo unavailable', 404, 'NOT_FOUND');
    return json(req, { url: data.signedUrl, expiresIn: 3600 });
  } catch (err) {
    return handleError(req, err);
  }
});
