import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Code2,
  Command,
  FileCode2,
  FilePlus2,
  FolderOpen,
  FolderPlus,
  FolderTree,
  Lock,
  Moon,
  Search,
  Sparkles,
  Sun,
  UploadCloud,
  Users,
  WifiOff,
  WrapText,
  X,
} from 'lucide-react';
import { WorkspaceController } from './core/workspaceStore';
import {
  detectLanguage,
  getAllFolders,
  getBaseName,
  languageDisplayName,
  normalizePath,
  type EditorLanguage,
  type VfsEntry,
} from './core/vfs';
import type { P2PStatusSnapshot } from './core/p2pProvider';
import type { GitHubAuth } from './core/githubClient';
import { extractDocumentSymbols } from './editor/intellisense';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { FileTreeSidebar } from './components/FileTreeSidebar';
import { CodeEditorPane, type CodeEditorHandle, type EditorCursorInfo } from './components/CodeEditorPane';
import { FileTypeIcon } from './components/FileTypeIcon';
import { CollaborationModal } from './components/CollaborationModal';
import { GitHubPushModal } from './components/GitHubPushModal';
import { CommandPalette } from './components/CommandPalette';
import { PWAInstallControl } from './components/PWAInstallControl';
import { ChangeFormatModal, CreateFileModal } from './components/FileFormatModal';

type MobilePane = 'files' | 'editor';

interface DirectoryHandleLike {
  name: string;
  values: () => AsyncIterable<FileSystemHandle & { kind: 'file' | 'directory'; getFile?: () => Promise<File> }>;
}

export default function App() {
  const isOnline = useOnlineStatus();

  const initialRoomFromUrl = useMemo(() => {
    if (typeof window === 'undefined') return '';
    return new URLSearchParams(window.location.search).get('room')?.trim() || '';
  }, []);

  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    if (typeof window === 'undefined') return 'dark';
    const saved = window.localStorage.getItem('kotocode-theme');
    return saved === 'light' ? 'light' : 'dark';
  });

  const [userName, setUserName] = useState<string>(() => {
    if (typeof window === 'undefined') return 'User';
    return window.localStorage.getItem('kotocode-username') || 'User';
  });

  const [wordWrap, setWordWrap] = useState(true);
  const [fontSize, setFontSize] = useState(14);
  const [sidebarOpenDesktop, setSidebarOpenDesktop] = useState(true);
  const [mobilePane, setMobilePane] = useState<MobilePane>('editor');

  // Workspace controller keyed by room ID or local default
  const workspaceKey = initialRoomFromUrl
    ? `kotocode-room-${initialRoomFromUrl}`
    : 'kotocode-local-workspace';

  const controllerRef = useRef<WorkspaceController | null>(null);
  if (!controllerRef.current) {
    controllerRef.current = new WorkspaceController(workspaceKey, userName);
  }
  const controller = controllerRef.current;

  const [entries, setEntries] = useState<VfsEntry[]>(() => controller.getEntries());
  const [p2pStatus, setP2PStatus] = useState<P2PStatusSnapshot>(() =>
    controller.provider.getStatus(),
  );
  const [openTabs, setOpenTabs] = useState<string[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = window.localStorage.getItem(`${workspaceKey}:tabs`);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });
  const [activeFileId, setActiveFileId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    return window.localStorage.getItem(`${workspaceKey}:activeFile`) || null;
  });
  const [activeDocRevision, setActiveDocRevision] = useState(0);

  const [cursorInfo, setCursorInfo] = useState<EditorCursorInfo>({
    line: 1,
    column: 1,
    selectedChars: 0,
    problemCount: 0,
  });

  const [collabOpen, setCollabOpen] = useState(false);
  const [githubOpen, setGitHubOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [githubAuth, setGithubAuth] = useState<GitHubAuth | null>(null);

  // Format-aware create file & change format modals + quick folder dialog
  const [createFileParent, setCreateFileParent] = useState<string | null>(null);
  const [formatModalEntry, setFormatModalEntry] = useState<VfsEntry | null>(null);
  const [quickFolderOpen, setQuickFolderOpen] = useState(false);
  const [quickFolderPath, setQuickFolderPath] = useState('');
  const [quickFolderError, setQuickFolderError] = useState<string | null>(null);

  const editorRef = useRef<CodeEditorHandle | null>(null);
  const emptyImportInputRef = useRef<HTMLInputElement | null>(null);

  // Apply theme class to <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    window.localStorage.setItem('kotocode-theme', theme);
  }, [theme]);

  // Subscribe to Yjs VFS & P2P provider
  useEffect(() => {
    const unsubVfs = controller.subscribeEntries((nextEntries) => {
      setEntries(nextEntries);
    });
    const unsubP2P = controller.subscribeP2P((nextStatus) => {
      setP2PStatus(nextStatus);
    });

    if (initialRoomFromUrl) {
      controller.provider.connectRoom(initialRoomFromUrl);
    }

    return () => {
      unsubVfs();
      unsubP2P();
      controller.destroy();
    };
  }, [controller, initialRoomFromUrl]);

  // Open Collaboration modal automatically if room link requires a password
  useEffect(() => {
    if (p2pStatus.passwordRequired) {
      setCollabOpen(true);
    }
  }, [p2pStatus.passwordRequired]);

  // Keep openTabs & activeFileId valid when entries update (wait until IndexedDB has entries)
  useEffect(() => {
    if (entries.length === 0) return;
    const fileIds = new Set(entries.filter((e) => e.type === 'file').map((e) => e.id));
    setOpenTabs((prev) => {
      const filtered = prev.filter((id) => fileIds.has(id));
      if (filtered.length === 0 && activeFileId && fileIds.has(activeFileId)) {
        return [activeFileId];
      }
      return filtered.length === prev.length ? prev : filtered;
    });
    if (activeFileId && !fileIds.has(activeFileId)) {
      const next = entries.find((e) => e.type === 'file')?.id || null;
      setActiveFileId(next);
    }
  }, [entries, activeFileId]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(`${workspaceKey}:tabs`, JSON.stringify(openTabs));
    if (activeFileId) {
      window.localStorage.setItem(`${workspaceKey}:activeFile`, activeFileId);
    } else {
      window.localStorage.removeItem(`${workspaceKey}:activeFile`);
    }
  }, [workspaceKey, openTabs, activeFileId]);

  // Global keyboard shortcuts (Cmd/Ctrl + K or P)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && (e.key.toLowerCase() === 'k' || e.key.toLowerCase() === 'p')) {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const activeEntry = useMemo(
    () => entries.find((e) => e.id === activeFileId && e.type === 'file') || null,
    [entries, activeFileId],
  );

  // Sync active file awareness for remote peers
  useEffect(() => {
    controller.provider.setActiveFile(activeEntry ? activeEntry.path : null);
  }, [controller, activeEntry]);

  const activeYText = useMemo(() => {
    if (!activeEntry) return null;
    return controller.getFileYText(activeEntry.id);
  }, [controller, activeEntry]);

  const activeSymbols = useMemo(() => {
    if (!activeEntry) return [];
    const content = controller.getFileContent(activeEntry.id);
    return extractDocumentSymbols(
      content,
      detectLanguage(activeEntry.path, activeEntry.languageOverride),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [controller, activeEntry, activeDocRevision]);

  const allFolders = useMemo(() => getAllFolders(entries), [entries]);

  const handleSelectFile = useCallback((entry: VfsEntry) => {
    if (entry.type !== 'file') return;
    setActiveFileId(entry.id);
    setOpenTabs((prev) => (prev.includes(entry.id) ? prev : [...prev, entry.id]));
    setMobilePane('editor');
  }, []);

  const handleCloseTab = (fileId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setOpenTabs((prev) => {
      const next = prev.filter((id) => id !== fileId);
      if (activeFileId === fileId) {
        setActiveFileId(next[next.length - 1] || null);
      }
      return next;
    });
  };

  const handleJoinRoom = (roomId: string, password?: string) => {
    controller.provider.connectRoom(roomId, password);
    const url = new URL(window.location.href);
    url.searchParams.set('room', roomId);
    window.history.replaceState({}, '', url.toString());
  };

  const handleLeaveRoom = () => {
    controller.provider.disconnectRoom();
    const url = new URL(window.location.href);
    url.searchParams.delete('room');
    window.history.replaceState({}, '', url.toString());
  };

  const handleUpdateUserName = (name: string) => {
    setUserName(name);
    window.localStorage.setItem('kotocode-username', name);
    controller.provider.updateUserProfile(name);
  };

  const handleImportFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    const textBatch: Array<{ path: string; content: string }> = [];

    for (const file of files) {
      if (file.name.toLowerCase().endsWith('.zip')) {
        const buf = new Uint8Array(await file.arrayBuffer());
        controller.importZipBuffer(buf);
        continue;
      }
      if (file.size > 2 * 1024 * 1024) continue;
      const relPath =
        (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
      const text = await file.text();
      textBatch.push({ path: normalizePath(relPath), content: text });
    }

    if (textBatch.length > 0) {
      controller.importFilesBatch(textBatch);
      const firstEntry = controller.getEntryByPath(textBatch[0].path);
      if (firstEntry) handleSelectFile(firstEntry);
    }
  };

  const handleOpenLocalFolder = async () => {
    const win = window as unknown as {
      showDirectoryPicker?: () => Promise<DirectoryHandleLike>;
    };
    if (typeof win.showDirectoryPicker === 'function') {
      try {
        const dirHandle = await win.showDirectoryPicker();
        const batch: Array<{ path: string; content: string }> = [];

        const walk = async (handle: DirectoryHandleLike, prefix: string) => {
          for await (const child of handle.values()) {
            if (child.name === '.git' || child.name === 'node_modules' || child.name === 'dist') {
              continue;
            }
            const nextPath = prefix ? `${prefix}/${child.name}` : child.name;
            if (child.kind === 'directory') {
              await walk(child as unknown as DirectoryHandleLike, nextPath);
            } else if (child.kind === 'file' && child.getFile) {
              const f = await child.getFile();
              if (f.size <= 1024 * 1024) {
                batch.push({ path: nextPath, content: await f.text() });
              }
            }
          }
        };

        await walk(dirHandle, '');
        if (batch.length > 0) {
          controller.importFilesBatch(batch);
          const first = controller.getEntryByPath(batch[0].path);
          if (first) handleSelectFile(first);
        }
      } catch {
        // User cancelled directory picker
      }
    } else {
      // Safari / Firefox / iOS fallback: standard file / zip picker
      emptyImportInputRef.current?.click();
    }
  };

  const handleDownloadFile = (fileId: string) => {
    const entry = controller.getEntryById(fileId);
    if (!entry || entry.type !== 'file') return;
    const content = controller.getFileContent(fileId);
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = getBaseName(entry.path);
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportZip = () => {
    const bytes = controller.exportWorkspaceAsZip();
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const blob = new Blob([copy.buffer], { type: 'application/zip' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'kotocode-workspace.zip';
    a.click();
    URL.revokeObjectURL(url);
  };

  const submitQuickFolder = (e: React.FormEvent) => {
    e.preventDefault();
    const res = controller.createEntry(quickFolderPath, 'folder');
    if (res.error) {
      setQuickFolderError(res.error);
      return;
    }
    setQuickFolderOpen(false);
    setQuickFolderPath('');
    setQuickFolderError(null);
  };

  const fileSnapshots = useMemo(
    () => (githubOpen ? controller.getAllFileSnapshots() : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [githubOpen, entries, activeDocRevision],
  );

  const fileCount = entries.filter((e) => e.type === 'file').length;
  const isEmptyWorkspace = entries.length === 0;

  return (
    <div className="flex flex-col h-dvh w-full bg-white dark:bg-[#0d1117] text-slate-900 dark:text-slate-100 overflow-hidden">
      {/* Top Bar (Clean 3-Zone Contract) */}
      <header className="flex items-center justify-between gap-4 px-3 md:px-4 h-[52px] border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-[#11161f] shrink-0 pt-safe">
        {/* Zone 1: Brand Title */}
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setSidebarOpenDesktop((v) => !v)}
            aria-label="サイドバーの開閉"
            className="hidden md:flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors"
          >
            <FolderTree className="w-4 h-4" />
          </button>
          <span className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
            KotoCode
          </span>
        </div>

        {/* Zone 2: Quick Search / File Breadcrumb */}
        <div className="hidden md:flex items-center justify-center min-w-0 flex-1 max-w-md">
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            aria-label="ファイル検索・コマンドパレットを開く"
            className="w-full flex items-center justify-between gap-3 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#0d1117] text-xs text-slate-500 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-600 transition-colors min-h-[34px]"
          >
            <span className="flex items-center gap-2 truncate">
              <Search className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate font-mono">
                {activeEntry ? activeEntry.path : 'ファイル検索・コマンド...'}
              </span>
            </span>
            <kbd className="hidden lg:inline-flex items-center gap-0.5 text-[11px] font-mono text-slate-400 shrink-0">
              <Command className="w-3 h-3" />K
            </kbd>
          </button>
        </div>

        {/* Zone 3: Primary Actions */}
        <div className="flex items-center gap-1.5 shrink-0">
          {!isOnline && (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-600 dark:text-amber-400 px-2 whitespace-nowrap shrink-0">
              <WifiOff className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">オフライン</span>
            </span>
          )}

          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            aria-label="ファイルを検索"
            className="md:hidden min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
          >
            <Search className="w-4 h-4" />
          </button>

          <PWAInstallControl />

          <button
            type="button"
            onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            aria-label={theme === 'dark' ? 'ライトモードに切り替え' : 'ダークモードに切り替え'}
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={() => setCollabOpen(true)}
            aria-label="P2P共同編集を開く"
            className={`hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 min-h-[38px] ${
              p2pStatus.roomId
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Users className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              {p2pStatus.roomId
                ? `P2P (${p2pStatus.peers.length + 1})`
                : 'P2P共有'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setGitHubOpen(true)}
            aria-label="GitHubへPush"
            className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 min-h-[38px]"
          >
            <UploadCloud className="w-3.5 h-3.5" aria-hidden="true" />
            <span>GitHub Push</span>
          </button>
        </div>
      </header>

      <input
        ref={emptyImportInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            void handleImportFiles(e.target.files);
            e.target.value = '';
          }
        }}
      />

      {/* Main Workbench Area */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Desktop Sidebar / Mobile Files Pane */}
        <div
          className={`${
            mobilePane === 'files' ? 'flex w-full' : 'hidden'
          } ${
            sidebarOpenDesktop ? 'md:flex md:w-[272px]' : 'md:hidden'
          } shrink-0 min-h-0`}
        >
          <FileTreeSidebar
            entries={entries}
            activeFileId={activeFileId}
            symbols={activeSymbols}
            onSelectFile={handleSelectFile}
            onOpenCreateFileModal={(parentPath) => setCreateFileParent(parentPath)}
            onOpenChangeFormatModal={(entry) => setFormatModalEntry(entry)}
            onCreateEntry={(path, type) => controller.createEntry(path, type)}
            onRenameOrMove={(id, nextPath) => controller.renameOrMove(id, nextPath)}
            onDuplicateFile={(id) => {
              const res = controller.duplicateFile(id);
              if (res.entry) handleSelectFile(res.entry);
              return res;
            }}
            onDeleteEntry={(id) => controller.deleteEntry(id)}
            onDownloadFile={handleDownloadFile}
            onExportZip={handleExportZip}
            onImportFiles={handleImportFiles}
            onOpenLocalFolder={handleOpenLocalFolder}
            onJumpToLine={(line) => {
              setMobilePane('editor');
              setTimeout(() => editorRef.current?.goToLine(line), 20);
            }}
          />
        </div>

        {/* Main Editor / Empty Workspace */}
        <main
          className={`${
            mobilePane === 'editor' ? 'flex' : 'hidden md:flex'
          } flex-1 flex-col min-w-0 min-h-0 bg-white dark:bg-[#0d1117]`}
        >
          {isEmptyWorkspace ? (
            /* Clean Empty Workspace Onboarding (Zero Dummy Data!) */
            <div className="flex-1 flex items-center justify-center p-6 overflow-y-auto">
              <div className="w-full max-w-2xl space-y-8">
                <div className="space-y-2 text-center sm:text-left">
                  <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100 text-balance">
                    新しいワークスペースを始めましょう
                  </h1>
                  <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                    作成したファイルは端末の IndexedDB に即座に自動保存され、オフラインでもそのまま編集できます。
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setCreateFileParent('')}
                    className="flex items-start gap-3.5 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#131820] hover:border-blue-500/60 hover:bg-blue-500/5 text-left transition-colors min-h-[84px]"
                  >
                    <FilePlus2 className="w-5 h-5 text-blue-500 shrink-0 mt-0.5" aria-hidden="true" />
                    <div>
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        新しいファイルを作成
                      </div>
                      <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        形式（C++, TS, Python, Go 等・60言語以上）を選んで書き始める
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setQuickFolderOpen(true);
                      setQuickFolderPath('');
                      setQuickFolderError(null);
                    }}
                    className="flex items-start gap-3.5 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#131820] hover:border-blue-500/60 hover:bg-blue-500/5 text-left transition-colors min-h-[84px]"
                  >
                    <FolderPlus className="w-5 h-5 text-sky-500 shrink-0 mt-0.5" aria-hidden="true" />
                    <div>
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        フォルダを作成
                      </div>
                      <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        プロジェクト構成に合わせてディレクトリを整理する
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleOpenLocalFolder()}
                    className="flex items-start gap-3.5 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#131820] hover:border-blue-500/60 hover:bg-blue-500/5 text-left transition-colors min-h-[84px]"
                  >
                    <FolderOpen className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" aria-hidden="true" />
                    <div>
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        端末からファイル・フォルダを開く
                      </div>
                      <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        ローカルのコードや ZIP アーカイブを取り込む
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setGitHubOpen(true)}
                    className="flex items-start gap-3.5 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#131820] hover:border-blue-500/60 hover:bg-blue-500/5 text-left transition-colors min-h-[84px]"
                  >
                    <UploadCloud className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" aria-hidden="true" />
                    <div>
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        GitHub リポジトリから取得 / Push
                      </div>
                      <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        既存リポジトリを読み込んで編集し、そのまま Push する
                      </div>
                    </div>
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-800/80 text-xs text-slate-500 dark:text-slate-400">
                  <span>WebRTC P2P で他の端末とリアルタイム同期することもできます</span>
                  <button
                    type="button"
                    onClick={() => setCollabOpen(true)}
                    className="inline-flex items-center gap-1.5 font-medium text-blue-600 dark:text-blue-400 hover:underline min-h-[36px]"
                  >
                    <Users className="w-3.5 h-3.5" aria-hidden="true" />
                    P2P ルームを開く
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <>
              {/* Open File Tabs + Editor Mini Toolbar */}
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#11161f] shrink-0">
                <div className="flex-1 flex items-center overflow-x-auto min-w-0">
                  {openTabs.map((tabId) => {
                    const entry = entries.find((e) => e.id === tabId);
                    if (!entry) return null;
                    const isActive = entry.id === activeFileId;
                    return (
                      <div
                        key={entry.id}
                        className={`group flex items-center gap-1.5 pl-3 pr-1.5 border-r border-slate-200 dark:border-slate-800/80 min-h-[40px] max-w-[190px] shrink-0 transition-colors ${
                          isActive
                            ? 'bg-white dark:bg-[#0d1117] text-slate-900 dark:text-slate-100 font-medium shadow-[inset_0_2px_0_0_#2563eb]'
                            : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/50'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => handleSelectFile(entry)}
                          className="flex items-center gap-2 min-w-0 flex-1 py-1.5 text-left text-xs"
                        >
                          <FileTypeIcon
                            path={entry.path}
                            type="file"
                            languageOverride={entry.languageOverride}
                            className="w-3.5 h-3.5 shrink-0"
                          />
                          <span className="truncate">{getBaseName(entry.path)}</span>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => handleCloseTab(entry.id, e)}
                          aria-label={`${getBaseName(entry.path)} を閉じる`}
                          className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 shrink-0"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    );
                  })}
                </div>

                {activeEntry && (
                  <div className="flex items-center gap-1 px-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setFormatModalEntry(activeEntry)}
                      title="ファイル形式・言語モードを変更"
                      aria-label="ファイル形式を変更"
                      className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-mono text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 min-h-[30px] whitespace-nowrap"
                    >
                      <FileCode2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        {languageDisplayName(
                          detectLanguage(activeEntry.path, activeEntry.languageOverride),
                        )}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => editorRef.current?.triggerCompletion()}
                      title="補完候補を表示 (Ctrl+Space)"
                      aria-label="コード補完を表示"
                      className="hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 min-h-[30px]"
                    >
                      <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>補完</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => editorRef.current?.openFind()}
                      title="ファイル内検索 (Cmd/Ctrl+F)"
                      aria-label="ファイル内検索"
                      className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800"
                    >
                      <Search className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setWordWrap((w) => !w)}
                      title={wordWrap ? '右端折り返し: ON' : '右端折り返し: OFF'}
                      aria-label="右端での折り返しを切り替え"
                      aria-pressed={wordWrap}
                      className={`min-h-[32px] min-w-[32px] flex items-center justify-center rounded transition-colors ${
                        wordWrap
                          ? 'bg-blue-500/15 text-blue-600 dark:text-blue-400'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                      }`}
                    >
                      <WrapText className="w-3.5 h-3.5" />
                    </button>
                    <select
                      aria-label="フォントサイズ"
                      value={fontSize}
                      onChange={(e) => setFontSize(Number(e.target.value))}
                      className="hidden sm:block bg-transparent text-xs font-mono text-slate-600 dark:text-slate-300 px-1.5 py-1 rounded border border-slate-200 dark:border-slate-700"
                    >
                      {[12, 13, 14, 15, 16, 18].map((sz) => (
                        <option key={sz} value={sz} className="bg-white dark:bg-slate-900">
                          {sz}px
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {/* Active CodeMirror 6 Editor or Select Prompt */}
              {activeEntry && activeYText ? (
                <div className="flex-1 min-h-0">
                  <CodeEditorPane
                    ref={editorRef}
                    fileId={activeEntry.id}
                    filePath={activeEntry.path}
                    languageOverride={activeEntry.languageOverride}
                    yText={activeYText}
                    awareness={controller.provider.awareness}
                    theme={theme}
                    wordWrap={wordWrap}
                    fontSize={fontSize}
                    getWorkspaceFiles={() => controller.getAllFileSnapshots()}
                    onCursorChange={setCursorInfo}
                    onDocChange={() => setActiveDocRevision((r) => r + 1)}
                  />
                </div>
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-3">
                  <Code2 className="w-8 h-8 text-slate-400" aria-hidden="true" />
                  <p className="text-sm text-slate-600 dark:text-slate-400">
                    左のファイルツリーからファイルを選択するか、新しく作成してください（全 {fileCount} ファイル）
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      if (window.innerWidth < 768) {
                        setMobilePane('files');
                      } else {
                        setCreateFileParent('');
                      }
                    }}
                    className="min-h-[40px] px-4 rounded-xl bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 transition-colors"
                  >
                    ファイルを選択 / 作成
                  </button>
                </div>
              )}
            </>
          )}
        </main>
      </div>

      {/* Desktop Status Bar (Quiet unboxed metadata with · separators) */}
      <footer className="hidden md:flex items-center justify-between gap-4 px-4 h-7 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#11161f] text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span>{isOnline ? 'IndexedDB ローカル同期済み' : 'オフライン動作中 (IndexedDB)'}</span>
          {p2pStatus.roomId && (
            <>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 font-mono text-emerald-600 dark:text-emerald-400">
                {p2pStatus.hasPassword && <Lock className="w-3 h-3" aria-hidden="true" />}
                P2P Room: {p2pStatus.roomId} ({p2pStatus.peers.length} peers)
              </span>
            </>
          )}
        </div>
        {activeEntry && (
          <div className="flex items-center gap-2 font-mono tabular-nums shrink-0">
            <button
              type="button"
              onClick={() => setFormatModalEntry(activeEntry)}
              title="クリックしてファイル形式・言語モードを変更"
              className="hover:text-blue-600 dark:hover:text-blue-400 underline-offset-2 hover:underline transition-colors"
            >
              {languageDisplayName(detectLanguage(activeEntry.path, activeEntry.languageOverride))}
            </button>
            <span aria-hidden="true">·</span>
            <span>UTF-8</span>
            <span aria-hidden="true">·</span>
            <span>
              Ln {cursorInfo.line}, Col {cursorInfo.column}
              {cursorInfo.selectedChars > 0 ? ` (${cursorInfo.selectedChars}選択)` : ''}
            </span>
            <span aria-hidden="true">·</span>
            <span className={cursorInfo.problemCount > 0 ? 'text-amber-500 font-medium' : ''}>
              問題 {cursorInfo.problemCount}件
            </span>
          </div>
        )}
      </footer>

      {/* Mobile Bottom Navigation Bar (<= 15% height, >= 44px targets) */}
      <nav
        aria-label="モバイルナビゲーション"
        className="md:hidden grid grid-cols-4 items-center border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#11161f]/95 backdrop-blur-md pb-safe shrink-0"
      >
        <button
          type="button"
          onClick={() => setMobilePane('files')}
          className={`flex flex-col items-center justify-center gap-0.5 min-h-[50px] text-[10px] font-medium ${
            mobilePane === 'files'
              ? 'text-blue-600 dark:text-blue-400'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <FolderTree className="w-5 h-5" aria-hidden="true" />
          <span>ファイル</span>
        </button>
        <button
          type="button"
          onClick={() => setMobilePane('editor')}
          className={`flex flex-col items-center justify-center gap-0.5 min-h-[50px] text-[10px] font-medium ${
            mobilePane === 'editor'
              ? 'text-blue-600 dark:text-blue-400'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <Code2 className="w-5 h-5" aria-hidden="true" />
          <span>エディタ</span>
        </button>
        <button
          type="button"
          onClick={() => setCollabOpen(true)}
          className={`flex flex-col items-center justify-center gap-0.5 min-h-[50px] text-[10px] font-medium ${
            p2pStatus.roomId
              ? 'text-emerald-600 dark:text-emerald-400'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <Users className="w-5 h-5" aria-hidden="true" />
          <span>{p2pStatus.roomId ? `P2P(${p2pStatus.peers.length + 1})` : '共同編集'}</span>
        </button>
        <button
          type="button"
          onClick={() => setGitHubOpen(true)}
          className="flex flex-col items-center justify-center gap-0.5 min-h-[50px] text-[10px] font-medium text-slate-500 dark:text-slate-400"
        >
          <UploadCloud className="w-5 h-5" aria-hidden="true" />
          <span>GitHub</span>
        </button>
      </nav>

      {/* Quick Folder Create Dialog (for Empty Workspace) */}
      {quickFolderOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="quick-folder-title"
        >
          <form
            onSubmit={submitQuickFolder}
            className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131820] p-5 shadow-2xl space-y-4"
          >
            <h2 id="quick-folder-title" className="text-base font-semibold text-slate-900 dark:text-slate-100">
              新しいフォルダを作成
            </h2>
            <div>
              <label
                htmlFor="quick-folder-input"
                className="block text-xs text-slate-600 dark:text-slate-400 mb-1.5"
              >
                パス / 名前（スラッシュ区切りでサブフォルダも同時作成できます）
              </label>
              <input
                id="quick-folder-input"
                type="text"
                autoFocus
                value={quickFolderPath}
                onChange={(e) => {
                  setQuickFolderPath(e.target.value);
                  setQuickFolderError(null);
                }}
                placeholder="例: src/components"
                className="w-full min-h-[44px] px-3 py-2 text-sm font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0d1117] text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
              />
              {quickFolderError && (
                <p className="mt-1.5 text-xs text-red-600 dark:text-red-400">{quickFolderError}</p>
              )}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setQuickFolderOpen(false)}
                className="min-h-[40px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                キャンセル
              </button>
              <button
                type="submit"
                className="min-h-[40px] px-4 rounded-xl bg-blue-600 text-white text-xs font-medium hover:bg-blue-700"
              >
                作成する
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Format-Selectable Create File Modal */}
      <CreateFileModal
        open={createFileParent !== null}
        initialParentPath={createFileParent || ''}
        folders={allFolders}
        onClose={() => setCreateFileParent(null)}
        onCreateFile={(fullPath, format: EditorLanguage) => {
          const res = controller.createEntry(fullPath, 'file', '', format);
          if (res.entry) {
            handleSelectFile(res.entry);
          }
          return res;
        }}
      />

      {/* Change File Format / Language Modal */}
      <ChangeFormatModal
        entry={formatModalEntry}
        onClose={() => setFormatModalEntry(null)}
        onConfirm={(fileId, format, alsoRenameExtension) =>
          controller.updateFileFormat(fileId, format, alsoRenameExtension)
        }
      />

      {/* Modals */}
      <CollaborationModal
        open={collabOpen}
        onClose={() => setCollabOpen(false)}
        status={p2pStatus}
        userName={userName}
        onUpdateUserName={handleUpdateUserName}
        onJoinRoom={handleJoinRoom}
        onLeaveRoom={handleLeaveRoom}
      />

      <GitHubPushModal
        open={githubOpen}
        onClose={() => setGitHubOpen(false)}
        auth={githubAuth}
        onSetAuth={setGithubAuth}
        localFiles={fileSnapshots}
        onImportRemoteFiles={(batch) => {
          const count = controller.importFilesBatch(batch);
          if (batch.length > 0 && !activeFileId) {
            const first = controller.getEntryByPath(batch[0].path);
            if (first) handleSelectFile(first);
          }
          return count;
        }}
      />

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        entries={entries}
        onSelectFile={handleSelectFile}
        onNewFile={() => setCreateFileParent('')}
        onOpenCollab={() => setCollabOpen(true)}
        onOpenGitHub={() => setGitHubOpen(true)}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
      />
    </div>
  );
}
