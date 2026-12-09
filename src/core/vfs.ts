export type EntryType = 'file' | 'folder';

export type FileFormatCategory = 'systems' | 'web' | 'script' | 'config';

export type EditorLanguage =
  | 'typescript'
  | 'tsx'
  | 'javascript'
  | 'jsx'
  | 'html'
  | 'vue'
  | 'css'
  | 'scss'
  | 'sass'
  | 'less'
  | 'stylus'
  | 'pug'
  | 'json'
  | 'markdown'
  | 'xml'
  | 'c'
  | 'cpp'
  | 'csharp'
  | 'rust'
  | 'go'
  | 'java'
  | 'kotlin'
  | 'swift'
  | 'dart'
  | 'scala'
  | 'objectivec'
  | 'd'
  | 'pascal'
  | 'fortran'
  | 'wast'
  | 'shader'
  | 'python'
  | 'php'
  | 'ruby'
  | 'crystal'
  | 'perl'
  | 'lua'
  | 'r'
  | 'julia'
  | 'haskell'
  | 'ocaml'
  | 'fsharp'
  | 'clojure'
  | 'erlang'
  | 'scheme'
  | 'groovy'
  | 'coffeescript'
  | 'vb'
  | 'sql'
  | 'shell'
  | 'powershell'
  | 'dockerfile'
  | 'cmake'
  | 'yaml'
  | 'toml'
  | 'ini'
  | 'protobuf'
  | 'nginx'
  | 'verilog'
  | 'vhdl'
  | 'diff'
  | 'latex'
  | 'plaintext';

export interface VfsEntry {
  id: string;
  path: string;
  type: EntryType;
  languageOverride?: EditorLanguage;
  createdAt: number;
  updatedAt: number;
}

export interface TreeNode {
  id: string;
  name: string;
  path: string;
  type: EntryType;
  children: TreeNode[];
  entry: VfsEntry;
}

export interface FileFormatOption {
  id: EditorLanguage;
  label: string;
  ext: string;
  shortLabel: string;
  category: FileFormatCategory;
  aliases?: string[];
  specialFileNames?: string[];
}

export const FILE_FORMAT_CATEGORIES: Array<{ id: 'all' | FileFormatCategory; label: string }> = [
  { id: 'all', label: 'すべて' },
  { id: 'systems', label: 'C++ / システム' },
  { id: 'web', label: 'Web / UI' },
  { id: 'script', label: 'スクリプト / 関数型' },
  { id: 'config', label: 'シェル / DB / 設定' },
];

export const FILE_FORMAT_OPTIONS: FileFormatOption[] = [
  // Systems & Compiled
  { id: 'cpp', label: 'C++', ext: '.cpp', shortLabel: 'C++', category: 'systems', aliases: ['cplusplus', 'c++', 'hpp', 'cc', 'cxx', 'arduino'] },
  { id: 'c', label: 'C', ext: '.c', shortLabel: 'C', category: 'systems', aliases: ['clang', 'header', 'h'] },
  { id: 'csharp', label: 'C#', ext: '.cs', shortLabel: 'C#', category: 'systems', aliases: ['c#', 'dotnet', 'unity'] },
  { id: 'rust', label: 'Rust', ext: '.rs', shortLabel: 'RS', category: 'systems', aliases: ['cargo'] },
  { id: 'go', label: 'Go', ext: '.go', shortLabel: 'GO', category: 'systems', aliases: ['golang'] },
  { id: 'java', label: 'Java', ext: '.java', shortLabel: 'JAVA', category: 'systems', aliases: ['jvm'] },
  { id: 'kotlin', label: 'Kotlin', ext: '.kt', shortLabel: 'KT', category: 'systems', aliases: ['android', 'kts'] },
  { id: 'swift', label: 'Swift', ext: '.swift', shortLabel: 'SWIFT', category: 'systems', aliases: ['ios', 'macos'] },
  { id: 'dart', label: 'Dart', ext: '.dart', shortLabel: 'DART', category: 'systems', aliases: ['flutter'] },
  { id: 'scala', label: 'Scala', ext: '.scala', shortLabel: 'SCALA', category: 'systems' },
  { id: 'objectivec', label: 'Objective-C / C++', ext: '.mm', shortLabel: 'OBJC', category: 'systems', aliases: ['objc', 'objcpp'] },
  { id: 'd', label: 'D', ext: '.d', shortLabel: 'D', category: 'systems', aliases: ['dlang'] },
  { id: 'pascal', label: 'Pascal', ext: '.pas', shortLabel: 'PAS', category: 'systems', aliases: ['delphi'] },
  { id: 'fortran', label: 'Fortran', ext: '.f90', shortLabel: 'F90', category: 'systems' },
  { id: 'shader', label: 'GLSL / Shader', ext: '.glsl', shortLabel: 'GLSL', category: 'systems', aliases: ['hlsl', 'wgsl', 'frag', 'vert'] },
  { id: 'wast', label: 'WebAssembly (WAT)', ext: '.wat', shortLabel: 'WAT', category: 'systems', aliases: ['wasm', 'wast'] },

  // Web & UI
  { id: 'typescript', label: 'TypeScript', ext: '.ts', shortLabel: 'TS', category: 'web', aliases: ['ts'] },
  { id: 'tsx', label: 'TypeScript React', ext: '.tsx', shortLabel: 'TSX', category: 'web', aliases: ['react'] },
  { id: 'javascript', label: 'JavaScript', ext: '.js', shortLabel: 'JS', category: 'web', aliases: ['js', 'node', 'mjs', 'cjs'] },
  { id: 'jsx', label: 'JavaScript React', ext: '.jsx', shortLabel: 'JSX', category: 'web', aliases: ['react'] },
  { id: 'html', label: 'HTML', ext: '.html', shortLabel: 'HTML', category: 'web', aliases: ['svelte', 'astro'] },
  { id: 'vue', label: 'Vue', ext: '.vue', shortLabel: 'VUE', category: 'web', aliases: ['vuejs'] },
  { id: 'css', label: 'CSS', ext: '.css', shortLabel: 'CSS', category: 'web' },
  { id: 'scss', label: 'SCSS', ext: '.scss', shortLabel: 'SCSS', category: 'web' },
  { id: 'sass', label: 'Sass', ext: '.sass', shortLabel: 'SASS', category: 'web' },
  { id: 'less', label: 'Less', ext: '.less', shortLabel: 'LESS', category: 'web' },
  { id: 'stylus', label: 'Stylus', ext: '.styl', shortLabel: 'STYL', category: 'web' },
  { id: 'pug', label: 'Pug', ext: '.pug', shortLabel: 'PUG', category: 'web', aliases: ['jade'] },
  { id: 'xml', label: 'XML / SVG', ext: '.xml', shortLabel: 'XML', category: 'web', aliases: ['svg'] },

  // Scripting & Functional
  { id: 'python', label: 'Python', ext: '.py', shortLabel: 'PY', category: 'script', aliases: ['py'] },
  { id: 'php', label: 'PHP', ext: '.php', shortLabel: 'PHP', category: 'script' },
  { id: 'ruby', label: 'Ruby', ext: '.rb', shortLabel: 'RB', category: 'script', aliases: ['rails', 'erb'], specialFileNames: ['gemfile', 'rakefile', 'podfile', 'vagrantfile'] },
  { id: 'crystal', label: 'Crystal', ext: '.cr', shortLabel: 'CR', category: 'script' },
  { id: 'perl', label: 'Perl', ext: '.pl', shortLabel: 'PL', category: 'script' },
  { id: 'lua', label: 'Lua', ext: '.lua', shortLabel: 'LUA', category: 'script' },
  { id: 'r', label: 'R', ext: '.r', shortLabel: 'R', category: 'script', aliases: ['rlang'] },
  { id: 'julia', label: 'Julia', ext: '.jl', shortLabel: 'JL', category: 'script' },
  { id: 'haskell', label: 'Haskell', ext: '.hs', shortLabel: 'HS', category: 'script' },
  { id: 'ocaml', label: 'OCaml', ext: '.ml', shortLabel: 'ML', category: 'script' },
  { id: 'fsharp', label: 'F#', ext: '.fs', shortLabel: 'F#', category: 'script', aliases: ['f#'] },
  { id: 'clojure', label: 'Clojure', ext: '.clj', shortLabel: 'CLJ', category: 'script' },
  { id: 'erlang', label: 'Erlang', ext: '.erl', shortLabel: 'ERL', category: 'script' },
  { id: 'scheme', label: 'Scheme / Lisp', ext: '.scm', shortLabel: 'SCM', category: 'script', aliases: ['racket', 'lisp'] },
  { id: 'groovy', label: 'Groovy / Gradle', ext: '.groovy', shortLabel: 'GRV', category: 'script', aliases: ['gradle'] },
  { id: 'coffeescript', label: 'CoffeeScript', ext: '.coffee', shortLabel: 'COF', category: 'script' },
  { id: 'vb', label: 'Visual Basic', ext: '.vb', shortLabel: 'VB', category: 'script', aliases: ['vba', 'vbs'] },

  // Shell, DB, Config, Hardware & Docs
  { id: 'sql', label: 'SQL', ext: '.sql', shortLabel: 'SQL', category: 'config', aliases: ['postgres', 'mysql', 'sqlite'] },
  { id: 'shell', label: 'Shell / Bash', ext: '.sh', shortLabel: 'SH', category: 'config', aliases: ['bash', 'zsh', 'fish', 'makefile'], specialFileNames: ['makefile', 'gnumakefile'] },
  { id: 'powershell', label: 'PowerShell', ext: '.ps1', shortLabel: 'PS1', category: 'config', aliases: ['pwsh'] },
  { id: 'dockerfile', label: 'Dockerfile', ext: '.dockerfile', shortLabel: 'DCKR', category: 'config', aliases: ['docker', 'container'], specialFileNames: ['dockerfile'] },
  { id: 'cmake', label: 'CMake', ext: '.cmake', shortLabel: 'CMK', category: 'config', aliases: ['cmakelists'], specialFileNames: ['cmakelists.txt'] },
  { id: 'json', label: 'JSON', ext: '.json', shortLabel: 'JSON', category: 'config', aliases: ['jsonc'] },
  { id: 'yaml', label: 'YAML', ext: '.yml', shortLabel: 'YAML', category: 'config', aliases: ['yml'] },
  { id: 'toml', label: 'TOML', ext: '.toml', shortLabel: 'TOML', category: 'config', specialFileNames: ['cargo.toml', 'pyproject.toml'] },
  { id: 'ini', label: 'INI / .env / Config', ext: '.ini', shortLabel: 'INI', category: 'config', aliases: ['env', 'properties', 'gitignore', 'conf'], specialFileNames: ['.env', '.gitignore', '.dockerignore', '.editorconfig', '.npmrc'] },
  { id: 'protobuf', label: 'Protocol Buffers', ext: '.proto', shortLabel: 'PROTO', category: 'config', aliases: ['grpc'] },
  { id: 'nginx', label: 'Nginx Config', ext: '.conf', shortLabel: 'NGX', category: 'config', specialFileNames: ['nginx.conf'] },
  { id: 'markdown', label: 'Markdown', ext: '.md', shortLabel: 'MD', category: 'config', aliases: ['mdx'] },
  { id: 'latex', label: 'LaTeX / TeX', ext: '.tex', shortLabel: 'TEX', category: 'config', aliases: ['stex'] },
  { id: 'verilog', label: 'Verilog / SystemVerilog', ext: '.v', shortLabel: 'V', category: 'config', aliases: ['sv'] },
  { id: 'vhdl', label: 'VHDL', ext: '.vhd', shortLabel: 'VHDL', category: 'config' },
  { id: 'diff', label: 'Diff / Patch', ext: '.diff', shortLabel: 'DIFF', category: 'config', aliases: ['patch'] },
  { id: 'plaintext', label: 'Plain Text', ext: '.txt', shortLabel: 'TXT', category: 'config', aliases: ['text', 'log'] },
];

export function applyFormatExtension(rawName: string, format: EditorLanguage): string {
  const trimmed = rawName.trim();
  if (!trimmed) return '';
  const option = FILE_FORMAT_OPTIONS.find((f) => f.id === format);
  if (!option) return trimmed;
  const lastSlash = trimmed.lastIndexOf('/');
  const base = lastSlash === -1 ? trimmed : trimmed.slice(lastSlash + 1);
  const lowerBase = base.toLowerCase();
  if (option.specialFileNames?.includes(lowerBase)) {
    return trimmed;
  }
  // If user already typed an extension (and not just leading dot like .gitignore), keep as-is
  const dotIdx = base.lastIndexOf('.');
  if (dotIdx > 0) {
    return trimmed;
  }
  return `${trimmed}${option.ext}`;
}

export function replaceFileExtension(filePath: string, format: EditorLanguage): string {
  const norm = normalizePath(filePath);
  const option = FILE_FORMAT_OPTIONS.find((f) => f.id === format);
  if (!option || !norm) return norm;
  const lastSlash = norm.lastIndexOf('/');
  const dir = lastSlash === -1 ? '' : norm.slice(0, lastSlash);
  const base = lastSlash === -1 ? norm : norm.slice(lastSlash + 1);
  if (option.specialFileNames?.includes(base.toLowerCase())) {
    return norm;
  }
  const dotIdx = base.lastIndexOf('.');
  const stem = dotIdx > 0 ? base.slice(0, dotIdx) : base;
  const nextBase = `${stem}${option.ext}`;
  return dir ? `${dir}/${nextBase}` : nextBase;
}

export function normalizePath(rawPath: string): string {
  const cleaned = rawPath
    .replace(/\\/g, '/')
    .split('/')
    .map((seg) => seg.trim())
    .filter((seg) => seg.length > 0 && seg !== '.' && seg !== '..');
  return cleaned.join('/');
}

export function validatePathName(rawPath: string): { valid: boolean; error?: string; normalized: string } {
  const trimmed = rawPath.trim();
  if (!trimmed) {
    return { valid: false, error: '名前を入力してください', normalized: '' };
  }
  if (/[\0<>:"|?*]/.test(trimmed)) {
    return { valid: false, error: '使用できない文字が含まれています (< > : " | ? *)', normalized: '' };
  }
  const segments = trimmed.replace(/\\/g, '/').split('/').filter(Boolean);
  if (segments.some((s) => s === '.' || s === '..')) {
    return { valid: false, error: '無効なパスが含まれています ( . または .. )', normalized: '' };
  }
  const normalized = segments.map((s) => s.trim()).filter(Boolean).join('/');
  if (!normalized) {
    return { valid: false, error: '有効な名前を入力してください', normalized: '' };
  }
  return { valid: true, normalized };
}

export function getBaseName(filePath: string): string {
  const norm = normalizePath(filePath);
  const idx = norm.lastIndexOf('/');
  return idx === -1 ? norm : norm.slice(idx + 1);
}

export function getParentPath(filePath: string): string {
  const norm = normalizePath(filePath);
  const idx = norm.lastIndexOf('/');
  return idx === -1 ? '' : norm.slice(0, idx);
}

export function joinPath(parent: string, name: string): string {
  const p = normalizePath(parent);
  const n = normalizePath(name);
  if (!p) return n;
  if (!n) return p;
  return `${p}/${n}`;
}

export function detectLanguage(filePath: string, override?: EditorLanguage): EditorLanguage {
  if (override) return override;
  const lower = getBaseName(filePath).toLowerCase();

  // Exact / special filenames
  if (lower === 'dockerfile' || lower.startsWith('dockerfile.')) return 'dockerfile';
  if (lower === 'cmakelists.txt') return 'cmake';
  if (lower === 'makefile' || lower === 'gnumakefile') return 'shell';
  if (lower === 'nginx.conf') return 'nginx';
  if (lower === 'gemfile' || lower === 'rakefile' || lower === 'podfile' || lower === 'vagrantfile') return 'ruby';
  if (lower === 'go.mod' || lower === 'go.sum') return 'go';
  if (
    lower === '.env' ||
    lower.startsWith('.env.') ||
    lower === '.gitignore' ||
    lower === '.dockerignore' ||
    lower === '.editorconfig' ||
    lower === '.npmrc' ||
    lower === '.prettierrc'
  ) {
    return 'ini';
  }

  // Extension matching (ordered cleanly)
  if (lower.endsWith('.tsx')) return 'tsx';
  if (lower.endsWith('.ts') || lower.endsWith('.mts') || lower.endsWith('.cts')) return 'typescript';
  if (lower.endsWith('.jsx')) return 'jsx';
  if (lower.endsWith('.js') || lower.endsWith('.mjs') || lower.endsWith('.cjs')) return 'javascript';
  if (lower.endsWith('.vue')) return 'vue';
  if (lower.endsWith('.html') || lower.endsWith('.htm') || lower.endsWith('.svelte') || lower.endsWith('.astro')) return 'html';
  if (lower.endsWith('.css')) return 'css';
  if (lower.endsWith('.scss')) return 'scss';
  if (lower.endsWith('.sass')) return 'sass';
  if (lower.endsWith('.less')) return 'less';
  if (lower.endsWith('.styl')) return 'stylus';
  if (lower.endsWith('.pug') || lower.endsWith('.jade')) return 'pug';
  if (lower.endsWith('.json') || lower.endsWith('.jsonc') || lower.endsWith('.json5') || lower.endsWith('.webmanifest')) return 'json';
  if (lower.endsWith('.md') || lower.endsWith('.mdx') || lower.endsWith('.markdown')) return 'markdown';
  if (lower.endsWith('.xml') || lower.endsWith('.svg') || lower.endsWith('.xhtml') || lower.endsWith('.plist')) return 'xml';

  // C / C++ / Systems / Compiled
  if (
    lower.endsWith('.cpp') ||
    lower.endsWith('.cc') ||
    lower.endsWith('.cxx') ||
    lower.endsWith('.hpp') ||
    lower.endsWith('.hh') ||
    lower.endsWith('.hxx') ||
    lower.endsWith('.inl') ||
    lower.endsWith('.ino')
  ) {
    return 'cpp';
  }
  if (lower.endsWith('.c') || lower.endsWith('.h')) return 'c';
  if (lower.endsWith('.cs') || lower.endsWith('.csx')) return 'csharp';
  if (lower.endsWith('.mm') || lower.endsWith('.m')) return 'objectivec';
  if (lower.endsWith('.rs')) return 'rust';
  if (lower.endsWith('.go')) return 'go';
  if (lower.endsWith('.java')) return 'java';
  if (lower.endsWith('.kt') || lower.endsWith('.kts')) return 'kotlin';
  if (lower.endsWith('.swift')) return 'swift';
  if (lower.endsWith('.dart')) return 'dart';
  if (lower.endsWith('.scala') || lower.endsWith('.sc')) return 'scala';
  if (lower.endsWith('.d')) return 'd';
  if (lower.endsWith('.pas') || lower.endsWith('.pp')) return 'pascal';
  if (lower.endsWith('.f90') || lower.endsWith('.f95') || lower.endsWith('.f03') || lower.endsWith('.for') || lower.endsWith('.f')) return 'fortran';
  if (lower.endsWith('.wat') || lower.endsWith('.wast')) return 'wast';
  if (
    lower.endsWith('.glsl') ||
    lower.endsWith('.vert') ||
    lower.endsWith('.frag') ||
    lower.endsWith('.comp') ||
    lower.endsWith('.hlsl') ||
    lower.endsWith('.wgsl')
  ) {
    return 'shader';
  }

  // Scripting & Functional
  if (lower.endsWith('.py') || lower.endsWith('.pyi') || lower.endsWith('.pyw')) return 'python';
  if (lower.endsWith('.php') || lower.endsWith('.phtml')) return 'php';
  if (lower.endsWith('.rb') || lower.endsWith('.erb') || lower.endsWith('.gemspec')) return 'ruby';
  if (lower.endsWith('.cr')) return 'crystal';
  if (lower.endsWith('.pl') || lower.endsWith('.pm')) return 'perl';
  if (lower.endsWith('.lua')) return 'lua';
  if (lower.endsWith('.r')) return 'r';
  if (lower.endsWith('.jl')) return 'julia';
  if (lower.endsWith('.hs') || lower.endsWith('.lhs')) return 'haskell';
  if (lower.endsWith('.ml') || lower.endsWith('.mli')) return 'ocaml';
  if (lower.endsWith('.fs') || lower.endsWith('.fsx') || lower.endsWith('.fsi')) return 'fsharp';
  if (lower.endsWith('.clj') || lower.endsWith('.cljs') || lower.endsWith('.cljc') || lower.endsWith('.edn')) return 'clojure';
  if (lower.endsWith('.erl') || lower.endsWith('.hrl')) return 'erlang';
  if (lower.endsWith('.scm') || lower.endsWith('.ss') || lower.endsWith('.rkt')) return 'scheme';
  if (lower.endsWith('.groovy') || lower.endsWith('.gradle')) return 'groovy';
  if (lower.endsWith('.coffee')) return 'coffeescript';
  if (lower.endsWith('.vb') || lower.endsWith('.vbs')) return 'vb';

  // Shell, DB, Config, Docs, Hardware
  if (lower.endsWith('.sql')) return 'sql';
  if (lower.endsWith('.sh') || lower.endsWith('.bash') || lower.endsWith('.zsh') || lower.endsWith('.fish')) return 'shell';
  if (lower.endsWith('.ps1') || lower.endsWith('.psm1') || lower.endsWith('.psd1')) return 'powershell';
  if (lower.endsWith('.dockerfile')) return 'dockerfile';
  if (lower.endsWith('.cmake')) return 'cmake';
  if (lower.endsWith('.yaml') || lower.endsWith('.yml')) return 'yaml';
  if (lower.endsWith('.toml')) return 'toml';
  if (lower.endsWith('.ini') || lower.endsWith('.properties') || lower.endsWith('.cfg') || lower.endsWith('.env')) return 'ini';
  if (lower.endsWith('.conf')) return 'nginx';
  if (lower.endsWith('.proto')) return 'protobuf';
  if (lower.endsWith('.tex') || lower.endsWith('.sty') || lower.endsWith('.cls')) return 'latex';
  if (lower.endsWith('.v') || lower.endsWith('.sv') || lower.endsWith('.svh')) return 'verilog';
  if (lower.endsWith('.vhd') || lower.endsWith('.vhdl')) return 'vhdl';
  if (lower.endsWith('.diff') || lower.endsWith('.patch')) return 'diff';

  return 'plaintext';
}

export function languageDisplayName(lang: EditorLanguage): string {
  const found = FILE_FORMAT_OPTIONS.find((f) => f.id === lang);
  return found ? found.label : 'Plain Text';
}

export function buildFileTree(entries: VfsEntry[], filterQuery = ''): TreeNode[] {
  const query = filterQuery.trim().toLowerCase();
  const byPath = new Map<string, TreeNode>();

  const sortedEntries = [...entries].sort((a, b) => {
    if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
    return a.path.localeCompare(b.path, undefined, { sensitivity: 'base' });
  });

  for (const entry of sortedEntries) {
    const norm = normalizePath(entry.path);
    if (!norm) continue;
    byPath.set(norm, {
      id: entry.id,
      name: getBaseName(norm),
      path: norm,
      type: entry.type,
      children: [],
      entry: { ...entry, path: norm },
    });
  }

  for (const entry of sortedEntries) {
    const norm = normalizePath(entry.path);
    const parts = norm.split('/');
    for (let i = 1; i < parts.length; i++) {
      const folderPath = parts.slice(0, i).join('/');
      if (!byPath.has(folderPath)) {
        byPath.set(folderPath, {
          id: `implicit:${folderPath}`,
          name: parts[i - 1],
          path: folderPath,
          type: 'folder',
          children: [],
          entry: {
            id: `implicit:${folderPath}`,
            path: folderPath,
            type: 'folder',
            createdAt: entry.createdAt,
            updatedAt: entry.updatedAt,
          },
        });
      }
    }
  }

  const roots: TreeNode[] = [];
  for (const node of byPath.values()) {
    const parentPath = getParentPath(node.path);
    if (parentPath && byPath.has(parentPath)) {
      byPath.get(parentPath)!.children.push(node);
    } else {
      roots.push(node);
    }
  }

  const sortNodes = (nodes: TreeNode[]): TreeNode[] => {
    nodes.sort((a, b) => {
      if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
      return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
    });
    for (const node of nodes) {
      if (node.children.length > 0) {
        sortNodes(node.children);
      }
    }
    return nodes;
  };

  sortNodes(roots);

  if (!query) return roots;

  const filterNodes = (nodes: TreeNode[]): TreeNode[] => {
    const result: TreeNode[] = [];
    for (const node of nodes) {
      const nameMatch = node.path.toLowerCase().includes(query);
      if (node.type === 'folder') {
        const filteredChildren = filterNodes(node.children);
        if (nameMatch || filteredChildren.length > 0) {
          result.push({
            ...node,
            children: nameMatch && filteredChildren.length === 0 ? node.children : filteredChildren,
          });
        }
      } else if (nameMatch) {
        result.push(node);
      }
    }
    return result;
  };

  return filterNodes(roots);
}

export function computeMovedPaths(
  entries: VfsEntry[],
  targetId: string,
  newPathRaw: string,
): { updates: Array<{ id: string; nextPath: string }>; error?: string } {
  const target = entries.find((e) => e.id === targetId);
  if (!target) {
    return { updates: [], error: '対象が見つかりません' };
  }

  const check = validatePathName(newPathRaw);
  if (!check.valid) {
    return { updates: [], error: check.error };
  }

  const nextPath = check.normalized;
  if (nextPath === target.path) {
    return { updates: [] };
  }

  if (target.type === 'folder' && nextPath.startsWith(`${target.path}/`)) {
    return { updates: [], error: 'フォルダを自身のサブフォルダへ移動することはできません' };
  }

  const collision = entries.find((e) => e.id !== targetId && e.path === nextPath);
  if (collision) {
    return { updates: [], error: `同じ名前の項目が既に存在します: ${nextPath}` };
  }

  const updates: Array<{ id: string; nextPath: string }> = [{ id: target.id, nextPath }];

  if (target.type === 'folder') {
    const oldPrefix = `${target.path}/`;
    for (const entry of entries) {
      if (entry.id !== target.id && entry.path.startsWith(oldPrefix)) {
        const suffix = entry.path.slice(oldPrefix.length);
        const childNext = `${nextPath}/${suffix}`;
        const childCollision = entries.find(
          (e) => e.id !== entry.id && !e.path.startsWith(oldPrefix) && e.id !== target.id && e.path === childNext,
        );
        if (childCollision) {
          return { updates: [], error: `移動先に競合するパスがあります: ${childNext}` };
        }
        updates.push({ id: entry.id, nextPath: childNext });
      }
    }
  }

  return { updates };
}

export function resolveRelativeImportPath(
  fromFilePath: string,
  specifier: string,
  availableFilePaths: string[],
): string | null {
  if (!specifier.startsWith('.')) return null;
  const fromDir = getParentPath(fromFilePath);
  const rawParts = (fromDir ? `${fromDir}/${specifier}` : specifier).split('/');
  const resolved: string[] = [];

  for (const part of rawParts) {
    if (!part || part === '.') continue;
    if (part === '..') {
      resolved.pop();
    } else {
      resolved.push(part);
    }
  }

  const base = resolved.join('/');
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.js`,
    `${base}.jsx`,
    `${base}.mts`,
    `${base}.mjs`,
    `${base}/index.ts`,
    `${base}/index.tsx`,
    `${base}/index.js`,
    `${base}/index.jsx`,
  ];

  const pathSet = new Set(availableFilePaths.map(normalizePath));
  for (const candidate of candidates) {
    if (pathSet.has(candidate)) {
      return candidate;
    }
  }
  return null;
}

export function getAllFolders(entries: VfsEntry[]): string[] {
  const folderSet = new Set<string>();
  for (const entry of entries) {
    const norm = normalizePath(entry.path);
    if (entry.type === 'folder') {
      folderSet.add(norm);
    }
    const parts = norm.split('/');
    for (let i = 1; i < parts.length; i++) {
      folderSet.add(parts.slice(0, i).join('/'));
    }
  }
  return Array.from(folderSet).sort((a, b) => a.localeCompare(b));
}
