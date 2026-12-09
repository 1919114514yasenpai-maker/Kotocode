import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyFormatExtension,
  buildFileTree,
  computeMovedPaths,
  detectLanguage,
  normalizePath,
  replaceFileExtension,
  resolveRelativeImportPath,
  validatePathName,
  type VfsEntry,
} from './vfs';

test('normalizePath removes leading/trailing slashes and dot segments', () => {
  assert.equal(normalizePath('/src/components//Button.tsx/'), 'src/components/Button.tsx');
  assert.equal(normalizePath('src\\utils\\math.ts'), 'src/utils/math.ts');
  assert.equal(normalizePath('./README.md'), 'README.md');
});

test('validatePathName rejects invalid characters and traversal', () => {
  assert.equal(validatePathName('').valid, false);
  assert.equal(validatePathName('../secret.txt').valid, false);
  assert.equal(validatePathName('file?.ts').valid, false);
  const ok = validatePathName(' src/index.ts ');
  assert.equal(ok.valid, true);
  assert.equal(ok.normalized, 'src/index.ts');
});

test('buildFileTree sorts folders before files and creates implicit parent folders', () => {
  const entries: VfsEntry[] = [
    { id: '1', path: 'README.md', type: 'file', createdAt: 1, updatedAt: 1 },
    { id: '2', path: 'src/app.ts', type: 'file', createdAt: 1, updatedAt: 1 },
    { id: '3', path: 'src/components/Tab.tsx', type: 'file', createdAt: 1, updatedAt: 1 },
  ];
  const tree = buildFileTree(entries);
  assert.equal(tree.length, 2);
  assert.equal(tree[0].name, 'src');
  assert.equal(tree[0].type, 'folder');
  assert.equal(tree[1].name, 'README.md');
  assert.equal(tree[0].children[0].name, 'components');
  assert.equal(tree[0].children[1].name, 'app.ts');
});

test('computeMovedPaths updates folder and all nested descendants cleanly', () => {
  const entries: VfsEntry[] = [
    { id: 'f1', path: 'src', type: 'folder', createdAt: 1, updatedAt: 1 },
    { id: 'f2', path: 'src/utils', type: 'folder', createdAt: 1, updatedAt: 1 },
    { id: 'a1', path: 'src/utils/calc.ts', type: 'file', createdAt: 1, updatedAt: 1 },
    { id: 'a2', path: 'package.json', type: 'file', createdAt: 1, updatedAt: 1 },
  ];
  const res = computeMovedPaths(entries, 'f2', 'lib/helpers');
  assert.equal(res.error, undefined);
  assert.deepEqual(res.updates, [
    { id: 'f2', nextPath: 'lib/helpers' },
    { id: 'a1', nextPath: 'lib/helpers/calc.ts' },
  ]);

  const selfMove = computeMovedPaths(entries, 'f1', 'src/nested');
  assert.ok(selfMove.error);
});

test('resolveRelativeImportPath resolves extensions and index files', () => {
  const files = ['src/main.ts', 'src/utils/math.ts', 'src/components/index.tsx'];
  assert.equal(resolveRelativeImportPath('src/main.ts', './utils/math', files), 'src/utils/math.ts');
  assert.equal(resolveRelativeImportPath('src/main.ts', './components', files), 'src/components/index.tsx');
  assert.equal(resolveRelativeImportPath('src/utils/math.ts', '../main', files), 'src/main.ts');
  assert.equal(resolveRelativeImportPath('src/main.ts', 'react', files), null);
});

test('detectLanguage maps multi-language extensions, special filenames, and overrides', () => {
  assert.equal(detectLanguage('App.tsx'), 'tsx');
  assert.equal(detectLanguage('script.py'), 'python');
  assert.equal(detectLanguage('main.rs'), 'rust');
  assert.equal(detectLanguage('schema.sql'), 'sql');
  assert.equal(detectLanguage('config.yml'), 'yaml');
  assert.equal(detectLanguage('main.cpp'), 'cpp');
  assert.equal(detectLanguage('engine.hpp'), 'cpp');
  assert.equal(detectLanguage('kernel.c'), 'c');
  assert.equal(detectLanguage('header.h'), 'c');
  assert.equal(detectLanguage('Program.cs'), 'csharp');
  assert.equal(detectLanguage('server.go'), 'go');
  assert.equal(detectLanguage('Main.java'), 'java');
  assert.equal(detectLanguage('App.kt'), 'kotlin');
  assert.equal(detectLanguage('ViewController.swift'), 'swift');
  assert.equal(detectLanguage('main.dart'), 'dart');
  assert.equal(detectLanguage('index.php'), 'php');
  assert.equal(detectLanguage('app.rb'), 'ruby');
  assert.equal(detectLanguage('init.lua'), 'lua');
  assert.equal(detectLanguage('deploy.sh'), 'shell');
  assert.equal(detectLanguage('setup.ps1'), 'powershell');
  assert.equal(detectLanguage('Dockerfile'), 'dockerfile');
  assert.equal(detectLanguage('CMakeLists.txt'), 'cmake');
  assert.equal(detectLanguage('styles.scss'), 'scss');
  assert.equal(detectLanguage('App.vue'), 'vue');
  assert.equal(detectLanguage('Cargo.toml'), 'toml');
  assert.equal(detectLanguage('.gitignore'), 'ini');
  assert.equal(detectLanguage('notes.txt', 'markdown'), 'markdown');
});

test('applyFormatExtension and replaceFileExtension format filenames cleanly', () => {
  assert.equal(applyFormatExtension('src/Button', 'tsx'), 'src/Button.tsx');
  assert.equal(applyFormatExtension('src/main', 'cpp'), 'src/main.cpp');
  assert.equal(applyFormatExtension('Dockerfile', 'dockerfile'), 'Dockerfile');
  assert.equal(applyFormatExtension('src/Button.ts', 'tsx'), 'src/Button.ts');
  assert.equal(replaceFileExtension('src/Button.ts', 'tsx'), 'src/Button.tsx');
  assert.equal(replaceFileExtension('src/main.c', 'cpp'), 'src/main.cpp');
  assert.equal(replaceFileExtension('README', 'markdown'), 'README.md');
});
