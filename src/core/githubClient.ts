import { normalizePath } from './vfs';

export interface GitHubUser {
  login: string;
  name: string | null;
  avatar_url: string;
}

export interface GitHubRepo {
  id: number;
  name: string;
  full_name: string;
  private: boolean;
  default_branch: string;
  html_url: string;
  updated_at: string;
  owner: { login: string };
}

export interface GitHubBranch {
  name: string;
  commit: { sha: string };
}

export interface LocalWorkspaceFile {
  path: string;
  content: string;
}

export interface DiffChange {
  path: string;
  status: 'added' | 'modified' | 'deleted';
}

export interface PushResult {
  commitSha: string;
  commitUrl: string;
  branch: string;
  pushedCount: number;
}

export type GitHubAuth =
  | { mode: 'oauth'; sessionToken: string }
  | { mode: 'pat'; token: string };

export interface GitHubOAuthStatus {
  oauthConfigured: boolean;
  callbackUrl: string;
}

const GITHUB_API = 'https://api.github.com';

async function safeParseJsonResponse<T>(res: Response, fallbackError: string): Promise<T> {
  const text = await res.text();
  if (!text) {
    if (!res.ok) {
      throw new Error(`${fallbackError} (HTTP ${res.status})`);
    }
    return undefined as T;
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    if (!res.ok) {
      throw new Error(`${fallbackError} (HTTP ${res.status})`);
    }
    throw new Error(
      `サーバーから予期しない応答が返されました (HTTP ${res.status})。Vercel の API 設定を確認してください。`,
    );
  }
}

function validateHeaderToken(token: string): string {
  const trimmed = token.trim();
  if (!trimmed || !/^[!-~]+$/.test(trimmed)) {
    throw new Error('トークンの形式が正しくありません（半角英数字と記号のみ・改行や空白なしで入力してください）。');
  }
  return trimmed;
}

export async function fetchGitHubOAuthStatus(): Promise<GitHubOAuthStatus> {
  const res = await fetch('/api/github/auth/status');
  if (!res.ok) {
    throw new Error(`OAuth ステータスの取得に失敗しました (HTTP ${res.status})`);
  }
  return safeParseJsonResponse<GitHubOAuthStatus>(
    res,
    'OAuth ステータスの取得に失敗しました',
  );
}

export async function fetchGitHubOAuthUrl(): Promise<string> {
  const res = await fetch('/api/github/auth/url');
  const body = await safeParseJsonResponse<{ url?: string; error?: string }>(
    res,
    'GitHub 認証URLの生成に失敗しました',
  );
  if (!res.ok || !body?.url) {
    throw new Error(body?.error || `GitHub 認証URLの生成に失敗しました (HTTP ${res.status})`);
  }
  return body.url;
}

export async function logoutGitHubOAuth(sessionToken: string): Promise<void> {
  await fetch('/api/github/auth/logout', {
    method: 'POST',
    headers: { Authorization: `Bearer ${sessionToken}` },
  }).catch(() => {});
}

function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function base64ToUtf8(b64: string): string {
  const clean = b64.replace(/\s+/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

export function computeFileDiffs(
  localFiles: LocalWorkspaceFile[],
  remoteFiles: Record<string, string> | null,
): DiffChange[] {
  const changes: DiffChange[] = [];
  const localMap = new Map<string, string>();

  for (const f of localFiles) {
    const p = normalizePath(f.path);
    if (!p) continue;
    localMap.set(p, f.content);
  }

  if (!remoteFiles) {
    for (const p of Array.from(localMap.keys()).sort()) {
      changes.push({ path: p, status: 'added' });
    }
    return changes;
  }

  const allPaths = new Set([...localMap.keys(), ...Object.keys(remoteFiles)]);
  for (const p of Array.from(allPaths).sort()) {
    const inLocal = localMap.has(p);
    const inRemote = Object.prototype.hasOwnProperty.call(remoteFiles, p);
    if (inLocal && !inRemote) {
      changes.push({ path: p, status: 'added' });
    } else if (!inLocal && inRemote) {
      changes.push({ path: p, status: 'deleted' });
    } else if (inLocal && inRemote && localMap.get(p) !== remoteFiles[p]) {
      changes.push({ path: p, status: 'modified' });
    }
  }
  return changes;
}

async function proxyRequest<T>(
  sessionToken: string,
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const cleanSession = validateHeaderToken(sessionToken);
  const res = await fetch(path, {
    ...init,
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${cleanSession}`,
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init.headers || {}),
    },
  });
  if (!res.ok) {
    let msg = `GitHub サーバーエラー (${res.status})`;
    try {
      const errBody = await safeParseJsonResponse<{ error?: string; message?: string }>(res, msg);
      if (errBody?.error) msg = errBody.error;
      else if (errBody?.message) msg = errBody.message;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  return safeParseJsonResponse<T>(res, 'GitHub サーバー応答の解析に失敗しました');
}

async function ghRequest<T>(
  token: string,
  endpoint: string,
  init: RequestInit = {},
): Promise<T> {
  const cleanToken = validateHeaderToken(token);
  const res = await fetch(`${GITHUB_API}${endpoint}`, {
    ...init,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${cleanToken}`,
      'X-GitHub-Api-Version': '2022-11-28',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init.headers || {}),
    },
  });

  if (!res.ok) {
    let msg = `GitHub API エラー (${res.status})`;
    try {
      const errBody = await safeParseJsonResponse<{ message?: string }>(res, msg);
      if (errBody?.message) {
        msg = errBody.message;
      }
    } catch {
      // Ignore JSON parse error
    }
    throw new Error(msg);
  }

  if (res.status === 204) {
    return undefined as T;
  }
  return safeParseJsonResponse<T>(res, 'GitHub API 応答の解析に失敗しました');
}

function toAuthObj(auth: GitHubAuth | string): GitHubAuth {
  return typeof auth === 'string' ? { mode: 'pat', token: auth } : auth;
}

export async function fetchGitHubUser(authInput: GitHubAuth | string): Promise<GitHubUser> {
  const auth = toAuthObj(authInput);
  if (auth.mode === 'oauth') {
    return proxyRequest<GitHubUser>(auth.sessionToken, '/api/github/user');
  }
  return ghRequest<GitHubUser>(auth.token, '/user');
}

export async function fetchUserRepos(authInput: GitHubAuth | string): Promise<GitHubRepo[]> {
  const auth = toAuthObj(authInput);
  if (auth.mode === 'oauth') {
    return proxyRequest<GitHubRepo[]>(auth.sessionToken, '/api/github/repos');
  }
  return ghRequest<GitHubRepo[]>(
    auth.token,
    '/user/repos?sort=updated&per_page=100&affiliation=owner,collaborator,organization_member',
  );
}

export async function fetchRepoBranches(
  authInput: GitHubAuth | string,
  owner: string,
  repo: string,
): Promise<GitHubBranch[]> {
  const auth = toAuthObj(authInput);
  if (auth.mode === 'oauth') {
    return proxyRequest<GitHubBranch[]>(
      auth.sessionToken,
      `/api/github/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/branches`,
    );
  }
  return ghRequest<GitHubBranch[]>(
    auth.token,
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/branches?per_page=100`,
  );
}

export async function pullRepoFiles(
  authInput: GitHubAuth | string,
  owner: string,
  repo: string,
  branch: string,
): Promise<Record<string, string>> {
  const auth = toAuthObj(authInput);
  if (auth.mode === 'oauth') {
    const res = await proxyRequest<{ files: Record<string, string> }>(
      auth.sessionToken,
      `/api/github/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pull?branch=${encodeURIComponent(branch)}`,
    );
    const normalized: Record<string, string> = {};
    for (const [k, v] of Object.entries(res.files || {})) {
      normalized[normalizePath(k)] = v;
    }
    return normalized;
  }

  const token = auth.token;
  const ref = await ghRequest<{ object: { sha: string } }>(
    token,
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/ref/heads/${encodeURIComponent(branch)}`,
  );

  const commit = await ghRequest<{ tree: { sha: string } }>(
    token,
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/commits/${ref.object.sha}`,
  );

  const treeRes = await ghRequest<{
    tree: Array<{ path: string; type: string; sha: string; size?: number }>;
  }>(
    token,
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/trees/${commit.tree.sha}?recursive=1`,
  );

  const blobs = treeRes.tree.filter(
    (item) => item.type === 'blob' && (item.size ?? 0) <= 512 * 1024,
  );

  const result: Record<string, string> = {};
  // Fetch blobs in controlled batches of 8
  for (let i = 0; i < blobs.length; i += 8) {
    const slice = blobs.slice(i, i + 8);
    await Promise.all(
      slice.map(async (item) => {
        const blob = await ghRequest<{ content: string; encoding: string }>(
          token,
          `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/blobs/${item.sha}`,
        );
        if (blob.encoding === 'base64') {
          result[normalizePath(item.path)] = base64ToUtf8(blob.content);
        }
      }),
    );
  }
  return result;
}

export async function pushFilesToGitHub(params: {
  auth?: GitHubAuth;
  token?: string;
  owner: string;
  repo: string;
  branch: string;
  commitMessage: string;
  files: LocalWorkspaceFile[];
  deleteRemovedFiles?: boolean;
}): Promise<PushResult> {
  const { auth: authParam, token: legacyToken, owner, repo, branch, commitMessage, files, deleteRemovedFiles = false } = params;
  const auth = authParam || (legacyToken ? { mode: 'pat' as const, token: legacyToken } : null);
  if (!auth) {
    throw new Error('GitHub 認証情報が必要です。');
  }
  const cleanFiles = files
    .map((f) => ({ path: normalizePath(f.path), content: f.content }))
    .filter((f) => f.path.length > 0);

  if (cleanFiles.length === 0) {
    throw new Error('Push するファイルがありません。');
  }

  if (auth.mode === 'oauth') {
    return proxyRequest<PushResult>(
      auth.sessionToken,
      `/api/github/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/push`,
      {
        method: 'POST',
        body: JSON.stringify({
          branch,
          commitMessage,
          files: cleanFiles,
          deleteRemovedFiles,
        }),
      },
    );
  }

  const token = auth.token;

  const encodedOwner = encodeURIComponent(owner);
  const encodedRepo = encodeURIComponent(repo);
  const encodedBranch = encodeURIComponent(branch);

  let parentCommitSha: string | null = null;
  let baseTreeSha: string | null = null;

  try {
    const ref = await ghRequest<{ object: { sha: string } }>(
      token,
      `/repos/${encodedOwner}/${encodedRepo}/git/ref/heads/${encodedBranch}`,
    );
    parentCommitSha = ref.object.sha;
    const commit = await ghRequest<{ tree: { sha: string } }>(
      token,
      `/repos/${encodedOwner}/${encodedRepo}/git/commits/${parentCommitSha}`,
    );
    baseTreeSha = commit.tree.sha;
  } catch (err) {
    const msg = err instanceof Error ? err.message.toLowerCase() : '';
    if (!msg.includes('empty') && !msg.includes('not found') && !msg.includes('404')) {
      throw err;
    }
  }

  // Handle completely empty repository (0 commits) by seeding the first file via Contents API
  let remainingFiles = cleanFiles;
  if (!parentCommitSha) {
    const first = cleanFiles[0];
    const seedRes = await ghRequest<{ commit: { sha: string; html_url: string } }>(
      token,
      `/repos/${encodedOwner}/${encodedRepo}/contents/${first.path.split('/').map(encodeURIComponent).join('/')}`,
      {
        method: 'PUT',
        body: JSON.stringify({
          message: cleanFiles.length === 1 ? commitMessage : `${commitMessage} (init)`,
          content: utf8ToBase64(first.content),
          branch,
        }),
      },
    );

    if (cleanFiles.length === 1) {
      return {
        commitSha: seedRes.commit.sha,
        commitUrl: seedRes.commit.html_url,
        branch,
        pushedCount: 1,
      };
    }

    parentCommitSha = seedRes.commit.sha;
    const commit = await ghRequest<{ tree: { sha: string } }>(
      token,
      `/repos/${encodedOwner}/${encodedRepo}/git/commits/${parentCommitSha}`,
    );
    baseTreeSha = commit.tree.sha;
    remainingFiles = cleanFiles.slice(1);
  }

  // Create blobs for all files in batches
  const treeEntries: Array<{ path: string; mode: '100644'; type: 'blob'; sha: string }> = [];
  for (let i = 0; i < remainingFiles.length; i += 6) {
    const slice = remainingFiles.slice(i, i + 6);
    const created = await Promise.all(
      slice.map(async (f) => {
        const blob = await ghRequest<{ sha: string }>(
          token,
          `/repos/${encodedOwner}/${encodedRepo}/git/blobs`,
          {
            method: 'POST',
            body: JSON.stringify({
              content: utf8ToBase64(f.content),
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

  const newTree = await ghRequest<{ sha: string }>(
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

  const newCommit = await ghRequest<{ sha: string; html_url: string }>(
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

  await ghRequest(
    token,
    `/repos/${encodedOwner}/${encodedRepo}/git/refs/heads/${encodedBranch}`,
    {
      method: 'PATCH',
      body: JSON.stringify({
        sha: newCommit.sha,
        force: false,
      }),
    },
  );

  return {
    commitSha: newCommit.sha,
    commitUrl: newCommit.html_url,
    branch,
    pushedCount: cleanFiles.length,
  };
}
