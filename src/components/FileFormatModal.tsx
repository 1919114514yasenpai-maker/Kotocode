import React, { useEffect, useMemo, useState } from 'react';
import { FileCode2, Folder, Search, X } from 'lucide-react';
import {
  FILE_FORMAT_CATEGORIES,
  FILE_FORMAT_OPTIONS,
  applyFormatExtension,
  detectLanguage,
  joinPath,
  replaceFileExtension,
  type EditorLanguage,
  type FileFormatCategory,
  type VfsEntry,
} from '../core/vfs';

interface FormatPickerProps {
  selectedFormat: EditorLanguage;
  onSelect: (format: EditorLanguage) => void;
  ariaLabel: string;
}

const FormatPicker: React.FC<FormatPickerProps> = ({ selectedFormat, onSelect, ariaLabel }) => {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'all' | FileFormatCategory>('all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return FILE_FORMAT_OPTIONS.filter((opt) => {
      if (!q && category !== 'all' && opt.category !== category) return false;
      if (!q) return true;
      return (
        opt.label.toLowerCase().includes(q) ||
        opt.ext.toLowerCase().includes(q) ||
        opt.id.toLowerCase().includes(q) ||
        (opt.aliases?.some((a) => a.toLowerCase().includes(q)) ?? false) ||
        (opt.specialFileNames?.some((s) => s.toLowerCase().includes(q)) ?? false)
      );
    });
  }, [query, category]);

  return (
    <div className="space-y-2.5">
      <div className="relative">
        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="言語名・拡張子で検索 (例: C++, Python, .go, docker)"
          aria-label="言語や拡張子を検索"
          className="w-full min-h-[38px] pl-9 pr-3 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0d1117] text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
        />
      </div>

      <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
        {FILE_FORMAT_CATEGORIES.map((cat) => {
          const active = category === cat.id && !query.trim();
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => {
                setCategory(cat.id);
                setQuery('');
              }}
              className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                active
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {cat.label}
            </button>
          );
        })}
      </div>

      {filtered.length === 0 ? (
        <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
          一致する言語が見つかりません
        </div>
      ) : (
        <div
          className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-[228px] overflow-y-auto pr-1"
          role="radiogroup"
          aria-label={ariaLabel}
        >
          {filtered.map((opt) => {
            const active = selectedFormat === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => onSelect(opt.id)}
                className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-left text-xs transition-colors min-h-[40px] ${
                  active
                    ? 'border-blue-500 bg-blue-600/12 text-blue-600 dark:text-blue-400 font-semibold'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0d1117] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <span className="truncate">{opt.label}</span>
                <span className="font-mono text-[11px] text-slate-400 shrink-0">{opt.ext}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

interface CreateFileModalProps {
  open: boolean;
  initialParentPath?: string;
  folders: string[];
  onClose: () => void;
  onCreateFile: (
    fullPath: string,
    format: EditorLanguage,
  ) => { entry?: VfsEntry; error?: string };
}

export const CreateFileModal: React.FC<CreateFileModalProps> = ({
  open,
  initialParentPath = '',
  folders,
  onClose,
  onCreateFile,
}) => {
  const [nameInput, setNameInput] = useState('');
  const [parentPath, setParentPath] = useState(initialParentPath);
  const [selectedFormat, setSelectedFormat] = useState<EditorLanguage>('typescript');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setNameInput('');
      setParentPath(initialParentPath);
      setSelectedFormat('typescript');
      setError(null);
    }
  }, [open, initialParentPath]);

  if (!open) return null;

  const previewFileName = nameInput.trim()
    ? applyFormatExtension(nameInput.trim(), selectedFormat)
    : `untitled${FILE_FORMAT_OPTIONS.find((f) => f.id === selectedFormat)?.ext || '.ts'}`;
  const previewFullPath = parentPath ? joinPath(parentPath, previewFileName) : previewFileName;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameInput.trim()) {
      setError('ファイル名を入力してください');
      return;
    }
    const finalName = applyFormatExtension(nameInput.trim(), selectedFormat);
    const fullPath = parentPath ? joinPath(parentPath, finalName) : finalName;
    const res = onCreateFile(fullPath, selectedFormat);
    if (res.error) {
      setError(res.error);
      return;
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-file-modal-title"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131820] shadow-2xl overflow-hidden flex flex-col max-h-[92dvh]"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <FileCode2 className="w-4 h-4 text-blue-500" aria-hidden="true" />
            <h2 id="create-file-modal-title" className="text-base font-semibold text-slate-900 dark:text-slate-100">
              新しいファイルを作成
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="閉じる"
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          {folders.length > 0 && (
            <div>
              <label
                htmlFor="create-file-folder"
                className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                <Folder className="w-3.5 h-3.5" aria-hidden="true" />
                作成先フォルダ
              </label>
              <select
                id="create-file-folder"
                value={parentPath}
                onChange={(e) => setParentPath(e.target.value)}
                className="w-full min-h-[40px] px-3 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0d1117] text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
              >
                <option value="">/ (ルート)</option>
                {folders.map((folder) => (
                  <option key={folder} value={folder}>
                    /{folder}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label
              htmlFor="create-file-name-input"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              ファイル名（拡張子を省略すると選択した形式の拡張子が自動付与されます）
            </label>
            <input
              id="create-file-name-input"
              type="text"
              autoFocus
              value={nameInput}
              onChange={(e) => {
                const val = e.target.value;
                setNameInput(val);
                setError(null);
                const base = val.split('/').pop() || '';
                const guessed = detectLanguage(base);
                const dotIdx = base.lastIndexOf('.');
                if ((dotIdx > 0 && dotIdx < base.length - 1) || guessed !== 'plaintext') {
                  if (guessed !== 'plaintext' || base.toLowerCase().endsWith('.txt')) {
                    setSelectedFormat(guessed);
                  }
                }
              }}
              placeholder="例: main または src/main.cpp"
              className="w-full min-h-[44px] px-3 py-2 text-sm font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0d1117] text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div>
            <div className="flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
              <span>ファイル形式を選択</span>
              <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">
                {FILE_FORMAT_OPTIONS.length} 言語対応
              </span>
            </div>
            <FormatPicker
              selectedFormat={selectedFormat}
              onSelect={setSelectedFormat}
              ariaLabel="ファイル形式"
            />
          </div>

          <div className="rounded-xl bg-slate-50 dark:bg-[#0d1117] border border-slate-200 dark:border-slate-800 px-3 py-2 flex items-center justify-between gap-2 text-xs">
            <span className="text-slate-500 dark:text-slate-400 shrink-0">作成パス:</span>
            <span className="font-mono font-medium text-slate-900 dark:text-slate-100 truncate">
              {previewFullPath}
            </span>
          </div>

          {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2 bg-slate-50/60 dark:bg-[#11161f]">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300"
          >
            キャンセル
          </button>
          <button
            type="submit"
            className="min-h-[40px] px-5 rounded-xl bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 transition-colors"
          >
            ファイルを作成
          </button>
        </div>
      </form>
    </div>
  );
};

interface ChangeFormatModalProps {
  entry: VfsEntry | null;
  onClose: () => void;
  onConfirm: (
    fileId: string,
    format: EditorLanguage,
    alsoRenameExtension: boolean,
  ) => { error?: string };
}

export const ChangeFormatModal: React.FC<ChangeFormatModalProps> = ({
  entry,
  onClose,
  onConfirm,
}) => {
  const currentLang = entry ? detectLanguage(entry.path, entry.languageOverride) : 'typescript';
  const [selectedFormat, setSelectedFormat] = useState<EditorLanguage>(currentLang);
  const [renameExtension, setRenameExtension] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (entry) {
      setSelectedFormat(detectLanguage(entry.path, entry.languageOverride));
      setRenameExtension(true);
      setError(null);
    }
  }, [entry]);

  if (!entry) return null;

  const previewPath = renameExtension
    ? replaceFileExtension(entry.path, selectedFormat)
    : entry.path;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = onConfirm(entry.id, selectedFormat, renameExtension);
    if (res.error) {
      setError(res.error);
      return;
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="change-format-modal-title"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131820] shadow-2xl overflow-hidden flex flex-col max-h-[92dvh]"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2 min-w-0">
            <FileCode2 className="w-4 h-4 text-blue-500 shrink-0" aria-hidden="true" />
            <h2 id="change-format-modal-title" className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
              ファイル形式・言語モードを変更
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="閉じる"
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          <div className="text-xs text-slate-600 dark:text-slate-400">
            対象ファイル: <span className="font-mono font-medium text-slate-900 dark:text-slate-100">{entry.path}</span>
          </div>

          <FormatPicker
            selectedFormat={selectedFormat}
            onSelect={(fmt) => {
              setSelectedFormat(fmt);
              setError(null);
            }}
            ariaLabel="言語モード"
          />

          <label className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={renameExtension}
              onChange={(e) => {
                setRenameExtension(e.target.checked);
                setError(null);
              }}
              className="rounded border-slate-300 dark:border-slate-700"
            />
            <span>ファイル名の拡張子も変更する ({previewPath})</span>
          </label>

          {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2 bg-slate-50/60 dark:bg-[#11161f]">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300"
          >
            キャンセル
          </button>
          <button
            type="submit"
            className="min-h-[40px] px-5 rounded-xl bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 transition-colors"
          >
            形式を適用
          </button>
        </div>
      </form>
    </div>
  );
};
