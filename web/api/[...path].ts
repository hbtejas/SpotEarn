export default async function handler(req: any, res: any) {
  const supabaseUrl = process.env.SUPABASE_URL;
  if (!supabaseUrl) {
    res.status(503).json({ error: { code: 'SUPABASE_NOT_CONFIGURED', message: 'SUPABASE_URL is missing on the server' } });
    return;
  }
  const url = new URL(req.url || '/', 'https://spotearn.local');
  const path = url.pathname.replace(/^\/api\/?/, '');
  const allowed = ['auth/', 'payments/', 'photos', 'health'];
  if (!path || !allowed.some((prefix) => path === prefix || path.startsWith(prefix))) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Function route not found' } });
    return;
  }
  const target = `${supabaseUrl.replace(/\/$/, '')}/functions/v1/${path}${url.search}`;
  const headers: Record<string, string> = {};
  for (const [key, value] of Object.entries(req.headers)) {
    if (!value || ['host', 'content-length', 'connection', 'accept-encoding'].includes(key)) continue;
    headers[key] = Array.isArray(value) ? value.join(',') : String(value);
  }
  headers['x-forwarded-host'] = req.headers.host || '';
  let body: BodyInit | undefined;
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    if (typeof req.body === 'string' || Buffer.isBuffer(req.body)) body = req.body;
    else if (req.body != null) body = JSON.stringify(req.body);
  }
  try {
    const response = await fetch(target, { method: req.method, headers, body, redirect: 'manual' });
    const payload = Buffer.from(await response.arrayBuffer());
    res.status(response.status);
    response.headers.forEach((value, key) => {
      if (key.toLowerCase() === 'set-cookie') return;
      if (['content-length', 'transfer-encoding', 'connection'].includes(key.toLowerCase())) return;
      res.setHeader(key, value);
    });
    const cookies = (response.headers as any).getSetCookie?.() || [];
    if (cookies.length) res.setHeader('set-cookie', cookies);
    else {
      const cookie = response.headers.get('set-cookie');
      if (cookie) res.setHeader('set-cookie', cookie);
    }
    res.send(payload);
  } catch (error: any) {
    res.status(502).json({ error: { code: 'PROXY_ERROR', message: 'Upstream request failed' } });
  }
}
