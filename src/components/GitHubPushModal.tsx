import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  DownloadCloud,
  ExternalLink,
  GitBranch,
  GitCommitHorizontal,
  Github,
  KeyRound,
  Lock,
  LogOut,
  Search,
  UploadCloud,
  X,
} from 'lucide-react';
import {
  computeFileDiffs,
  fetchGitHubOAuthStatus,
  fetchGitHubOAuthUrl,
  fetchGitHubUser,
  fetchRepoBranches,
  fetchUserRepos,
  logoutGitHubOAuth,
  pullRepoFiles,
  pushFilesToGitHub,
  type GitHubAuth,
  type GitHubBranch,
  type GitHubOAuthStatus,
  type GitHubRepo,
  type GitHubUser,
  type LocalWorkspaceFile,
  type PushResult,
} from '../core/githubClient';

interface GitHubPushModalProps {
  open: boolean;
  onClose: () => void;
  auth: GitHubAuth | null;
  onSetAuth: (auth: GitHubAuth | null) => void;
  localFiles: LocalWorkspaceFile[];
  onImportRemoteFiles: (files: Array<{ path: string; content: string }>) => number;
}

export const GitHubPushModal: React.FC<GitHubPushModalProps> = ({
  open,
  onClose,
  auth,
  onSetAuth,
  localFiles,
  onImportRemoteFiles,
}) => {
  const [tokenInput, setTokenInput] = useState(auth?.mode === 'pat' ? auth.token : '');
  const [oauthStatus, setOauthStatus] = useState<GitHubOAuthStatus | null>(null);
  const [showPatFallback, setShowPatFallback] = useState(false);
  const [copiedCallback, setCopiedCallback] = useState(false);

  const [user, setUser] = useState<GitHubUser | null>(null);
  const [repos, setRepos] = useState<GitHubRepo[]>([]);
  const [repoSearch, setRepoSearch] = useState('');
  const [selectedRepo, setSelectedRepo] = useState<GitHubRepo | null>(null);
  const [branches, setBranches] = useState<GitHubBranch[]>([]);
  const [selectedBranch, setSelectedBranch] = useState('main');
  const [remoteSnapshot, setRemoteSnapshot] = useState<Record<string, string> | null>(null);

  const [commitMessage, setCommitMessage] = useState('');
  const [deleteMissing, setDeleteMissing] = useState(false);

  const [loadingAuth, setLoadingAuth] = useState(false);
  const [loadingPull, setLoadingPull] = useState(false);
  const [pushing, setPushing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pullNotice, setPullNotice] = useState<string | null>(null);
  const [pushResult, setPushResult] = useState<PushResult | null>(null);

  useEffect(() => {
    if (!open) return;
    void fetchGitHubOAuthStatus()
      .then((s) => setOauthStatus(s))
      .catch((err) => {
        setOauthStatus(null);
        setErrorMsg((prev) =>
          prev || (err instanceof Error ? err.message : 'OAuth 接続確認に失敗しました'),
        );
      });
  }, [open]);

  useEffect(() => {
    if (!open || !auth || user) return;
    void loadAuthenticatedData(auth);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, auth]);

  // Listen for OAuth popup postMessage completion
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) {
        return;
      }
      const data = event.data as { type?: string; sessionToken?: string } | null;
      if (data?.type === 'OAUTH_AUTH_SUCCESS' && data.sessionToken) {
        const nextAuth: GitHubAuth = { mode: 'oauth', sessionToken: data.sessionToken };
        void loadAuthenticatedData(nextAuth);
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadAuthenticatedData = async (nextAuth: GitHubAuth) => {
    setLoadingAuth(true);
    setErrorMsg(null);
    try {
      const [ghUser, ghRepos] = await Promise.all([
        fetchGitHubUser(nextAuth),
        fetchUserRepos(nextAuth),
      ]);
      onSetAuth(nextAuth);
      setUser(ghUser);
      setRepos(ghRepos);
      if (ghRepos.length > 0 && !selectedRepo) {
        await handleSelectRepo(ghRepos[0], nextAuth);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'GitHub 認証に失敗しました');
      setUser(null);
      if (nextAuth.mode === 'oauth') {
        onSetAuth(null);
      }
    } finally {
      setLoadingAuth(false);
    }
  };

  const handleOAuthSignIn = async () => {
    setLoadingAuth(true);
    setErrorMsg(null);
    try {
      const url = await fetchGitHubOAuthUrl();
      if (!/^https:\/\/github\.com\/login\/oauth\/authorize\?/i.test(url)) {
        throw new Error('GitHub 認証URLの形式が正しくありません。');
      }
      const popup = window.open(url, 'kotocode_github_oauth', 'width=600,height=720');
      if (!popup) {
        setErrorMsg('ポップアップがブロックされました。ブラウザのポップアップ許可を有効にしてください。');
        setLoadingAuth(false);
        return;
      }
      const watchClosed = window.setInterval(() => {
        if (popup.closed) {
          window.clearInterval(watchClosed);
          setLoadingAuth(false);
        }
      }, 500);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'GitHub サインインの開始に失敗しました');
      setLoadingAuth(false);
    }
  };

  const connectWithToken = async (rawToken: string) => {
    const clean = rawToken.trim();
    if (!clean) {
      setErrorMsg('GitHub Personal Access Token を入力してください。');
      return;
    }
    await loadAuthenticatedData({ mode: 'pat', token: clean });
  };

  const handleSelectRepo = async (repo: GitHubRepo, activeAuth: GitHubAuth | null = auth) => {
    setSelectedRepo(repo);
    setSelectedBranch(repo.default_branch || 'main');
    setRemoteSnapshot(null);
    setPushResult(null);
    setPullNotice(null);
    setErrorMsg(null);
    if (!activeAuth) return;
    try {
      const list = await fetchRepoBranches(activeAuth, repo.owner.login, repo.name);
      setBranches(list);
      if (list.length > 0 && !list.some((b) => b.name === repo.default_branch)) {
        setSelectedBranch(list[0].name);
      }
    } catch {
      setBranches([]);
    }
  };

  const handlePullFromRepo = async () => {
    if (!selectedRepo || !auth) return;
    setLoadingPull(true);
    setErrorMsg(null);
    setPullNotice(null);
    try {
      const filesMap = await pullRepoFiles(
        auth,
        selectedRepo.owner.login,
        selectedRepo.name,
        selectedBranch,
      );
      setRemoteSnapshot(filesMap);
      const batch = Object.entries(filesMap).map(([path, content]) => ({ path, content }));
      const imported = onImportRemoteFiles(batch);
      setPullNotice(`${selectedRepo.full_name} (${selectedBranch}) から ${imported} ファイルをワークスペースへ読み込みました。`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'リポジトリの読み込みに失敗しました');
    } finally {
      setLoadingPull(false);
    }
  };

  const handlePush = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRepo || !auth) {
      setErrorMsg('リポジトリを選択してください。');
      return;
    }
    if (localFiles.length === 0) {
      setErrorMsg('ワークスペースに Push するファイルがありません。');
      return;
    }
    const msg = commitMessage.trim();
    if (!msg) {
      setErrorMsg('コミットメッセージを入力してください。');
      return;
    }

    setPushing(true);
    setErrorMsg(null);
    setPushResult(null);
    try {
      const result = await pushFilesToGitHub({
        auth,
        owner: selectedRepo.owner.login,
        repo: selectedRepo.name,
        branch: selectedBranch,
        commitMessage: msg,
        files: localFiles,
        deleteRemovedFiles: deleteMissing,
      });
      setPushResult(result);
      const nextSnap: Record<string, string> = {};
      for (const f of localFiles) nextSnap[f.path] = f.content;
      setRemoteSnapshot(nextSnap);
      setCommitMessage('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Push に失敗しました');
    } finally {
      setPushing(false);
    }
  };

  const handleDisconnect = () => {
    if (auth?.mode === 'oauth') {
      void logoutGitHubOAuth(auth.sessionToken);
    }
    onSetAuth(null);
    setTokenInput('');
    setUser(null);
    setRepos([]);
    setSelectedRepo(null);
    setRemoteSnapshot(null);
    setPushResult(null);
    setErrorMsg(null);
  };

  const copyCallbackUrl = async () => {
    if (!oauthStatus?.callbackUrl) return;
    try {
      await navigator.clipboard.writeText(oauthStatus.callbackUrl);
      setCopiedCallback(true);
      setTimeout(() => setCopiedCallback(false), 2000);
    } catch {
      // ignore
    }
  };

  const filteredRepos = useMemo(() => {
    const q = repoSearch.trim().toLowerCase();
    if (!q) return repos;
    return repos.filter((r) => r.full_name.toLowerCase().includes(q));
  }, [repos, repoSearch]);

  const diffs = useMemo(
    () => computeFileDiffs(localFiles, remoteSnapshot),
    [localFiles, remoteSnapshot],
  );

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="github-modal-title"
    >
      <div className="w-full max-w-2xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131820] shadow-2xl overflow-hidden flex flex-col max-h-[90dvh]">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-2.5">
            <UploadCloud className="w-4 h-4 text-blue-500" aria-hidden="true" />
            <h2 id="github-modal-title" className="text-base font-semibold text-slate-900 dark:text-slate-100">
              GitHub リポジトリ連携・Push
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="GitHubパネルを閉じる"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-5 flex-1">
          {!user ? (
            <div className="space-y-4">
              {/* VS Code-style 1-Click OAuth Sign-In */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0d1117] p-5 space-y-3.5">
                <div className="space-y-1">
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    GitHub アカウントでサインイン
                  </div>
                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    VS Code と同様に、トークンを手動コピーすることなくワンクリックの GitHub OAuth 認証でリポジトリ選択・Pull・Push を行えます。
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => void handleOAuthSignIn()}
                  disabled={loadingAuth || oauthStatus?.oauthConfigured === false}
                  className="w-full min-h-[46px] px-5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 text-sm font-semibold hover:opacity-90 disabled:opacity-50 inline-flex items-center justify-center gap-2.5 transition-opacity"
                >
                  <Github className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {loadingAuth
                      ? 'GitHub 認証ウィンドウを開いています...'
                      : 'GitHub でサインイン (OAuth)'}
                  </span>
                </button>

                {oauthStatus && !oauthStatus.oauthConfigured && (
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 space-y-2 text-xs text-amber-800 dark:text-amber-300">
                    <div className="font-semibold">
                      OAuth アプリ未設定（環境変数 GITHUB_CLIENT_ID / GITHUB_CLIENT_SECRET）
                    </div>
                    <p className="leading-relaxed">
                      ワンクリック認証を使うには、GitHub OAuth App の Callback URL に以下を登録し、Secrets に <code className="font-mono">GITHUB_CLIENT_ID</code> と <code className="font-mono">GITHUB_CLIENT_SECRET</code> を設定してください。
                    </p>
                    <div className="flex items-center gap-2">
                      <code className="flex-1 min-w-0 truncate px-2.5 py-1.5 rounded-lg bg-white/80 dark:bg-slate-900 font-mono text-[11px] border border-amber-500/30">
                        {oauthStatus.callbackUrl}
                      </code>
                      <button
                        type="button"
                        onClick={() => void copyCallbackUrl()}
                        className="px-2.5 py-1.5 rounded-lg bg-amber-600 text-white text-[11px] font-medium hover:bg-amber-700 inline-flex items-center gap-1 shrink-0"
                      >
                        {copiedCallback ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        {copiedCallback ? 'コピー済み' : 'コピー'}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {errorMsg && (
                <p className="text-xs text-red-600 dark:text-red-400" role="alert">
                  {errorMsg}
                </p>
              )}

              {/* Optional Collapsible PAT Fallback */}
              <div className="border-t border-slate-200 dark:border-slate-800 pt-3">
                <button
                  type="button"
                  onClick={() => setShowPatFallback((v) => !v)}
                  className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 min-h-[34px]"
                >
                  {showPatFallback ? (
                    <ChevronDown className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5" />
                  )}
                  <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                  または Personal Access Token (PAT) で接続
                </button>

                {showPatFallback && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void connectWithToken(tokenInput);
                    }}
                    className="mt-3 space-y-3"
                  >
                    <div>
                      <label
                        htmlFor="github-pat-input"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                      >
                        GitHub Personal Access Token
                      </label>
                      <input
                        id="github-pat-input"
                        type="password"
                        value={tokenInput}
                        onChange={(e) => {
                          setTokenInput(e.target.value);
                          setErrorMsg(null);
                        }}
                        placeholder="ghp_... または github_pat_..."
                        className="w-full min-h-[42px] px-3 py-2 text-sm font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0d1117] text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <a
                        href="https://github.com/settings/tokens/new?scopes=repo&description=KotoCode%20Editor"
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs text-blue-600 dark:text-blue-400 hover:underline"
                      >
                        トークンを発行
                        <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                      </a>
                      <button
                        type="submit"
                        disabled={loadingAuth}
                        className="min-h-[40px] px-4 rounded-xl bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 disabled:opacity-60 transition-colors"
                      >
                        {loadingAuth ? '接続中...' : 'トークンで接続'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Connected Account Bar */}
              <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-2.5 min-w-0">
                  <img
                    src={user.avatar_url}
                    alt={`${user.login} のアバター`}
                    referrerPolicy="no-referrer"
                    className="w-7 h-7 rounded-full border border-slate-200 dark:border-slate-700"
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {user.name || user.login}
                    </div>
                    <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                      @{user.login}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleDisconnect}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 min-h-[36px]"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  切断
                </button>
              </div>

              {/* Repository Selector */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <label
                    htmlFor="repo-search-input"
                    className="text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    1. Push 先のリポジトリを選択 ({repos.length}件)
                  </label>
                </div>
                <div className="relative mb-2">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                  <input
                    id="repo-search-input"
                    type="search"
                    value={repoSearch}
                    onChange={(e) => setRepoSearch(e.target.value)}
                    placeholder="リポジトリ名で検索..."
                    className="w-full min-h-[40px] pl-9 pr-3 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0d1117] text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <div className="max-h-40 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200/70 dark:divide-slate-800/70">
                  {filteredRepos.length === 0 ? (
                    <div className="p-3 text-xs text-slate-500 text-center">
                      該当するリポジトリがありません
                    </div>
                  ) : (
                    filteredRepos.map((repo) => {
                      const active = selectedRepo?.id === repo.id;
                      return (
                        <button
                          key={repo.id}
                          type="button"
                          onClick={() => void handleSelectRepo(repo)}
                          className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 text-left text-xs min-h-[42px] transition-colors ${
                            active
                              ? 'bg-blue-600/12 text-blue-600 dark:text-blue-400 font-medium'
                              : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/60'
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0 font-mono truncate">
                            {repo.private && <Lock className="w-3 h-3 shrink-0 text-slate-400" aria-hidden="true" />}
                            <span className="truncate">{repo.full_name}</span>
                          </span>
                          <span className="text-[11px] font-mono text-slate-400 shrink-0">
                            {repo.default_branch}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Branch & Pull */}
              {selectedRepo && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                  <div>
                    <label
                      htmlFor="branch-select"
                      className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      <GitBranch className="w-3.5 h-3.5" aria-hidden="true" />
                      対象ブランチ
                    </label>
                    {branches.length > 0 ? (
                      <select
                        id="branch-select"
                        value={selectedBranch}
                        onChange={(e) => setSelectedBranch(e.target.value)}
                        className="w-full min-h-[42px] px-3 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0d1117] text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
                      >
                        {branches.map((b) => (
                          <option key={b.name} value={b.name}>
                            {b.name}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        id="branch-select"
                        type="text"
                        value={selectedBranch}
                        onChange={(e) => setSelectedBranch(e.target.value)}
                        className="w-full min-h-[42px] px-3 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0d1117] text-slate-900 dark:text-slate-100"
                      />
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => void handlePullFromRepo()}
                    disabled={loadingPull}
                    className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    <DownloadCloud className="w-4 h-4" aria-hidden="true" />
                    {loadingPull ? '取得中...' : 'このリポジトリから取得 (Pull)'}
                  </button>
                </div>
              )}

              {pullNotice && (
                <div className="px-3 py-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-xs text-emerald-700 dark:text-emerald-300">
                  {pullNotice}
                </div>
              )}

              {/* Diff Summary & Commit Form */}
              {selectedRepo && (
                <form onSubmit={(e) => void handlePush(e)} className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700 dark:text-slate-300">
                      2. Push 対象ファイル ({localFiles.length}件 · 変更差分 {diffs.length}件)
                    </span>
                  </div>

                  {diffs.length > 0 && (
                    <div className="max-h-32 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0d1117] px-3 py-2 space-y-1">
                      {diffs.map((d) => (
                        <div key={d.path} className="flex items-center justify-between gap-2 text-xs font-mono">
                          <span className="truncate text-slate-700 dark:text-slate-300">{d.path}</span>
                          <span
                            className={`shrink-0 ${
                              d.status === 'added'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : d.status === 'modified'
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-red-600 dark:text-red-400'
                            }`}
                          >
                            {d.status === 'added' ? '追加' : d.status === 'modified' ? '変更' : '削除'}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {remoteSnapshot && (
                    <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={deleteMissing}
                        onChange={(e) => setDeleteMissing(e.target.checked)}
                        className="rounded border-slate-300 dark:border-slate-700"
                      />
                      ローカルから削除したファイルをリモートからも削除する
                    </label>
                  )}

                  <div>
                    <label
                      htmlFor="commit-message-input"
                      className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      <GitCommitHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                      コミットメッセージ
                    </label>
                    <input
                      id="commit-message-input"
                      type="text"
                      value={commitMessage}
                      onChange={(e) => {
                        setCommitMessage(e.target.value);
                        setErrorMsg(null);
                      }}
                      placeholder="例: feat: エディタの初期構成を追加"
                      className="w-full min-h-[44px] px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0d1117] text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
                    />
                  </div>

                  {errorMsg && (
                    <p className="text-xs text-red-600 dark:text-red-400">{errorMsg}</p>
                  )}

                  {pushResult && (
                    <div className="p-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-300">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>
                          {pushResult.pushedCount}ファイルを <span className="font-mono">{pushResult.branch}</span> へ Push しました（
                          <span className="font-mono">{pushResult.commitSha.slice(0, 7)}</span>）
                        </span>
                      </div>
                      <a
                        href={pushResult.commitUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1 shrink-0"
                      >
                        確認
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  )}

                  <div className="flex justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={onClose}
                      className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      閉じる
                    </button>
                    <button
                      type="submit"
                      disabled={pushing}
                      className="min-h-[44px] px-5 rounded-xl bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 disabled:opacity-60 inline-flex items-center gap-2 transition-colors"
                    >
                      <UploadCloud className="w-4 h-4" aria-hidden="true" />
                      {pushing ? 'Push 実行中...' : `${selectedRepo.name} (${selectedBranch}) へ Push`}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
