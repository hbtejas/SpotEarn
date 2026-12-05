import { corsHeaders } from './cors.ts';

export function json(req: Request, data: unknown, status = 200, extraHeaders: Record<string, string> = {}) {
  const requestId = req.headers.get('x-request-id') || crypto.randomUUID();
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId, ...corsHeaders(req), ...extraHeaders },
  });
}

export function error(req: Request, message: string, status = 400, code = 'BAD_REQUEST') {
  return json(req, { error: { code, message } }, status);
}

export function handleError(req: Request, errOrMessage: unknown, fallbackStatus = 500, fallbackCode = 'ERROR') {
  const error = errOrMessage as any;
  const status = error?.status || fallbackStatus;
  const code = error?.code || fallbackCode;
  const message = status >= 500 ? 'Request failed' : (error?.message || String(errOrMessage));
  if (status >= 500) console.error('[edge]', code, error?.message || error);
  return json(req, { error: { code, message } }, status);
}

export async function parseJson(req: Request) {
  const text = await req.text();
  if (!text) return {};
  try { return JSON.parse(text); } catch { throw Object.assign(new Error('Invalid JSON body'), { status: 400, code: 'BAD_JSON' }); }
}
