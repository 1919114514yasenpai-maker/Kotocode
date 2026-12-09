import * as Y from 'yjs';
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';
import {
  computeMovedPaths,
  getParentPath,
  joinPath,
  normalizePath,
  replaceFileExtension,
  validatePathName,
  type EditorLanguage,
  type EntryType,
  type VfsEntry,
} from './vfs';
import { generateId, YjsWebRTCProvider, type P2PStatusSnapshot } from './p2pProvider';

export interface WorkspaceFileSnapshot {
  id: string;
  path: string;
  content: string;
}

export class WorkspaceController {
  public readonly doc: Y.Doc;
  public readonly vfsMap: Y.Map<VfsEntry>;
  public readonly contentsMap: Y.Map<Y.Text>;
  public readonly provider: YjsWebRTCProvider;
  private vfsListeners = new Set<(entries: VfsEntry[]) => void>();
  private cachedEntries: VfsEntry[] = [];

  constructor(workspaceKey = 'kotocode-default', userName = 'User') {
    this.doc = new Y.Doc();
    this.vfsMap = this.doc.getMap<VfsEntry>('vfs');
    this.contentsMap = this.doc.getMap<Y.Text>('contents');
    this.provider = new YjsWebRTCProvider(this.doc, workspaceKey, userName);

    this.vfsMap.observe(() => {
      this.refreshEntries();
    });
    this.refreshEntries();
  }

  private refreshEntries(): void {
    const list: VfsEntry[] = [];
    for (const val of this.vfsMap.values()) {
      if (val && typeof val.id === 'string' && typeof val.path === 'string') {
        list.push(val);
      }
    }
    list.sort((a, b) => a.path.localeCompare(b.path));
    this.cachedEntries = list;
    for (const cb of this.vfsListeners) {
      cb(list);
    }
  }

  public getEntries(): VfsEntry[] {
    return this.cachedEntries;
  }

  public subscribeEntries(cb: (entries: VfsEntry[]) => void): () => void {
    this.vfsListeners.add(cb);
    cb(this.cachedEntries);
    return () => {
      this.vfsListeners.delete(cb);
    };
  }

  public subscribeP2P(cb: (status: P2PStatusSnapshot) => void): () => void {
    return this.provider.subscribe(cb);
  }

  public getEntryById(id: string): VfsEntry | undefined {
    return this.vfsMap.get(id);
  }

  public getEntryByPath(path: string): VfsEntry | undefined {
    const norm = normalizePath(path);
    return this.cachedEntries.find((e) => e.path === norm);
  }

  public getFileYText(fileId: string): Y.Text {
    let yText = this.contentsMap.get(fileId);
    if (!yText) {
      yText = new Y.Text();
      this.contentsMap.set(fileId, yText);
    }
    return yText;
  }

  public getFileContent(fileId: string): string {
    const yText = this.contentsMap.get(fileId);
    return yText ? yText.toString() : '';
  }

  public getAllFileSnapshots(): WorkspaceFileSnapshot[] {
    const out: WorkspaceFileSnapshot[] = [];
    for (const entry of this.cachedEntries) {
      if (entry.type === 'file') {
        out.push({
          id: entry.id,
          path: entry.path,
          content: this.getFileContent(entry.id),
        });
      }
    }
    return out;
  }

  public createEntry(
    rawPath: string,
    type: EntryType,
    initialContent = '',
    languageOverride?: EditorLanguage,
  ): { entry?: VfsEntry; error?: string } {
    const check = validatePathName(rawPath);
    if (!check.valid) {
      return { error: check.error };
    }

    const norm = check.normalized;
    const existing = this.getEntryByPath(norm);
    if (existing) {
      return { error: `既に存在します: ${norm}` };
    }

    const now = Date.now();
    const id = generateId();
    const entry: VfsEntry = {
      id,
      path: norm,
      type,
      ...(languageOverride ? { languageOverride } : {}),
      createdAt: now,
      updatedAt: now,
    };

    this.doc.transact(() => {
      // Ensure explicit parent folders exist
      const parts = norm.split('/');
      for (let i = 1; i < parts.length; i++) {
        const folderPath = parts.slice(0, i).join('/');
        if (!this.getEntryByPath(folderPath)) {
          const folderId = generateId();
          this.vfsMap.set(folderId, {
            id: folderId,
            path: folderPath,
            type: 'folder',
            createdAt: now,
            updatedAt: now,
          });
        }
      }

      this.vfsMap.set(id, entry);
      if (type === 'file') {
        const yText = new Y.Text();
        if (initialContent) {
          yText.insert(0, initialContent);
        }
        this.contentsMap.set(id, yText);
      }
    });

    return { entry };
  }

  public updateFileContent(fileId: string, nextText: string): void {
    const entry = this.vfsMap.get(fileId);
    if (!entry || entry.type !== 'file') return;

    this.doc.transact(() => {
      const yText = this.getFileYText(fileId);
      const current = yText.toString();
      if (current !== nextText) {
        yText.delete(0, current.length);
        yText.insert(0, nextText);
      }
      this.vfsMap.set(fileId, {
        ...entry,
        updatedAt: Date.now(),
      });
    });
  }

  public upsertFileByPath(rawPath: string, content: string): { entry?: VfsEntry; error?: string } {
    const norm = normalizePath(rawPath);
    const existing = this.getEntryByPath(norm);
    if (existing) {
      if (existing.type === 'folder') {
        return { error: `同名のフォルダが存在します: ${norm}` };
      }
      this.updateFileContent(existing.id, content);
      return { entry: existing };
    }
    return this.createEntry(norm, 'file', content);
  }

  public renameOrMove(targetId: string, nextPathRaw: string): { error?: string } {
    const res = computeMovedPaths(this.cachedEntries, targetId, nextPathRaw);
    if (res.error) return { error: res.error };
    if (res.updates.length === 0) return {};

    const now = Date.now();
    this.doc.transact(() => {
      for (const u of res.updates) {
        const prev = this.vfsMap.get(u.id);
        if (prev) {
          this.vfsMap.set(u.id, {
            ...prev,
            path: u.nextPath,
            updatedAt: now,
          });
        }
      }
    });
    return {};
  }

  public updateFileFormat(
    targetId: string,
    format: EditorLanguage,
    alsoRenameExtension: boolean,
  ): { error?: string } {
    const entry = this.vfsMap.get(targetId);
    if (!entry || entry.type !== 'file') {
      return { error: 'ファイルが見つかりません' };
    }

    if (alsoRenameExtension) {
      const nextPath = replaceFileExtension(entry.path, format);
      if (nextPath !== entry.path) {
        const collision = this.cachedEntries.find(
          (e) => e.id !== targetId && e.path === nextPath,
        );
        if (collision) {
          return { error: `同じ名前のファイルが既に存在します: ${nextPath}` };
        }
        this.vfsMap.set(targetId, {
          ...entry,
          path: nextPath,
          languageOverride: format,
          updatedAt: Date.now(),
        });
        return {};
      }
    }

    this.vfsMap.set(targetId, {
      ...entry,
      languageOverride: format,
      updatedAt: Date.now(),
    });
    return {};
  }

  public duplicateFile(fileId: string): { entry?: VfsEntry; error?: string } {
    const target = this.vfsMap.get(fileId);
    if (!target || target.type !== 'file') {
      return { error: '複製できるファイルが見つかりません' };
    }
    const parent = getParentPath(target.path);
    const base = target.path.slice(parent ? parent.length + 1 : 0);
    const dotIdx = base.lastIndexOf('.');
    const stem = dotIdx > 0 ? base.slice(0, dotIdx) : base;
    const ext = dotIdx > 0 ? base.slice(dotIdx) : '';

    let counter = 1;
    let candidate = joinPath(parent, `${stem}-copy${ext}`);
    while (this.getEntryByPath(candidate)) {
      counter += 1;
      candidate = joinPath(parent, `${stem}-copy-${counter}${ext}`);
    }
    return this.createEntry(candidate, 'file', this.getFileContent(fileId));
  }

  public deleteEntry(targetId: string): void {
    const target = this.vfsMap.get(targetId);
    if (!target) return;

    this.doc.transact(() => {
      if (target.type === 'folder') {
        const prefix = `${target.path}/`;
        for (const entry of this.cachedEntries) {
          if (entry.id === targetId || entry.path.startsWith(prefix)) {
            this.vfsMap.delete(entry.id);
            this.contentsMap.delete(entry.id);
          }
        }
      } else {
        this.vfsMap.delete(targetId);
        this.contentsMap.delete(targetId);
      }
    });
  }

  public clearWorkspace(): void {
    this.doc.transact(() => {
      for (const key of Array.from(this.vfsMap.keys())) {
        this.vfsMap.delete(key);
      }
      for (const key of Array.from(this.contentsMap.keys())) {
        this.contentsMap.delete(key);
      }
    });
  }

  public importFilesBatch(files: Array<{ path: string; content: string }>): number {
    let count = 0;
    this.doc.transact(() => {
      for (const item of files) {
        const res = this.upsertFileByPath(item.path, item.content);
        if (res.entry) count += 1;
      }
    });
    return count;
  }

  public exportWorkspaceAsZip(): Uint8Array {
    const filesObj: Record<string, Uint8Array> = {};
    for (const snap of this.getAllFileSnapshots()) {
      filesObj[snap.path] = strToU8(snap.content);
    }
    return zipSync(filesObj, { level: 6 });
  }

  public importZipBuffer(buffer: Uint8Array, baseFolder = ''): number {
    const extracted = unzipSync(buffer);
    const batch: Array<{ path: string; content: string }> = [];
    for (const [name, bytes] of Object.entries(extracted)) {
      if (name.endsWith('/')) continue;
      if (name.startsWith('__MACOSX/') || name.includes('/.DS_Store')) continue;
      // Skip large binary files safely
      if (bytes.byteLength > 2 * 1024 * 1024) continue;
      const targetPath = baseFolder ? joinPath(baseFolder, name) : normalizePath(name);
      if (!targetPath) continue;
      batch.push({
        path: targetPath,
        content: strFromU8(bytes),
      });
    }
    return this.importFilesBatch(batch);
  }

  public destroy(): void {
    this.provider.destroy();
    this.doc.destroy();
    this.vfsListeners.clear();
  }
}
