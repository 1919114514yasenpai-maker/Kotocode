import express from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';

interface PeerEntry {
  ws: WebSocket;
  peerId: string;
  name: string;
  color: string;
  roomId: string;
}

interface RoomState {
  peers: Map<string, PeerEntry>;
  passwordSalt: string | null;
  passwordHash: string | null;
}

interface SignalEnvelope {
  type: 'join' | 'signal' | 'yjs-relay' | 'leave' | 'ping';
  roomId?: string;
  peerId?: string;
  name?: string;
  color?: string;
  password?: string;
  to?: string;
  from?: string;
  payload?: unknown;
}

interface OAuthSession {
  accessToken: string;
  createdAt: number;
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

function hashRoomPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 32).toString('hex');
}

function verifyRoomPassword(password: string, salt: string, expectedHash: string): boolean {
  const actualBuf = Buffer.from(hashRoomPassword(password, salt), 'hex');
  const expectedBuf = Buffer.from(expectedHash, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

function getAppBaseUrl(req: express.Request): string {
  const envUrl = process.env.APP_URL?.trim();
  if (envUrl && envUrl !== 'MY_APP_URL' && /^https?:\/\//i.test(envUrl)) {
    return envUrl.replace(/\/+$/, '');
  }
  const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'http';
  const host = (req.headers['x-forwarded-host'] as string) || req.headers.host || `localhost:${PORT}`;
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

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  // Ephemeral server-side OAuth state & sessions (tokens never leave server)
  const pendingStates = new Map<string, { createdAt: number }>();
  const oauthSessions = new Map<string, OAuthSession>();

  const cleanupExpired = () => {
    const now = Date.now();
    for (const [k, v] of pendingStates.entries()) {
      if (now - v.createdAt > 10 * 60 * 1000) pendingStates.delete(k);
    }
    for (const [k, v] of oauthSessions.entries()) {
      if (now - v.createdAt > 24 * 60 * 60 * 1000) oauthSessions.delete(k);
    }
  };

  function getSessionTokenFromReq(req: express.Request): string | null {
    const auth = req.headers.authorization;
    if (!auth || !auth.startsWith('Bearer ')) return null;
    const sid = auth.slice(7).trim();
    const sess = oauthSessions.get(sid);
    return sess ? sess.accessToken : null;
  }

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timestamp: Date.now() });
  });

  // GitHub OAuth configuration check
  app.get('/api/github/auth/status', (req, res) => {
    const clientId = process.env.GITHUB_CLIENT_ID?.trim() || '';
    const clientSecret = process.env.GITHUB_CLIENT_SECRET?.trim() || '';
    const baseUrl = getAppBaseUrl(req);
    res.json({
      oauthConfigured: Boolean(clientId && clientSecret),
      callbackUrl: `${baseUrl}/auth/callback`,
    });
  });

  // GitHub OAuth authorization URL
  app.get('/api/github/auth/url', (req, res) => {
    cleanupExpired();
    const clientId = process.env.GITHUB_CLIENT_ID?.trim() || '';
    const clientSecret = process.env.GITHUB_CLIENT_SECRET?.trim() || '';
    if (!clientId || !clientSecret) {
      res.status(503).json({
        error: 'GITHUB_CLIENT_ID / GITHUB_CLIENT_SECRET がサーバーに設定されていません。',
      });
      return;
    }

    const state = crypto.randomBytes(24).toString('hex');
    pendingStates.set(state, { createdAt: Date.now() });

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

  // GitHub OAuth callback (handles trailing slash variations)
  app.get(['/auth/callback', '/auth/callback/'], async (req, res) => {
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';

    if (!code || !state || !pendingStates.has(state)) {
      res.status(400).send(`
        <!doctype html><html lang="ja"><body style="font-family:sans-serif;padding:24px;">
          <p>認証セッションが無効または期限切れです。ウィンドウを閉じてやり直してください。</p>
        </body></html>
      `);
      return;
    }
    pendingStates.delete(state);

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

      const sessionId = crypto.randomBytes(32).toString('hex');
      oauthSessions.set(sessionId, {
        accessToken: tokenJson.access_token,
        createdAt: Date.now(),
      });

      const payloadJson = JSON.stringify({
        type: 'OAUTH_AUTH_SUCCESS',
        sessionToken: sessionId,
      });

      res.send(`<!doctype html>
<html lang="ja">
  <head><meta charset="utf-8"><title>GitHub 認証完了</title></head>
  <body style="font-family:sans-serif;background:#0d1117;color:#f8fafc;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;">
    <p>GitHub 認証が完了しました。ウィンドウを閉じています...</p>
    <script>
      if (window.opener) {
        window.opener.postMessage(${payloadJson}, '*');
        window.close();
      } else {
        window.location.href = '/';
      }
    </script>
  </body>
</html>`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '認証エラー';
      res.status(500).send(`<!doctype html><html lang="ja"><body><p>${msg}</p></body></html>`);
    }
  });

  app.post('/api/github/auth/logout', (req, res) => {
    const auth = req.headers.authorization;
    if (auth?.startsWith('Bearer ')) {
      oauthSessions.delete(auth.slice(7).trim());
    }
    res.json({ ok: true });
  });

  // Server-proxied GitHub API routes for OAuth sessions (keeps GitHub token server-side)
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

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws-signal' });

  const rooms = new Map<string, RoomState>();

  function leaveCurrentRoom(entry: PeerEntry | null): void {
    if (!entry) return;
    const room = rooms.get(entry.roomId);
    if (!room) return;
    room.peers.delete(entry.peerId);
    for (const peer of room.peers.values()) {
      if (peer.ws.readyState === WebSocket.OPEN) {
        peer.ws.send(
          JSON.stringify({
            type: 'peer-left',
            peerId: entry.peerId,
          }),
        );
      }
    }
    if (room.peers.size === 0) {
      rooms.delete(entry.roomId);
    }
  }

  wss.on('connection', (ws) => {
    let currentEntry: PeerEntry | null = null;

    ws.on('message', (raw) => {
      let msg: SignalEnvelope;
      try {
        msg = JSON.parse(String(raw)) as SignalEnvelope;
      } catch {
        return;
      }

      if (msg.type === 'ping') {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'pong' }));
        }
        return;
      }

      if (msg.type === 'join') {
        const roomId = typeof msg.roomId === 'string' ? msg.roomId.trim().slice(0, 64) : '';
        const peerId = typeof msg.peerId === 'string' ? msg.peerId.trim().slice(0, 64) : '';
        if (!roomId || !peerId) return;

        const providedPassword =
          typeof msg.password === 'string' ? msg.password : '';

        if (currentEntry) {
          leaveCurrentRoom(currentEntry);
          currentEntry = null;
        }

        const name =
          typeof msg.name === 'string' && msg.name.trim()
            ? msg.name.trim().slice(0, 32)
            : 'Anonymous';
        const color =
          typeof msg.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(msg.color)
            ? msg.color
            : '#3b82f6';

        let room = rooms.get(roomId);
        if (!room) {
          let passwordSalt: string | null = null;
          let passwordHash: string | null = null;
          if (providedPassword.length > 0) {
            passwordSalt = crypto.randomBytes(16).toString('hex');
            passwordHash = hashRoomPassword(providedPassword, passwordSalt);
          }
          room = {
            peers: new Map(),
            passwordSalt,
            passwordHash,
          };
          rooms.set(roomId, room);
        } else if (room.passwordHash && room.passwordSalt) {
          if (!providedPassword) {
            ws.send(
              JSON.stringify({
                type: 'join-error',
                code: 'PASSWORD_REQUIRED',
                roomId,
                message: 'このルームに参加するにはパスワードが必要です。',
              }),
            );
            return;
          }
          if (!verifyRoomPassword(providedPassword, room.passwordSalt, room.passwordHash)) {
            ws.send(
              JSON.stringify({
                type: 'join-error',
                code: 'INVALID_PASSWORD',
                roomId,
                message: 'パスワードが正しくありません。',
              }),
            );
            return;
          }
        }

        const existingPeers = Array.from(room.peers.values()).map((p) => ({
          peerId: p.peerId,
          name: p.name,
          color: p.color,
        }));

        currentEntry = { ws, peerId, name, color, roomId };
        room.peers.set(peerId, currentEntry);

        ws.send(
          JSON.stringify({
            type: 'peers',
            roomId,
            hasPassword: Boolean(room.passwordHash),
            peers: existingPeers,
          }),
        );

        for (const peer of room.peers.values()) {
          if (peer.peerId !== peerId && peer.ws.readyState === WebSocket.OPEN) {
            peer.ws.send(
              JSON.stringify({
                type: 'peer-joined',
                peer: { peerId, name, color },
              }),
            );
          }
        }
        return;
      }

      if (msg.type === 'signal' && currentEntry) {
        const room = rooms.get(currentEntry.roomId);
        if (!room || typeof msg.to !== 'string') return;
        const target = room.peers.get(msg.to);
        if (target && target.ws.readyState === WebSocket.OPEN) {
          target.ws.send(
            JSON.stringify({
              type: 'signal',
              from: currentEntry.peerId,
              name: currentEntry.name,
              color: currentEntry.color,
              payload: msg.payload,
            }),
          );
        }
        return;
      }

      if (msg.type === 'yjs-relay' && currentEntry) {
        const room = rooms.get(currentEntry.roomId);
        if (!room) return;
        const out = JSON.stringify({
          type: 'yjs-relay',
          from: currentEntry.peerId,
          payload: msg.payload,
        });
        if (typeof msg.to === 'string') {
          const target = room.peers.get(msg.to);
          if (target && target.ws.readyState === WebSocket.OPEN) {
            target.ws.send(out);
          }
        } else {
          for (const peer of room.peers.values()) {
            if (peer.peerId !== currentEntry.peerId && peer.ws.readyState === WebSocket.OPEN) {
              peer.ws.send(out);
            }
          }
        }
        return;
      }

      if (msg.type === 'leave' && currentEntry) {
        leaveCurrentRoom(currentEntry);
        currentEntry = null;
      }
    });

    ws.on('close', () => {
      leaveCurrentRoom(currentEntry);
      currentEntry = null;
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`KotoCode server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
