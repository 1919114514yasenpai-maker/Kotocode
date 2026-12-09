import React from 'react';
import {
  Cpu,
  Database,
  FileCode2,
  FileJson,
  FileText,
  FileType,
  Folder,
  FolderOpen,
  Globe,
  Palette,
  Settings2,
  Terminal,
} from 'lucide-react';
import { detectLanguage, type EditorLanguage } from '../core/vfs';

interface FileTypeIconProps {
  path: string;
  type: 'file' | 'folder';
  languageOverride?: EditorLanguage;
  expanded?: boolean;
  className?: string;
}

export const FileTypeIcon: React.FC<FileTypeIconProps> = ({
  path,
  type,
  languageOverride,
  expanded = false,
  className = 'w-4 h-4 shrink-0',
}) => {
  if (type === 'folder') {
    return expanded ? (
      <FolderOpen className={`${className} text-blue-500 dark:text-blue-400`} aria-hidden="true" />
    ) : (
      <Folder className={`${className} text-blue-500/85 dark:text-blue-400/85`} aria-hidden="true" />
    );
  }

  const lang = detectLanguage(path, languageOverride);
  switch (lang) {
    case 'typescript':
    case 'tsx':
      return <FileCode2 className={`${className} text-sky-600 dark:text-sky-400`} aria-hidden="true" />;
    case 'javascript':
    case 'jsx':
    case 'coffeescript':
      return <FileCode2 className={`${className} text-amber-500 dark:text-amber-400`} aria-hidden="true" />;
    case 'cpp':
    case 'c':
    case 'objectivec':
    case 'shader':
    case 'wast':
      return <Cpu className={`${className} text-blue-600 dark:text-blue-400`} aria-hidden="true" />;
    case 'csharp':
    case 'java':
    case 'kotlin':
    case 'scala':
    case 'groovy':
      return <FileCode2 className={`${className} text-violet-500 dark:text-violet-400`} aria-hidden="true" />;
    case 'go':
    case 'dart':
    case 'swift':
      return <FileCode2 className={`${className} text-cyan-500 dark:text-cyan-400`} aria-hidden="true" />;
    case 'rust':
    case 'd':
    case 'pascal':
    case 'fortran':
      return <FileCode2 className={`${className} text-orange-600 dark:text-orange-400`} aria-hidden="true" />;
    case 'html':
    case 'xml':
    case 'pug':
      return <Globe className={`${className} text-orange-500 dark:text-orange-400`} aria-hidden="true" />;
    case 'vue':
      return <FileCode2 className={`${className} text-emerald-500 dark:text-emerald-400`} aria-hidden="true" />;
    case 'css':
    case 'scss':
    case 'sass':
    case 'less':
    case 'stylus':
      return <Palette className={`${className} text-indigo-500 dark:text-indigo-400`} aria-hidden="true" />;
    case 'json':
    case 'yaml':
    case 'toml':
      return <FileJson className={`${className} text-emerald-600 dark:text-emerald-400`} aria-hidden="true" />;
    case 'ini':
    case 'cmake':
    case 'dockerfile':
    case 'nginx':
    case 'protobuf':
      return <Settings2 className={`${className} text-teal-600 dark:text-teal-400`} aria-hidden="true" />;
    case 'shell':
    case 'powershell':
      return <Terminal className={`${className} text-lime-600 dark:text-lime-400`} aria-hidden="true" />;
    case 'sql':
      return <Database className={`${className} text-cyan-600 dark:text-cyan-400`} aria-hidden="true" />;
    case 'markdown':
    case 'latex':
      return <FileType className={`${className} text-slate-600 dark:text-slate-300`} aria-hidden="true" />;
    case 'python':
    case 'php':
    case 'ruby':
    case 'crystal':
    case 'perl':
    case 'lua':
    case 'r':
    case 'julia':
    case 'haskell':
    case 'ocaml':
    case 'fsharp':
    case 'clojure':
    case 'erlang':
    case 'scheme':
    case 'vb':
      return <FileCode2 className={`${className} text-emerald-600 dark:text-emerald-400`} aria-hidden="true" />;
    case 'verilog':
    case 'vhdl':
      return <Cpu className={`${className} text-rose-500 dark:text-rose-400`} aria-hidden="true" />;
    default:
      return <FileText className={`${className} text-slate-400 dark:text-slate-500`} aria-hidden="true" />;
  }
};
