import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  FileCode2,
  FilePlus2,
  FolderInput,
  FolderPlus,
  MoreHorizontal,
  Pencil,
  Search,
  Trash2,
  Upload,
  X,
  ListTree,
} from 'lucide-react';
import {
  buildFileTree,
  getAllFolders,
  getBaseName,
  joinPath,
  type EntryType,
  type TreeNode,
  type VfsEntry,
} from '../core/vfs';
import type { DocumentSymbol } from '../editor/intellisense';
import { FileTypeIcon } from './FileTypeIcon';

interface FileTreeSidebarProps {
  entries: VfsEntry[];
  activeFileId: string | null;
  symbols: DocumentSymbol[];
  onSelectFile: (entry: VfsEntry) => void;
  onOpenCreateFileModal: (parentPath: string) => void;
  onOpenChangeFormatModal: (entry: VfsEntry) => void;
  onCreateEntry: (path: string, type: EntryType) => { entry?: VfsEntry; error?: string };
  onRenameOrMove: (id: string, nextPath: string) => { error?: string };
  onDuplicateFile: (id: string) => { error?: string };
  onDeleteEntry: (id: string) => void;
  onDownloadFile: (id: string) => void;
  onExportZip: () => void;
  onImportFiles: (files: FileList | File[]) => Promise<void>;
  onOpenLocalFolder: () => Promise<void>;
  onJumpToLine: (line: number) => void;
}

export const FileTreeSidebar: React.FC<FileTreeSidebarProps> = ({
  entries,
  activeFileId,
  symbols,
  onSelectFile,
  onOpenCreateFileModal,
  onOpenChangeFormatModal,
  onCreateEntry,
  onRenameOrMove,
  onDuplicateFile,
  onDeleteEntry,
  onDownloadFile,
  onExportZip,
  onImportFiles,
  onOpenLocalFolder,
  onJumpToLine,
}) => {
  const [filterQuery, setFilterQuery] = useState('');
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({});
  const [creatingFolderParent, setCreatingFolderParent] = useState<string | null>(null);
  const [newNameInput, setNewNameInput] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);

  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [renameError, setRenameError] = useState<string | null>(null);
  const renameInputRef = useRef<HTMLInputElement | null>(null);

  const [menuTargetId, setMenuTargetId] = useState<string | null>(null);
  const [moveTarget, setMoveTarget] = useState<VfsEntry | null>(null);
  const [moveDestFolder, setMoveDestFolder] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<VfsEntry | null>(null);

  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverFolder, setDragOverFolder] = useState<string | null>(null);
  const [outlineOpen, setOutlineOpen] = useState(true);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const tree = useMemo(() => buildFileTree(entries, filterQuery), [entries, filterQuery]);
  const allFolders = useMemo(() => getAllFolders(entries), [entries]);

  // Select only filename stem (before extension) when starting inline rename
  useEffect(() => {
    if (!renamingId || !renameInputRef.current) return;
    const input = renameInputRef.current;
    input.focus();
    const targetEntry = entries.find((e) => e.id === renamingId);
    const val = input.value;
    if (targetEntry?.type === 'file') {
      const dotIdx = val.lastIndexOf('.');
      input.setSelectionRange(0, dotIdx > 0 ? dotIdx : val.length);
    } else {
      input.setSelectionRange(0, val.length);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [renamingId]);

  const isExpanded = (folderPath: string) => {
    if (filterQuery.trim().length > 0) return true;
    return expandedFolders[folderPath] ?? true;
  };

  const toggleFolder = (folderPath: string) => {
    setExpandedFolders((prev) => ({
      ...prev,
      [folderPath]: !(prev[folderPath] ?? true),
    }));
  };

  const startCreateFolder = (parentPath: string) => {
    setCreatingFolderParent(parentPath);
    setNewNameInput('');
    setCreateError(null);
    setMenuTargetId(null);
    if (parentPath) {
      setExpandedFolders((prev) => ({ ...prev, [parentPath]: true }));
    }
  };

  const startCreateFile = (parentPath: string) => {
    setMenuTargetId(null);
    if (parentPath) {
      setExpandedFolders((prev) => ({ ...prev, [parentPath]: true }));
    }
    onOpenCreateFileModal(parentPath);
  };

  const submitCreateFolder = (e: React.FormEvent) => {
    e.preventDefault();
    if (creatingFolderParent === null) return;
    const fullPath = creatingFolderParent
      ? joinPath(creatingFolderParent, newNameInput)
      : newNameInput;
    const res = onCreateEntry(fullPath, 'folder');
    if (res.error) {
      setCreateError(res.error);
      return;
    }
    setCreatingFolderParent(null);
    setNewNameInput('');
    setCreateError(null);
  };

  const startRename = (entry: VfsEntry) => {
    setRenamingId(entry.id);
    setRenameValue(getBaseName(entry.path));
    setRenameError(null);
    setMenuTargetId(null);
  };

  const submitRename = (entry: VfsEntry) => {
    const trimmed = renameValue.trim();
    if (!trimmed) {
      setRenamingId(null);
      return;
    }
    const lastSlash = entry.path.lastIndexOf('/');
    const parent = lastSlash === -1 ? '' : entry.path.slice(0, lastSlash);
    const nextPath = parent ? `${parent}/${trimmed}` : trimmed;
    const res = onRenameOrMove(entry.id, nextPath);
    if (res.error) {
      setRenameError(res.error);
      return;
    }
    setRenamingId(null);
    setRenameError(null);
  };

  const handleDropOnFolder = (e: React.DragEvent, targetFolderPath: string) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOverFolder(null);

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      void onImportFiles(e.dataTransfer.files);
      return;
    }

    if (!draggedId) return;
    const entry = entries.find((item) => item.id === draggedId);
    setDraggedId(null);
    if (!entry) return;
    const base = getBaseName(entry.path);
    const nextPath = targetFolderPath ? `${targetFolderPath}/${base}` : base;
    if (nextPath !== entry.path) {
      onRenameOrMove(entry.id, nextPath);
    }
  };

  const renderNode = (node: TreeNode, depth: number) => {
    const isFolder = node.type === 'folder';
    const expanded = isFolder && isExpanded(node.path);
    const isActive = node.id === activeFileId;
    const isImplicit = node.id.startsWith('implicit:');
    const isMenuOpen = menuTargetId === node.id;

    return (
      <div key={node.id}>
        <div
          draggable={!isImplicit}
          onDragStart={(e) => {
            if (isImplicit) return;
            setDraggedId(node.id);
            e.dataTransfer.effectAllowed = 'move';
          }}
          onDragOver={(e) => {
            if (isFolder) {
              e.preventDefault();
              setDragOverFolder(node.path);
            }
          }}
          onDragLeave={() => {
            if (dragOverFolder === node.path) setDragOverFolder(null);
          }}
          onDrop={(e) => {
            if (isFolder) handleDropOnFolder(e, node.path);
          }}
          className={`group relative flex items-center gap-0.5 pr-1 rounded-lg transition-colors min-h-[42px] md:min-h-[34px] ${
            dragOverFolder === node.path
              ? 'bg-blue-500/15 ring-1 ring-blue-500'
              : isActive
                ? 'bg-blue-600/12 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400 font-medium'
                : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
          }`}
          style={{ paddingLeft: `${depth * 14 + 8}px` }}
        >
          {renamingId === node.id ? (
            <form
              className="flex-1 flex items-center gap-1.5 py-1"
              onSubmit={(e) => {
                e.preventDefault();
                submitRename(node.entry);
              }}
            >
              <FileTypeIcon
                path={node.path}
                type={node.type}
                languageOverride={node.entry.languageOverride}
                expanded={expanded}
              />
              <input
                ref={renameInputRef}
                type="text"
                value={renameValue}
                onChange={(e) => setRenameValue(e.target.value)}
                onBlur={() => submitRename(node.entry)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setRenamingId(null);
                    setRenameError(null);
                  }
                }}
                aria-label={`${node.name} の新しい名前`}
                className="flex-1 min-w-0 px-2 py-1 text-xs font-mono rounded border border-blue-500 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 outline-none"
              />
            </form>
          ) : (
            <button
              type="button"
              onClick={() => {
                if (isFolder) {
                  toggleFolder(node.path);
                } else {
                  onSelectFile(node.entry);
                }
              }}
              onDoubleClick={() => {
                if (!isImplicit) {
                  startRename(node.entry);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'F2' && !isImplicit) {
                  e.preventDefault();
                  startRename(node.entry);
                }
              }}
              aria-label={isFolder ? `フォルダ ${node.name}` : `ファイル ${node.name}`}
              aria-expanded={isFolder ? expanded : undefined}
              className="flex-1 min-w-0 flex items-center gap-2 text-left py-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
            >
              {isFolder ? (
                expanded ? (
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                )
              ) : (
                <span className="w-3.5 shrink-0" aria-hidden="true" />
              )}
              <FileTypeIcon
                path={node.path}
                type={node.type}
                languageOverride={node.entry.languageOverride}
                expanded={expanded}
              />
              <span className="truncate text-[13px] leading-tight">{node.name}</span>
            </button>
          )}

          {!isImplicit && renamingId !== node.id && (
            <div className="flex items-center shrink-0">
              {isFolder && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    startCreateFile(node.path);
                  }}
                  title="このフォルダに新規ファイルを作成"
                  aria-label={`${node.name} 内に新規ファイル`}
                  className="min-h-[32px] min-w-[28px] md:min-h-[26px] md:min-w-[26px] flex items-center justify-center rounded-md text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-slate-200/70 dark:hover:bg-slate-700/70 md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100 transition-opacity"
                >
                  <FilePlus2 className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  startRename(node.entry);
                }}
                title="名前を変更 (F2 / ダブルクリック)"
                aria-label={`${node.name} の名前を変更`}
                className="min-h-[32px] min-w-[28px] md:min-h-[26px] md:min-w-[26px] flex items-center justify-center rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-700/70 md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100 transition-opacity"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setMenuTargetId(isMenuOpen ? null : node.id);
                }}
                aria-label={`${node.name} の操作メニュー`}
                className="min-h-[32px] min-w-[30px] md:min-h-[26px] md:min-w-[26px] flex items-center justify-center rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-700/70 md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100 transition-opacity"
              >
                <MoreHorizontal className="w-4 h-4" />
              </button>
            </div>
          )}

          {isMenuOpen && (
            <div
              className="absolute right-1 top-full z-30 mt-1 w-52 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161c26] p-1 shadow-xl"
              role="menu"
            >
              {isFolder && (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => startCreateFile(node.path)}
                    className="w-full flex items-center gap-2 px-2.5 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg min-h-[36px]"
                  >
                    <FilePlus2 className="w-3.5 h-3.5" />
                    ここに新規ファイル
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => startCreateFolder(node.path)}
                    className="w-full flex items-center gap-2 px-2.5 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg min-h-[36px]"
                  >
                    <FolderPlus className="w-3.5 h-3.5" />
                    ここに新規フォルダ
                  </button>
                </>
              )}
              <button
                type="button"
                role="menuitem"
                onClick={() => startRename(node.entry)}
                className="w-full flex items-center gap-2 px-2.5 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg min-h-[36px]"
              >
                <Pencil className="w-3.5 h-3.5" />
                名前を変更
              </button>
              {!isFolder && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuTargetId(null);
                    onOpenChangeFormatModal(node.entry);
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg min-h-[36px]"
                >
                  <FileCode2 className="w-3.5 h-3.5" />
                  形式・言語を変更...
                </button>
              )}
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMoveTarget(node.entry);
                  setMoveDestFolder('');
                  setMenuTargetId(null);
                }}
                className="w-full flex items-center gap-2 px-2.5 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg min-h-[36px]"
              >
                <FolderInput className="w-3.5 h-3.5" />
                別のフォルダへ移動...
              </button>
              {!isFolder && (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onDuplicateFile(node.id);
                      setMenuTargetId(null);
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg min-h-[36px]"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    ファイルを複製
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onDownloadFile(node.id);
                      setMenuTargetId(null);
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg min-h-[36px]"
                  >
                    <Download className="w-3.5 h-3.5" />
                    ファイルを保存
                  </button>
                </>
              )}
              <div className="my-1 border-t border-slate-200 dark:border-slate-800" />
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setDeleteTarget(node.entry);
                  setMenuTargetId(null);
                }}
                className="w-full flex items-center gap-2 px-2.5 py-2 text-xs text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-lg min-h-[36px]"
              >
                <Trash2 className="w-3.5 h-3.5" />
                削除
              </button>
            </div>
          )}
        </div>

        {isFolder && expanded && node.children.length > 0 && (
          <div>{node.children.map((child) => renderNode(child, depth + 1))}</div>
        )}
      </div>
    );
  };

  return (
    <aside
      aria-label="エクスプローラー"
      className="flex flex-col h-full w-full bg-slate-50 dark:bg-[#11161f] border-r border-slate-200 dark:border-slate-800/90 select-none"
      onClick={() => {
        if (menuTargetId) setMenuTargetId(null);
      }}
    >
      {/* Toolbar */}
      <div className="flex items-center justify-between gap-2 px-3 py-2.5 border-b border-slate-200 dark:border-slate-800/80">
        <span className="text-xs font-semibold tracking-tight text-slate-700 dark:text-slate-200 whitespace-nowrap truncate">
          エクスプローラー
        </span>
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            title="ファイル / ZIP を読み込む"
            aria-label="端末からファイルを読み込む"
            className="min-h-[34px] min-w-[34px] md:min-h-[28px] md:min-w-[28px] flex items-center justify-center rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors"
          >
            <Upload className="w-4 h-4" />
          </button>
          {entries.length > 0 && (
            <button
              type="button"
              onClick={onExportZip}
              title="プロジェクトを ZIP で保存"
              aria-label="プロジェクトをZIPでダウンロード"
              className="min-h-[34px] min-w-[34px] md:min-h-[28px] md:min-w-[28px] flex items-center justify-center rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors"
            >
              <Download className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Prominent Quick Add Actions */}
      <div className="grid grid-cols-2 gap-1.5 px-2.5 pt-2">
        <button
          type="button"
          onClick={() => startCreateFile('')}
          aria-label="新しいファイルを作成"
          className="flex items-center justify-center gap-1.5 min-h-[36px] md:min-h-[32px] px-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 transition-colors whitespace-nowrap"
        >
          <FilePlus2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>新規ファイル</span>
        </button>
        <button
          type="button"
          onClick={() => startCreateFolder('')}
          aria-label="新しいフォルダを作成"
          className="flex items-center justify-center gap-1.5 min-h-[36px] md:min-h-[32px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0d1117] text-slate-700 dark:text-slate-200 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
        >
          <FolderPlus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>新規フォルダ</span>
        </button>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            void onImportFiles(e.target.files);
            e.target.value = '';
          }
        }}
      />

      {/* Search Filter */}
      <div className="px-2.5 py-2 border-b border-slate-200/70 dark:border-slate-800/60">
        <div className="relative flex items-center">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" aria-hidden="true" />
          <input
            type="search"
            value={filterQuery}
            onChange={(e) => setFilterQuery(e.target.value)}
            placeholder="ファイル名で絞り込み..."
            aria-label="ファイル名で絞り込み"
            className="w-full pl-8 pr-7 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#0d1117] text-slate-800 dark:text-slate-200 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none min-h-[36px] md:min-h-[32px]"
          />
          {filterQuery && (
            <button
              type="button"
              onClick={() => setFilterQuery('')}
              aria-label="絞り込みをクリア"
              className="absolute right-1.5 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Inline Folder Create Form */}
      {creatingFolderParent !== null && (
        <form
          onSubmit={submitCreateFolder}
          className="mx-2.5 mt-2 p-2.5 rounded-xl border border-blue-500/40 bg-blue-50/70 dark:bg-blue-950/20"
        >
          <div className="text-[11px] font-medium text-blue-700 dark:text-blue-300 mb-1.5">
            新規フォルダ
            {creatingFolderParent ? ` (${creatingFolderParent}/)` : ' (ルート)'}
          </div>
          <input
            type="text"
            autoFocus
            value={newNameInput}
            onChange={(e) => {
              setNewNameInput(e.target.value);
              setCreateError(null);
            }}
            placeholder="例: components"
            aria-label="新しいフォルダ名"
            className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0d1117] text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none min-h-[36px]"
          />
          {createError && (
            <p className="mt-1.5 text-[11px] text-red-600 dark:text-red-400">{createError}</p>
          )}
          <div className="mt-2 flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setCreatingFolderParent(null)}
              className="px-2.5 py-1 text-xs rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 min-h-[32px]"
            >
              キャンセル
            </button>
            <button
              type="submit"
              className="px-3 py-1 text-xs font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700 min-h-[32px]"
            >
              作成
            </button>
          </div>
        </form>
      )}

      {renameError && (
        <div className="mx-2.5 mt-2 px-2.5 py-1.5 rounded-lg bg-red-500/10 border border-red-500/30 text-[11px] text-red-600 dark:text-red-400">
          {renameError}
        </div>
      )}

      {/* Tree Scroll Area (supports root drop) */}
      <div
        className={`flex-1 overflow-y-auto px-2 py-2 ${
          dragOverFolder === '' ? 'bg-blue-500/10' : ''
        }`}
        onDragOver={(e) => {
          e.preventDefault();
          if (dragOverFolder !== '') setDragOverFolder('');
        }}
        onDragLeave={() => {
          if (dragOverFolder === '') setDragOverFolder(null);
        }}
        onDrop={(e) => handleDropOnFolder(e, '')}
      >
        {tree.length === 0 ? (
          <div className="px-3 py-8 text-center">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {filterQuery
                ? '一致するファイルが見つかりません'
                : 'ファイルはまだありません'}
            </p>
            {!filterQuery && (
              <div className="mt-3 flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => startCreateFile('')}
                  className="w-full min-h-[40px] rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 transition-colors"
                >
                  最初のファイルを作成
                </button>
                <button
                  type="button"
                  onClick={() => void onOpenLocalFolder()}
                  className="w-full min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  ローカルから開く
                </button>
              </div>
            )}
          </div>
        ) : (
          <div role="tree" aria-label="プロジェクトファイル">
            {tree.map((node) => renderNode(node, 0))}
          </div>
        )}
      </div>

      {/* Document Symbol Outline */}
      {symbols.length > 0 && (
        <div className="border-t border-slate-200 dark:border-slate-800/80 max-h-48 flex flex-col shrink-0">
          <button
            type="button"
            onClick={() => setOutlineOpen((o) => !o)}
            className="flex items-center justify-between px-3 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/60 min-h-[36px]"
          >
            <span className="flex items-center gap-1.5">
              <ListTree className="w-3.5 h-3.5" aria-hidden="true" />
              アウトライン ({symbols.length})
            </span>
            {outlineOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
          </button>
          {outlineOpen && (
            <div className="overflow-y-auto px-2 pb-2 space-y-0.5">
              {symbols.map((sym, idx) => (
                <button
                  key={`${sym.name}-${sym.line}-${idx}`}
                  type="button"
                  onClick={() => onJumpToLine(sym.line)}
                  className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-md text-left text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 min-h-[32px]"
                >
                  <span className="truncate font-mono">{sym.name}</span>
                  <span className="text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
                    L{sym.line}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Move Modal (Touch-friendly alternative to drag & drop) */}
      {moveTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="move-dialog-title"
        >
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131820] p-5 shadow-2xl">
            <h3 id="move-dialog-title" className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              「{getBaseName(moveTarget.path)}」の移動先を選択
            </h3>
            <div className="mt-3 max-h-56 overflow-y-auto space-y-1">
              <button
                type="button"
                onClick={() => setMoveDestFolder('')}
                className={`w-full text-left px-3 py-2.5 rounded-lg text-xs font-mono min-h-[40px] ${
                  moveDestFolder === ''
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                }`}
              >
                / (ルートフォルダ)
              </button>
              {allFolders
                .filter((f) => f !== moveTarget.path && !f.startsWith(`${moveTarget.path}/`))
                .map((folder) => (
                  <button
                    key={folder}
                    type="button"
                    onClick={() => setMoveDestFolder(folder)}
                    className={`w-full text-left px-3 py-2.5 rounded-lg text-xs font-mono min-h-[40px] ${
                      moveDestFolder === folder
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    /{folder}
                  </button>
                ))}
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setMoveTarget(null)}
                className="px-4 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 min-h-[40px]"
              >
                キャンセル
              </button>
              <button
                type="button"
                onClick={() => {
                  const base = getBaseName(moveTarget.path);
                  const nextPath = moveDestFolder ? `${moveDestFolder}/${base}` : base;
                  onRenameOrMove(moveTarget.id, nextPath);
                  setMoveTarget(null);
                }}
                className="px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 min-h-[40px]"
              >
                ここへ移動
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-dialog-title"
        >
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131820] p-5 shadow-2xl">
            <h3 id="delete-dialog-title" className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              削除の確認
            </h3>
            <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
              「<span className="font-mono font-medium">{deleteTarget.path}</span>」を削除しますか？
              {deleteTarget.type === 'folder' && ' フォルダ内のすべてのファイルも削除されます。'}
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 min-h-[40px]"
              >
                キャンセル
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteEntry(deleteTarget.id);
                  setDeleteTarget(null);
                }}
                className="px-4 py-2 text-xs font-medium rounded-lg bg-red-600 text-white hover:bg-red-700 min-h-[40px]"
              >
                削除する
              </button>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
};
