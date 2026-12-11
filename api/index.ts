import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApiApp } from '../src/server/apiApp';

const app = createApiApp({
  runtime: 'vercel',
  wsSignal: false,
});

export function normalizeVercelReqUrl(rawUrl: string | undefined): string {
  const urlStr = rawUrl || '/';
  try {
    const parsed = new URL(urlStr, 'http://localhost');
    const rewrittenPath = parsed.searchParams.get('__path');
    if (
      rewrittenPath &&
      !rewrittenPath.startsWith('//') &&
      !rewrittenPath.includes('..') &&
      (rewrittenPath.startsWith('/api/') ||
        rewrittenPath === '/auth/callback' ||
        rewrittenPath === '/auth/callback/')
    ) {
      parsed.searchParams.delete('__path');
      const qs = parsed.searchParams.toString();
      return qs ? `${rewrittenPath}?${qs}` : rewrittenPath;
    }
  } catch {
    // Keep original URL if parsing fails
  }
  return urlStr;
}

export default function handler(req: IncomingMessage, res: ServerResponse) {
  req.url = normalizeVercelReqUrl(req.url);
  return app(req, res);
}
