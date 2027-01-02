import type { IncomingMessage, ServerResponse } from 'node:http';

export interface HealthResponse {
  ok: true;
  vercel: boolean;
  kvConfigured: boolean;
}

export function buildHealthPayload(
  env: Record<string, string | undefined> = process.env,
): HealthResponse {
  return {
    ok: true,
    vercel: Boolean(env.VERCEL),
    kvConfigured: Boolean(env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL),
  };
}

export default function handler(
  req: IncomingMessage,
  res: ServerResponse,
): void {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  const method = (req.method || 'GET').toUpperCase();
  if (method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  if (method !== 'GET' && method !== 'HEAD') {
    res.statusCode = 405;
    res.end(JSON.stringify({ ok: false, error: 'Method not allowed' }));
    return;
  }

  res.statusCode = 200;
  if (method === 'HEAD') {
    res.end();
    return;
  }

  res.end(JSON.stringify(buildHealthPayload()));
}
