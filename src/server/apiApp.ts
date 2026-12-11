import express from 'express';
import crypto from 'node:crypto';

export interface ApiAppOptions {
  runtime: 'node' | 'vercel';
  wsSignal: boolean;
}

interface SealedSessionPayload {
  t: string;
  exp: number;
}

const EPHEMERAL_FALLBACK_KEY = crypto.randomBytes(32);

function getServerKey(): Buffer {
  const sessionSecret = process.env.SESSION_SECRET?.trim();
  if (sessionSecret) {
    return crypto.createHash('sha256').update(sessionSecret).digest();
  }
  const ghSecret = process.env.GITHUB_CLIENT_SECRET?.trim();
  if (ghSecret) {
    return crypto.createHash('sha256').update(`kotocode-session-v1:${ghSecret}`).digest();
  }
  return EPHEMERAL_FALLBACK_KEY;
}

export function signOAuthState(ttlMs = 10 * 60 * 1000): string {
  const nonce = crypto.randomBytes(16).toString('hex');
  const exp = Date.now() + ttlMs;
  const payload = `${nonce}.${exp}`;
  const sig = crypto.createHmac('sha256', getServerKey()).update(payload).digest('hex');
  return `${payload}.${sig}`;
}

export function verifyOAuthState(state: string): boolean {
  const parts = state.split('.');
  if (parts.length !== 3) return false;
  const [nonce, expStr, sigHex] = parts;
  if (!nonce || !expStr || !sigHex) return false;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || Date.now() > exp) return false;

  const expectedHex = crypto
    .createHmac('sha256', getServerKey())
    .update(`${nonce}.${expStr}`)
    .digest('hex');
  const a = Buffer.from(sigHex, 'hex');
  const b = Buffer.from(expectedHex, 'hex');
  if (a.length === 0 || a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function sealSessionToken(accessToken: string, ttlMs = 24 * 60 * 60 * 1000): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getServerKey(), iv);
  const data: SealedSessionPayload = {
    t: accessToken,
    exp: Date.now() + ttlMs,
  };
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(data), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${encrypted.toString('base64url')}.${tag.toString('base64url')}`;
}

export function unsealSessionToken(token: string): string | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const iv = Buffer.from(parts[0], 'base64url');
    const encrypted = Buffer.from(parts[1], 'base64url');
    const tag = Buffer.from(parts[2], 'base64url');
    if (iv.length !== 12 || tag.length !== 16) return null;
    const decipher = crypto.createDecipheriv('aes-256-gcm', getServerKey(), iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
    const parsed = JSON.parse(decrypted) as Partial<SealedSessionPayload>;
    if (typeof parsed.t !== 'string' || typeof parsed.exp !== 'number') return null;
    if (Date.now() > parsed.exp) return null;
    return parsed.t;
  } catch {
    return null;
  }
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getAppBaseUrl(req: express.Request): string {
  const envUrl = process.env.APP_URL?.trim();
  if (envUrl && envUrl !== 'MY_APP_URL' && /^https?:\/\//i.test(envUrl)) {
    return envUrl.replace(/\/+$/, '');
  }
  const protoHeader = req.headers['x-forwarded-proto'];
  const rawProto =
    (typeof protoHeader === 'string' ? protoHeader.split(',')[0]?.trim().toLowerCase() : undefined) ||
    req.protocol ||
    'http';
  const proto = rawProto === 'https' ? 'https' : 'http';
  const hostHeader = req.headers['x-forwarded-host'] || req.headers.host;
  const rawHost =
    (typeof hostHeader === 'string' ? hostHeader.split(',')[0]?.trim() : undefined) ||
    'localhost:3000';
  const host = /^[a-zA-Z0-9.-]+(?::\d{1,5})?$/.test(rawHost) ? rawHost : 'localhost:3000';
  return `${proto}://${host}`;
}

async function ghApiFetch<T>(
  token: string,
  endpoint: string,
  init: RequestInit = {},
): Promise<T> {
  const res = await fetch(`https://api.github.com${endpoint}`, {
    ...init,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'KotoCode-Editor',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init.headers || {}),
    },
  });
  if (!res.ok) {
    let msg = `GitHub API Error (${res.status})`;
    try {
      const errBody = (await res.json()) as { message?: string };
      if (errBody.message) msg = errBody.message;
    } catch {
      // ignore
    }
    const error = new Error(msg) as Error & { status?: number };
    error.status = res.status;
    throw error;
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

function getSessionTokenFromReq(req: express.Request): string | null {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) return null;
  const sealed = auth.slice(7).trim();
  return unsealSessionToken(sealed);
}

export function createApiApp(options: ApiAppOptions): express.Express {
  const app = express();
  const jsonParser = express.json({ limit: '10mb' });

  // Guard against pre-parsed bodies in serverless runtimes (e.g. Vercel)
  app.use((req, res, next) => {
    if (req.body !== undefined) {
      next();
      return;
    }
    jsonParser(req, res, next);
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      runtime: options.runtime,
      wsSignal: options.wsSignal,
      timestamp: Date.now(),
    });
  });

  app.get('/api/github/auth/status', (req, res) => {
    const clientId = process.env.GITHUB_CLIENT_ID?.trim() || '';
    const clientSecret = process.env.GITHUB_CLIENT_SECRET?.trim() || '';
    const baseUrl = getAppBaseUrl(req);
    res.json({
      oauthConfigured: Boolean(clientId && clientSecret),
      callbackUrl: `${baseUrl}/auth/callback`,
    });
  });

  app.get('/api/github/auth/url', (req, res) => {
    const clientId = process.env.GITHUB_CLIENT_ID?.trim() || '';
    const clientSecret = process.env.GITHUB_CLIENT_SECRET?.trim() || '';
    if (!clientId || !clientSecret) {
      res.status(503).json({
        error: 'GITHUB_CLIENT_ID / GITHUB_CLIENT_SECRET がサーバーに設定されていません。',
      });
      return;
    }

    const state = signOAuthState();
    const redirectUri = `${getAppBaseUrl(req)}/auth/callback`;
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      scope: 'repo read:user',
      state,
    });

    res.json({
      url: `https://github.com/login/oauth/authorize?${params.toString()}`,
    });
  });

  app.get(['/auth/callback', '/auth/callback/'], async (req, res) => {
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';

    if (!code || !state || !verifyOAuthState(state)) {
      res.status(400).send(`
        <!doctype html><html lang="ja"><body style="font-family:sans-serif;padding:24px;">
          <p>認証セッションが無効または期限切れです。ウィンドウを閉じてやり直してください。</p>
        </body></html>
      `);
      return;
    }

    const clientId = process.env.GITHUB_CLIENT_ID?.trim() || '';
    const clientSecret = process.env.GITHUB_CLIENT_SECRET?.trim() || '';
    if (!clientId || !clientSecret) {
      res.status(500).send('OAuth is not configured on the server.');
      return;
    }

    try {
      const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          client_id: clientId,
          client_secret: clientSecret,
          code,
          redirect_uri: `${getAppBaseUrl(req)}/auth/callback`,
        }),
      });
      const tokenJson = (await tokenRes.json()) as { access_token?: string; error_description?: string };
      if (!tokenJson.access_token) {
        throw new Error(tokenJson.error_description || 'アクセストークンの取得に失敗しました');
      }

      const sessionToken = sealSessionToken(tokenJson.access_token);
      const safeInlineJson = (value: unknown): string =>
        JSON.stringify(value).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
      const payloadJson = safeInlineJson({
        type: 'OAUTH_AUTH_SUCCESS',
        sessionToken,
      });
      const targetOriginJson = safeInlineJson(getAppBaseUrl(req));

      res.send(`<!doctype html>
<html lang="ja">
  <head><meta charset="utf-8"><title>GitHub 認証完了</title></head>
  <body style="font-family:sans-serif;background:#0d1117;color:#f8fafc;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;">
    <p>GitHub 認証が完了しました。ウィンドウを閉じています...</p>
    <script>
      if (window.opener) {
        try {
          window.opener.postMessage(${payloadJson}, window.location.origin);
        } catch (e) {
          window.opener.postMessage(${payloadJson}, ${targetOriginJson});
        }
        window.close();
      } else {
        window.location.href = '/';
      }
    </script>
  </body>
</html>`);
    } catch (err) {
      const msg = escapeHtml(err instanceof Error ? err.message : '認証エラー');
      res.status(500).send(`<!doctype html><html lang="ja"><body><p>${msg}</p></body></html>`);
    }
  });

  app.post('/api/github/auth/logout', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/github/user', async (req, res) => {
    const token = getSessionTokenFromReq(req);
    if (!token) {
      res.status(401).json({ error: '認証セッションが無効です' });
      return;
    }
    try {
      const user = await ghApiFetch(token, '/user');
      res.json(user);
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'GitHub error' });
    }
  });

  app.get('/api/github/repos', async (req, res) => {
    const token = getSessionTokenFromReq(req);
    if (!token) {
      res.status(401).json({ error: '認証セッションが無効です' });
      return;
    }
    try {
      const repos = await ghApiFetch(
        token,
        '/user/repos?sort=updated&per_page=100&affiliation=owner,collaborator,organization_member',
      );
      res.json(repos);
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'GitHub error' });
    }
  });

  app.get('/api/github/repos/:owner/:repo/branches', async (req, res) => {
    const token = getSessionTokenFromReq(req);
    if (!token) {
      res.status(401).json({ error: '認証セッションが無効です' });
      return;
    }
    try {
      const { owner, repo } = req.params;
      const branches = await ghApiFetch(
        token,
        `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/branches?per_page=100`,
      );
      res.json(branches);
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'GitHub error' });
    }
  });

  app.get('/api/github/repos/:owner/:repo/pull', async (req, res) => {
    const token = getSessionTokenFromReq(req);
    if (!token) {
      res.status(401).json({ error: '認証セッションが無効です' });
      return;
    }
    try {
      const { owner, repo } = req.params;
      const branch = typeof req.query.branch === 'string' ? req.query.branch : 'main';
      const ref = await ghApiFetch<{ object: { sha: string } }>(
        token,
        `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/ref/heads/${encodeURIComponent(branch)}`,
      );
      const commit = await ghApiFetch<{ tree: { sha: string } }>(
        token,
        `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/commits/${ref.object.sha}`,
      );
      const treeRes = await ghApiFetch<{
        tree: Array<{ path: string; type: string; sha: string; size?: number }>;
      }>(
        token,
        `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/trees/${commit.tree.sha}?recursive=1`,
      );

      const blobs = treeRes.tree.filter(
        (item) => item.type === 'blob' && (item.size ?? 0) <= 512 * 1024,
      );
      const files: Record<string, string> = {};
      for (let i = 0; i < blobs.length; i += 8) {
        const slice = blobs.slice(i, i + 8);
        await Promise.all(
          slice.map(async (item) => {
            const blob = await ghApiFetch<{ content: string; encoding: string }>(
              token,
              `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/blobs/${item.sha}`,
            );
            if (blob.encoding === 'base64') {
              files[item.path] = Buffer.from(blob.content, 'base64').toString('utf8');
            }
          }),
        );
      }
      res.json({ files });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'GitHub pull error' });
    }
  });

  app.post('/api/github/repos/:owner/:repo/push', async (req, res) => {
    const token = getSessionTokenFromReq(req);
    if (!token) {
      res.status(401).json({ error: '認証セッションが無効です' });
      return;
    }
    try {
      const { owner, repo } = req.params;
      const { branch, commitMessage, files, deleteRemovedFiles } = req.body as {
        branch: string;
        commitMessage: string;
        files: Array<{ path: string; content: string }>;
        deleteRemovedFiles?: boolean;
      };
      if (!branch || !commitMessage || !Array.isArray(files) || files.length === 0) {
        res.status(400).json({ error: 'ブランチ、コミットメッセージ、ファイルが必要です。' });
        return;
      }

      const encodedOwner = encodeURIComponent(owner);
      const encodedRepo = encodeURIComponent(repo);
      const encodedBranch = encodeURIComponent(branch);

      let parentCommitSha: string | null = null;
      let baseTreeSha: string | null = null;
      try {
        const ref = await ghApiFetch<{ object: { sha: string } }>(
          token,
          `/repos/${encodedOwner}/${encodedRepo}/git/ref/heads/${encodedBranch}`,
        );
        parentCommitSha = ref.object.sha;
        const commit = await ghApiFetch<{ tree: { sha: string } }>(
          token,
          `/repos/${encodedOwner}/${encodedRepo}/git/commits/${parentCommitSha}`,
        );
        baseTreeSha = commit.tree.sha;
      } catch (err) {
        const status = (err as { status?: number }).status;
        if (status !== 404 && status !== 409) throw err;
      }

      let remaining = files;
      if (!parentCommitSha) {
        const first = files[0];
        const seed = await ghApiFetch<{ commit: { sha: string; html_url: string } }>(
          token,
          `/repos/${encodedOwner}/${encodedRepo}/contents/${first.path.split('/').map(encodeURIComponent).join('/')}`,
          {
            method: 'PUT',
            body: JSON.stringify({
              message: files.length === 1 ? commitMessage : `${commitMessage} (init)`,
              content: Buffer.from(first.content, 'utf8').toString('base64'),
              branch,
            }),
          },
        );
        if (files.length === 1) {
          res.json({
            commitSha: seed.commit.sha,
            commitUrl: seed.commit.html_url,
            branch,
            pushedCount: 1,
          });
          return;
        }
        parentCommitSha = seed.commit.sha;
        const commit = await ghApiFetch<{ tree: { sha: string } }>(
          token,
          `/repos/${encodedOwner}/${encodedRepo}/git/commits/${parentCommitSha}`,
        );
        baseTreeSha = commit.tree.sha;
        remaining = files.slice(1);
      }

      const treeEntries: Array<{ path: string; mode: '100644'; type: 'blob'; sha: string }> = [];
      for (let i = 0; i < remaining.length; i += 6) {
        const slice = remaining.slice(i, i + 6);
        const created = await Promise.all(
          slice.map(async (f) => {
            const blob = await ghApiFetch<{ sha: string }>(
              token,
              `/repos/${encodedOwner}/${encodedRepo}/git/blobs`,
              {
                method: 'POST',
                body: JSON.stringify({
                  content: Buffer.from(f.content, 'utf8').toString('base64'),
                  encoding: 'base64',
                }),
              },
            );
            return {
              path: f.path,
              mode: '100644' as const,
              type: 'blob' as const,
              sha: blob.sha,
            };
          }),
        );
        treeEntries.push(...created);
      }

      const newTree = await ghApiFetch<{ sha: string }>(
        token,
        `/repos/${encodedOwner}/${encodedRepo}/git/trees`,
        {
          method: 'POST',
          body: JSON.stringify({
            ...(deleteRemovedFiles ? {} : { base_tree: baseTreeSha }),
            tree: treeEntries,
          }),
        },
      );

      const newCommit = await ghApiFetch<{ sha: string; html_url: string }>(
        token,
        `/repos/${encodedOwner}/${encodedRepo}/git/commits`,
        {
          method: 'POST',
          body: JSON.stringify({
            message: commitMessage,
            tree: newTree.sha,
            parents: [parentCommitSha],
          }),
        },
      );

      await ghApiFetch(
        token,
        `/repos/${encodedOwner}/${encodedRepo}/git/refs/heads/${encodedBranch}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ sha: newCommit.sha, force: false }),
        },
      );

      res.json({
        commitSha: newCommit.sha,
        commitUrl: newCommit.html_url,
        branch,
        pushedCount: files.length,
      });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'GitHub push error' });
    }
  });

  return app;
}
