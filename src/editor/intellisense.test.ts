import test from 'node:test';
import assert from 'node:assert/strict';
import { EditorState } from '@codemirror/state';
import { CompletionContext } from '@codemirror/autocomplete';
import {
  createWorkspaceCompletionSource,
  expandEmmetAbbreviation,
  extractDocumentSymbols,
  extractSymbolsFromCode,
} from './intellisense';

test('extractSymbolsFromCode extracts functions, interfaces, exports, and infers variable types', () => {
  const code = `
    export interface User {
      id: string;
      score: number;
      greet(msg: string): void;
    }
    const items = [1, 2, 3];
    const title = "hello";
    export function sum(a: number, b: number) {
      return a + b;
    }
  `;
  const res = extractSymbolsFromCode(code);
  assert.equal(res.varTypes.get('items'), 'array');
  assert.equal(res.varTypes.get('title'), 'string');
  assert.ok(res.exports.some((e) => e.name === 'User'));
  assert.ok(res.exports.some((e) => e.name === 'sum'));
  const userMembers = res.typeMembers.get('User');
  assert.ok(userMembers);
  assert.equal(userMembers.length, 3);
  assert.equal(userMembers[0].label, 'id');
});

test('extractDocumentSymbols extracts headings from markdown and symbols from TypeScript, C++, and Go', () => {
  const md = '# Title\n\n## Section A\nText';
  const mdSyms = extractDocumentSymbols(md, 'markdown');
  assert.equal(mdSyms.length, 2);
  assert.equal(mdSyms[1].name, 'Section A');

  const ts = 'export class Engine {}\nfunction run() {}';
  const tsSyms = extractDocumentSymbols(ts, 'typescript');
  assert.equal(tsSyms.length, 2);

  const cppCode = 'class Vector2D {\n};\nint add(int a, int b) {\n  return a + b;\n}';
  const cppSyms = extractDocumentSymbols(cppCode, 'cpp');
  assert.ok(cppSyms.some((s) => s.name === 'Vector2D' && s.kind === 'class'));
  assert.ok(cppSyms.some((s) => s.name === 'add' && s.kind === 'function'));

  const goCode = 'func startServer(port int) {\n}';
  const goSyms = extractDocumentSymbols(goCode, 'go');
  assert.ok(goSyms.some((s) => s.name === 'startServer' && s.kind === 'function'));
});

test('createWorkspaceCompletionSource provides C++ #include and std:: completions automatically', () => {
  const source = createWorkspaceCompletionSource(
    () => 'cpp',
    () => 'main.cpp',
    () => [],
  );

  const preDoc = '#in';
  const preState = EditorState.create({ doc: preDoc });
  const preRes = source(new CompletionContext(preState, preDoc.length, false));
  assert.ok(preRes);
  assert.ok(preRes.options.some((o) => o.label === '#include <iostream>'));

  const stdDoc = 'std::co';
  const stdState = EditorState.create({ doc: stdDoc });
  const stdRes = source(new CompletionContext(stdState, stdDoc.length, false));
  assert.ok(stdRes);
  assert.ok(stdRes.options.some((o) => o.label === 'cout'));
});

test('expandEmmetAbbreviation expands CSS-like HTML abbreviations cleanly', () => {
  const html = expandEmmetAbbreviation('div.card>h2+');
  assert.equal(html, null);

  const valid = expandEmmetAbbreviation('div.card#hero>ul>li*2');
  assert.ok(valid);
  assert.ok(valid.includes('<div id="hero" class="card">'));
  assert.ok(valid.includes('<li></li>'));
});
