import React, { useMemo, useState } from 'react';
import { FilePlus2, Search, SunMoon, UploadCloud, Users, X } from 'lucide-react';
import type { VfsEntry } from '../core/vfs';
import { FileTypeIcon } from './FileTypeIcon';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  entries: VfsEntry[];
  onSelectFile: (entry: VfsEntry) => void;
  onNewFile: () => void;
  onOpenCollab: () => void;
  onOpenGitHub: () => void;
  onToggleTheme: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onClose,
  entries,
  onSelectFile,
  onNewFile,
  onOpenCollab,
  onOpenGitHub,
  onToggleTheme,
}) => {
  const [query, setQuery] = useState('');

  const fileEntries = useMemo(() => {
    const q = query.trim().toLowerCase();
    const files = entries.filter((e) => e.type === 'file');
    if (!q) return files.slice(0, 20);
    return files.filter((f) => f.path.toLowerCase().includes(q)).slice(0, 20);
  }, [entries, query]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 backdrop-blur-xs pt-[12vh] p-4"
      role="dialog"
      aria-modal="true"
      aria-label="コマンドパレット"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131820] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-slate-200 dark:border-slate-800">
          <Search className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
              if (e.key === 'Enter' && fileEntries.length > 0) {
                onSelectFile(fileEntries[0]);
                setQuery('');
                onClose();
              }
            }}
            placeholder="ファイルを開く・コマンドを実行..."
            aria-label="ファイルやコマンドを検索"
            className="flex-1 bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="コマンドパレットを閉じる"
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto p-2 space-y-1">
          {fileEntries.length > 0 && (
            <div className="px-2 py-1 text-[11px] font-medium text-slate-400">
              ファイル
            </div>
          )}
          {fileEntries.map((entry) => (
            <button
              key={entry.id}
              type="button"
              onClick={() => {
                onSelectFile(entry);
                setQuery('');
                onClose();
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-left text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 min-h-[40px]"
            >
              <FileTypeIcon path={entry.path} type="file" />
              <span className="font-mono truncate">{entry.path}</span>
            </button>
          ))}

          <div className="px-2 pt-2 pb-1 text-[11px] font-medium text-slate-400">
            アクション
          </div>
          <button
            type="button"
            onClick={() => {
              onNewFile();
              onClose();
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-left text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 min-h-[40px]"
          >
            <FilePlus2 className="w-4 h-4 text-blue-500" />
            新しいファイルを作成
          </button>
          <button
            type="button"
            onClick={() => {
              onOpenCollab();
              onClose();
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-left text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 min-h-[40px]"
          >
            <Users className="w-4 h-4 text-emerald-500" />
            P2P 共同編集ルームを開く
          </button>
          <button
            type="button"
            onClick={() => {
              onOpenGitHub();
              onClose();
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-left text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 min-h-[40px]"
          >
            <UploadCloud className="w-4 h-4 text-slate-500" />
            GitHub リポジトリへ Push
          </button>
          <button
            type="button"
            onClick={() => {
              onToggleTheme();
              onClose();
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-left text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 min-h-[40px]"
          >
            <SunMoon className="w-4 h-4 text-amber-500" />
            ライト / ダークテーマを切り替え
          </button>
        </div>
      </div>
    </div>
  );
};
