import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {
  createApiApp,
  sealSessionToken,
  signOAuthState,
  unsealSessionToken,
  verifyOAuthState,
} from './apiApp.ts';
import handler, { normalizeVercelReqUrl } from '../../api/index.ts';

test('signOAuthState and verifyOAuthState validate valid states and reject tampered or expired ones', () => {
  const validState = signOAuthState(60_000);
  assert.equal(verifyOAuthState(validState), true);

  // Tamper signature
  const tampered = `${validState.slice(0, -4)}0000`;
  assert.equal(verifyOAuthState(tampered), false);

  // Tamper payload
  const parts = validState.split('.');
  const tamperedPayload = `${parts[0].replace(/^./, parts[0][0] === 'a' ? 'b' : 'a')}.${parts[1]}.${parts[2]}`;
  assert.equal(verifyOAuthState(tamperedPayload), false);

  // Expired state
  const expiredState = signOAuthState(-1000);
  assert.equal(verifyOAuthState(expiredState), false);

  // Malformed
  assert.equal(verifyOAuthState('invalid-format'), false);
});

test('sealSessionToken and unsealSessionToken round-trip and reject tampered or expired tokens', () => {
  const original = 'gho_exampleAccessToken123456';
  const sealed = sealSessionToken(original, 60_000);
  assert.notEqual(sealed, original);
  assert.equal(sealed.includes(original), false);
  assert.equal(unsealSessionToken(sealed), original);

  // Tamper ciphertext / tag
  const parts = sealed.split('.');
  assert.equal(parts.length, 3);
  const tamperedTag = `${parts[0]}.${parts[1]}.${parts[2].slice(0, -2)}AA`;
  assert.equal(unsealSessionToken(tamperedTag), null);

  // Expired token
  const expired = sealSessionToken(original, -500);
  assert.equal(unsealSessionToken(expired), null);

  // Invalid format
  assert.equal(unsealSessionToken('not-a-sealed-token'), null);
});

test('createApiApp serves /api/health with runtime and wsSignal flags', async () => {
  const app = createApiApp({ runtime: 'vercel', wsSignal: false });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));

  try {
    const addr = server.address();
    assert.ok(addr && typeof addr === 'object');
    const res = await fetch(`http://127.0.0.1:${addr.port}/api/health`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as { ok: boolean; runtime: string; wsSignal: boolean };
    assert.equal(body.ok, true);
    assert.equal(body.runtime, 'vercel');
    assert.equal(body.wsSignal, false);

    const authStatusRes = await fetch(`http://127.0.0.1:${addr.port}/api/github/auth/status`);
    assert.equal(authStatusRes.status, 200);
    const authStatus = (await authStatusRes.json()) as {
      oauthConfigured: boolean;
      callbackUrl: string;
    };
    assert.equal(typeof authStatus.oauthConfigured, 'boolean');
    assert.ok(authStatus.callbackUrl.endsWith('/auth/callback'));
  } finally {
    await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
  }
});

test('normalizeVercelReqUrl restores __path rewrites and rejects unsafe paths', () => {
  assert.equal(
    normalizeVercelReqUrl('/api/index?__path=/api/github/auth/url'),
    '/api/github/auth/url',
  );
  assert.equal(
    normalizeVercelReqUrl('/api/index?__path=/auth/callback&code=abc&state=xyz'),
    '/auth/callback?code=abc&state=xyz',
  );
  assert.equal(
    normalizeVercelReqUrl('/api/index?__path=//evil.com/steal'),
    '/api/index?__path=//evil.com/steal',
  );
  assert.equal(
    normalizeVercelReqUrl('/api/index?__path=/api/../secret'),
    '/api/index?__path=/api/../secret',
  );
});

test('Vercel handler serves /api/health via rewritten __path query', async () => {
  const server = http.createServer((req, res) => {
    handler(req, res);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));

  try {
    const addr = server.address();
    assert.ok(addr && typeof addr === 'object');
    const res = await fetch(`http://127.0.0.1:${addr.port}/api/index?__path=/api/health`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as { ok: boolean; runtime: string; wsSignal: boolean };
    assert.equal(body.ok, true);
    assert.equal(body.runtime, 'vercel');
    assert.equal(body.wsSignal, false);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
  }
});

