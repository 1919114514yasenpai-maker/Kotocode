import express from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import { createApiApp } from './src/server/apiApp';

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

async function startServer(): Promise<void> {
  const app = createApiApp({
    runtime: 'node',
    wsSignal: true,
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
