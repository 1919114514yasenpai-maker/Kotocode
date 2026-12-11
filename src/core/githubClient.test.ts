import test from 'node:test';
import assert from 'node:assert/strict';
import { computeFileDiffs, fetchGitHubOAuthUrl, fetchGitHubUser } from './githubClient';

test('computeFileDiffs detects added, modified, and deleted files accurately', () => {
  const local = [
    { path: 'src/index.ts', content: 'console.log(2);' },
    { path: 'src/new.ts', content: 'export const x = 1;' },
    { path: 'README.md', content: '# Hi' },
  ];
  const remote = {
    'src/index.ts': 'console.log(1);',
    'README.md': '# Hi',
    'old.txt': 'remove me',
  };

  const diffs = computeFileDiffs(local, remote);
  assert.deepEqual(diffs, [
    { path: 'old.txt', status: 'deleted' },
    { path: 'src/index.ts', status: 'modified' },
    { path: 'src/new.ts', status: 'added' },
  ]);
});

test('computeFileDiffs marks all local files as added when no remote snapshot exists', () => {
  const local = [{ path: 'a.ts', content: 'const a = 1;' }];
  const diffs = computeFileDiffs(local, null);
  assert.deepEqual(diffs, [{ path: 'a.ts', status: 'added' }]);
});

test('fetchGitHubOAuthUrl surfaces clear HTTP error instead of JSON syntax pattern error on HTML/500 responses', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response('<!doctype html><html><body>500 Error</body></html>', {
      status: 500,
      headers: { 'Content-Type': 'text/html' },
    });

  try {
    await assert.rejects(
      async () => fetchGitHubOAuthUrl(),
      (err: Error) => err.message.includes('HTTP 500') && !err.message.includes('expected pattern'),
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('fetchGitHubUser rejects non-ASCII or whitespace tokens before fetch throws pattern error', async () => {
  await assert.rejects(
    async () => fetchGitHubUser({ mode: 'pat', token: '不正なトークン\n' }),
    (err: Error) => err.message.includes('トークンの形式が正しくありません'),
  );
});

