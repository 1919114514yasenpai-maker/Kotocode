import {
  snippetCompletion,
  type Completion,
  type CompletionContext,
  type CompletionResult,
} from '@codemirror/autocomplete';
import { syntaxTree } from '@codemirror/language';
import type { Diagnostic } from '@codemirror/lint';
import type { EditorView, Tooltip } from '@codemirror/view';
import type { EditorLanguage } from '../core/vfs';
import { normalizePath, resolveRelativeImportPath } from '../core/vfs';

export interface WorkspaceFileInfo {
  path: string;
  content: string;
}

export interface DocumentSymbol {
  name: string;
  kind: 'function' | 'class' | 'interface' | 'type' | 'variable' | 'heading' | 'rule';
  line: number;
  detail?: string;
}

export interface MemberItem {
  label: string;
  type: 'method' | 'property' | 'constant';
  detail: string;
  info: string;
  apply?: string;
}

const JS_STDLIB_MEMBERS: Record<string, MemberItem[]> = {
  array: [
    { label: 'map', type: 'method', detail: '<U>(fn: (value, index, array) => U) => U[]', info: '各要素を変換して新しい配列を生成します', apply: 'map((item) => )' },
    { label: 'filter', type: 'method', detail: '(predicate: (value, index) => boolean) => T[]', info: '条件に一致する要素だけを抽出した新しい配列を返します', apply: 'filter((item) => )' },
    { label: 'find', type: 'method', detail: '(predicate: (value) => boolean) => T | undefined', info: '条件に一致する最初の要素を返します', apply: 'find((item) => )' },
    { label: 'findIndex', type: 'method', detail: '(predicate: (value) => boolean) => number', info: '条件に一致する最初のインデックスを返します' },
    { label: 'reduce', type: 'method', detail: '<U>(fn: (acc: U, cur) => U, init: U) => U', info: '配列要素を単一の値に集約します', apply: 'reduce((acc, cur) => acc, )' },
    { label: 'forEach', type: 'method', detail: '(fn: (value, index) => void) => void', info: '各要素に対して関数を実行します', apply: 'forEach((item) => {\n  \n})' },
    { label: 'some', type: 'method', detail: '(predicate: (value) => boolean) => boolean', info: '1つでも条件を満たせば true を返します' },
    { label: 'every', type: 'method', detail: '(predicate: (value) => boolean) => boolean', info: 'すべての要素が条件を満たせば true を返します' },
    { label: 'includes', type: 'method', detail: '(searchElement: T) => boolean', info: '指定した要素が含まれるか判定します' },
    { label: 'push', type: 'method', detail: '(...items: T[]) => number', info: '配列の末尾に要素を追加します' },
    { label: 'pop', type: 'method', detail: '() => T | undefined', info: '配列の末尾の要素を取り出します' },
    { label: 'slice', type: 'method', detail: '(start?: number, end?: number) => T[]', info: '部分配列を新しく返します' },
    { label: 'splice', type: 'method', detail: '(start: number, deleteCount?: number) => T[]', info: '要素の削除・置換を行います' },
    { label: 'sort', type: 'method', detail: '(compareFn?: (a: T, b: T) => number) => T[]', info: '配列を並び替えます' },
    { label: 'join', type: 'method', detail: '(separator?: string) => string', info: '全要素を文字列として連結します' },
    { label: 'flatMap', type: 'method', detail: '<U>(fn: (value) => U[]) => U[]', info: 'map の結果を1階層平坦化します' },
    { label: 'length', type: 'property', detail: 'number', info: '配列の要素数' },
  ],
  string: [
    { label: 'trim', type: 'method', detail: '() => string', info: '前後の空白を除去します' },
    { label: 'split', type: 'method', detail: '(separator: string | RegExp) => string[]', info: '区切り文字で分割した配列を返します' },
    { label: 'replace', type: 'method', detail: '(pattern: string | RegExp, replacement: string) => string', info: '一致した部分を置換します' },
    { label: 'replaceAll', type: 'method', detail: '(pattern: string | RegExp, replacement: string) => string', info: '一致したすべての部分を置換します' },
    { label: 'includes', type: 'method', detail: '(searchString: string) => boolean', info: '部分文字列が含まれるか判定します' },
    { label: 'startsWith', type: 'method', detail: '(searchString: string) => boolean', info: '指定文字列で始まるか判定します' },
    { label: 'endsWith', type: 'method', detail: '(searchString: string) => boolean', info: '指定文字列で終わるか判定します' },
    { label: 'slice', type: 'method', detail: '(start?: number, end?: number) => string', info: '部分文字列を切り出します' },
    { label: 'toLowerCase', type: 'method', detail: '() => string', info: '小文字に変換します' },
    { label: 'toUpperCase', type: 'method', detail: '() => string', info: '大文字に変換します' },
    { label: 'match', type: 'method', detail: '(regexp: RegExp) => RegExpMatchArray | null', info: '正規表現で照合します' },
    { label: 'padStart', type: 'method', detail: '(maxLength: number, fillString?: string) => string', info: '先頭を指定文字で埋めます' },
    { label: 'length', type: 'property', detail: 'number', info: '文字列の長さ' },
  ],
  map: [
    { label: 'get', type: 'method', detail: '(key: K) => V | undefined', info: 'キーに対応する値を取得します' },
    { label: 'set', type: 'method', detail: '(key: K, value: V) => this', info: 'キーと値を登録・更新します' },
    { label: 'has', type: 'method', detail: '(key: K) => boolean', info: 'キーが存在するか確認します' },
    { label: 'delete', type: 'method', detail: '(key: K) => boolean', info: 'キーと値を削除します' },
    { label: 'clear', type: 'method', detail: '() => void', info: 'すべての要素を削除します' },
    { label: 'keys', type: 'method', detail: '() => IterableIterator<K>', info: 'キーのイテレータを返します' },
    { label: 'values', type: 'method', detail: '() => IterableIterator<V>', info: '値のイテレータを返します' },
    { label: 'entries', type: 'method', detail: '() => IterableIterator<[K, V]>', info: '[key, value] ペアのイテレータを返します' },
    { label: 'size', type: 'property', detail: 'number', info: '登録されているエントリ数' },
  ],
  set: [
    { label: 'add', type: 'method', detail: '(value: T) => this', info: '値を追加します' },
    { label: 'has', type: 'method', detail: '(value: T) => boolean', info: '値が存在するか確認します' },
    { label: 'delete', type: 'method', detail: '(value: T) => boolean', info: '値を削除します' },
    { label: 'clear', type: 'method', detail: '() => void', info: 'すべての値を削除します' },
    { label: 'values', type: 'method', detail: '() => IterableIterator<T>', info: '値のイテレータを返します' },
    { label: 'size', type: 'property', detail: 'number', info: '要素数' },
  ],
  promise: [
    { label: 'then', type: 'method', detail: '<U>(onfulfilled: (value: T) => U) => Promise<U>', info: '成功時のコールバックを登録します' },
    { label: 'catch', type: 'method', detail: '(onrejected: (reason: unknown) => void) => Promise<T>', info: 'エラー時のコールバックを登録します' },
    { label: 'finally', type: 'method', detail: '(onfinally: () => void) => Promise<T>', info: '完了時に必ず実行される処理を登録します' },
  ],
  console: [
    { label: 'log', type: 'method', detail: '(...data: unknown[]) => void', info: '標準出力へログを出力します' },
    { label: 'warn', type: 'method', detail: '(...data: unknown[]) => void', info: '警告ログを出力します' },
    { label: 'error', type: 'method', detail: '(...data: unknown[]) => void', info: 'エラーログを出力します' },
    { label: 'table', type: 'method', detail: '(tabularData: unknown) => void', info: 'テーブル形式で出力します' },
    { label: 'time', type: 'method', detail: '(label?: string) => void', info: '計測タイマーを開始します' },
    { label: 'timeEnd', type: 'method', detail: '(label?: string) => void', info: '計測タイマーを終了して出力します' },
  ],
  math: [
    { label: 'max', type: 'method', detail: '(...values: number[]) => number', info: '最大値を返します' },
    { label: 'min', type: 'method', detail: '(...values: number[]) => number', info: '最小値を返します' },
    { label: 'floor', type: 'method', detail: '(x: number) => number', info: '切り捨てた整数を返します' },
    { label: 'ceil', type: 'method', detail: '(x: number) => number', info: '切り上げた整数を返します' },
    { label: 'round', type: 'method', detail: '(x: number) => number', info: '四捨五入した整数を返します' },
    { label: 'abs', type: 'method', detail: '(x: number) => number', info: '絶対値を返します' },
    { label: 'random', type: 'method', detail: '() => number', info: '0以上1未満の乱数を返します' },
    { label: 'PI', type: 'constant', detail: 'number', info: '円周率 π' },
  ],
  json: [
    { label: 'parse', type: 'method', detail: '(text: string) => unknown', info: 'JSON文字列をオブジェクトへ変換します' },
    { label: 'stringify', type: 'method', detail: '(value: unknown, replacer?, space?) => string', info: 'オブジェクトをJSON文字列へ変換します' },
  ],
  object: [
    { label: 'keys', type: 'method', detail: '(o: object) => string[]', info: 'プロパティ名の配列を返します' },
    { label: 'values', type: 'method', detail: '<T>(o: Record<string, T>) => T[]', info: 'プロパティ値の配列を返します' },
    { label: 'entries', type: 'method', detail: '<T>(o: Record<string, T>) => [string, T][]', info: '[key, value] ペアの配列を返します' },
    { label: 'assign', type: 'method', detail: '<T, U>(target: T, source: U) => T & U', info: 'プロパティをターゲットにコピーします' },
    { label: 'freeze', type: 'method', detail: '<T>(o: T) => Readonly<T>', info: 'オブジェクトを凍結し読み取り専用にします' },
  ],
  document: [
    { label: 'querySelector', type: 'method', detail: '(selectors: string) => Element | null', info: 'セレクタに一致する最初の要素を取得します' },
    { label: 'querySelectorAll', type: 'method', detail: '(selectors: string) => NodeListOf<Element>', info: '一致する全要素を取得します' },
    { label: 'getElementById', type: 'method', detail: '(elementId: string) => HTMLElement | null', info: 'IDで要素を取得します' },
    { label: 'createElement', type: 'method', detail: '(tagName: string) => HTMLElement', info: '新しいHTML要素を作成します' },
    { label: 'addEventListener', type: 'method', detail: '(type: string, listener: EventListener) => void', info: 'イベントリスナーを登録します' },
  ],
  window: [
    { label: 'addEventListener', type: 'method', detail: '(type: string, listener: EventListener) => void', info: 'ウィンドウイベントを購読します' },
    { label: 'removeEventListener', type: 'method', detail: '(type: string, listener: EventListener) => void', info: 'イベント購読を解除します' },
    { label: 'fetch', type: 'method', detail: '(input: RequestInfo, init?: RequestInit) => Promise<Response>', info: 'HTTPリクエストを送信します' },
    { label: 'localStorage', type: 'property', detail: 'Storage', info: 'ブラウザ永続ローカルストレージ' },
    { label: 'navigator', type: 'property', detail: 'Navigator', info: 'ブラウザおよびデバイス情報' },
    { label: 'location', type: 'property', detail: 'Location', info: '現在のURL情報' },
  ],
  response: [
    { label: 'json', type: 'method', detail: '() => Promise<unknown>', info: 'レスポンスボディをJSONとして解析します' },
    { label: 'text', type: 'method', detail: '() => Promise<string>', info: 'レスポンスボディをテキストとして取得します' },
    { label: 'ok', type: 'property', detail: 'boolean', info: 'ステータスコードが 200-299 のとき true' },
    { label: 'status', type: 'property', detail: 'number', info: 'HTTP ステータスコード' },
    { label: 'headers', type: 'property', detail: 'Headers', info: 'レスポンスヘッダー' },
  ],
  element: [
    { label: 'addEventListener', type: 'method', detail: '(type: string, listener: EventListener) => void', info: '要素にイベントリスナーを設定します' },
    { label: 'classList', type: 'property', detail: 'DOMTokenList', info: 'クラス操作用リスト (.add, .remove, .toggle)' },
    { label: 'textContent', type: 'property', detail: 'string | null', info: '要素内のテキスト内容' },
    { label: 'innerHTML', type: 'property', detail: 'string', info: '要素内のHTML文字列' },
    { label: 'getAttribute', type: 'method', detail: '(name: string) => string | null', info: '属性値を取得します' },
    { label: 'setAttribute', type: 'method', detail: '(name: string, value: string) => void', info: '属性値を設定します' },
    { label: 'focus', type: 'method', detail: '() => void', info: '要素にフォーカスを当てます' },
  ],
};

const JS_TS_KEYWORDS = [
  'const', 'let', 'var', 'function', 'async', 'await', 'return', 'if', 'else',
  'for', 'while', 'switch', 'case', 'default', 'break', 'continue', 'try',
  'catch', 'finally', 'throw', 'new', 'class', 'extends', 'implements',
  'import', 'export', 'from', 'as', 'type', 'interface', 'enum', 'readonly',
  'public', 'private', 'protected', 'typeof', 'keyof', 'instanceof', 'in', 'of',
  'true', 'false', 'null', 'undefined', 'void', 'never', 'unknown', 'Record',
  'Partial', 'Required', 'Readonly', 'Pick', 'Omit', 'Promise', 'Array', 'Map', 'Set',
  'console', 'document', 'window', 'fetch', 'JSON', 'Math', 'Object', 'Date', 'URL',
];

const REACT_COMPLETIONS: Completion[] = [
  { label: 'useState', type: 'function', detail: '<T>(initial: T) => [T, Dispatch<T>]', info: 'コンポーネントの状態を管理するReactフック' },
  { label: 'useEffect', type: 'function', detail: '(effect: EffectCallback, deps?: DependencyList) => void', info: '副作用（API通信・購読等）を実行するReactフック' },
  { label: 'useRef', type: 'function', detail: '<T>(initial: T) => MutableRefObject<T>', info: '再描画を伴わない可変参照を作成するフック' },
  { label: 'useMemo', type: 'function', detail: '<T>(factory: () => T, deps: DependencyList) => T', info: '計算結果をメモ化するフック' },
  { label: 'useCallback', type: 'function', detail: '<T>(cb: T, deps: DependencyList) => T', info: '関数参照をメモ化するフック' },
  { label: 'useContext', type: 'function', detail: '<T>(context: Context<T>) => T', info: 'コンテキスト値を購読するフック' },
];

const JS_SNIPPETS: Completion[] = [
  snippetCompletion('console.log(${1:value});', {
    label: 'clg',
    detail: 'console.log(...)',
    type: 'text',
    info: 'console.log スニペットを展開',
  }),
  snippetCompletion('async function ${1:name}(${2:params}): Promise<${3:void}> {\n  ${4}\n}', {
    label: 'asyncfn',
    detail: 'async function ...',
    type: 'keyword',
    info: '非同期関数テンプレート',
  }),
  snippetCompletion('try {\n  ${1}\n} catch (${2:error}) {\n  ${3:console.error(error);}\n}', {
    label: 'trycatch',
    detail: 'try { ... } catch',
    type: 'keyword',
    info: '例外処理ブロック',
  }),
  snippetCompletion('for (const ${1:item} of ${2:items}) {\n  ${3}\n}', {
    label: 'forof',
    detail: 'for (const item of items)',
    type: 'keyword',
    info: '配列/イテラブルのループ',
  }),
  snippetCompletion('interface ${1:Name} {\n  ${2:id}: ${3:string};\n}', {
    label: 'iface',
    detail: 'interface Name { ... }',
    type: 'interface',
    info: 'TypeScript インターフェース定義',
  }),
  snippetCompletion(
    'export function ${1:ComponentName}({ ${2:props} }: ${1:ComponentName}Props) {\n  return (\n    <div>${3}</div>\n  );\n}',
    {
      label: 'rfc',
      detail: 'React Function Component',
      type: 'function',
      info: 'React コンポーネント雛形',
    },
  ),
  snippetCompletion('const [${1:state}, set${1/(.*)/${1:/capitalize}/}] = useState(${2:initial});', {
    label: 'usestate',
    detail: 'useState hook',
    type: 'function',
    info: 'React useState フック定義',
  }),
  snippetCompletion('useEffect(() => {\n  ${1}\n  return () => {\n    ${2}\n  };\n}, [${3}]);', {
    label: 'useeffect',
    detail: 'useEffect hook',
    type: 'function',
    info: 'React useEffect フック定義',
  }),
];

const CSS_PROPERTIES: Array<{ label: string; detail: string }> = [
  { label: 'display', detail: 'flex | grid | block | inline-flex | none' },
  { label: 'flex-direction', detail: 'row | column | row-reverse' },
  { label: 'align-items', detail: 'center | flex-start | flex-end | stretch' },
  { label: 'justify-content', detail: 'center | space-between | flex-start | flex-end' },
  { label: 'gap', detail: 'spacing (e.g. 1rem, 12px)' },
  { label: 'grid-template-columns', detail: 'repeat(3, minmax(0, 1fr))' },
  { label: 'padding', detail: 'length' },
  { label: 'margin', detail: 'length | auto' },
  { label: 'width', detail: 'length | 100%' },
  { label: 'height', detail: 'length | 100dvh' },
  { label: 'max-width', detail: 'length | none' },
  { label: 'background-color', detail: 'color' },
  { label: 'color', detail: 'color' },
  { label: 'border', detail: '1px solid ...' },
  { label: 'border-radius', detail: 'length | 9999px' },
  { label: 'font-family', detail: 'font stack' },
  { label: 'font-size', detail: 'length | clamp(...)' },
  { label: 'font-weight', detail: '400 | 500 | 600 | 700' },
  { label: 'line-height', detail: 'number | length' },
  { label: 'position', detail: 'relative | absolute | fixed | sticky' },
  { label: 'z-index', detail: 'integer' },
  { label: 'overflow', detail: 'hidden | auto | scroll | visible' },
  { label: 'transition', detail: 'transform 150ms ease, opacity 150ms ease' },
  { label: 'transform', detail: 'translate3d(...) | scale(...)' },
  { label: 'box-shadow', detail: 'shadow' },
  { label: 'backdrop-filter', detail: 'blur(12px)' },
  { label: 'cursor', detail: 'pointer | default | grab' },
];

const PYTHON_ITEMS: Completion[] = [
  { label: 'def', type: 'keyword', detail: '関数定義' },
  { label: 'class', type: 'keyword', detail: 'クラス定義' },
  { label: 'async def', type: 'keyword', detail: '非同期関数定義' },
  { label: 'import', type: 'keyword', detail: 'モジュール読込' },
  { label: 'from', type: 'keyword', detail: 'モジュールから要素を読込' },
  { label: 'return', type: 'keyword', detail: '戻り値' },
  { label: 'print', type: 'function', detail: '(*values, sep=" ", end="\\n") -> None', info: '標準出力に表示' },
  { label: 'len', type: 'function', detail: '(obj) -> int', info: '要素数を取得' },
  { label: 'range', type: 'function', detail: '(start, stop, step=1)', info: '連番イテラブルを生成' },
  { label: 'enumerate', type: 'function', detail: '(iterable, start=0)', info: 'インデックス付きで反復' },
  { label: 'zip', type: 'function', detail: '(*iterables)', info: '複数のイテラブルを並列反復' },
  { label: 'isinstance', type: 'function', detail: '(obj, class_or_tuple) -> bool', info: '型判定' },
  { label: 'list', type: 'class', detail: 'リスト型' },
  { label: 'dict', type: 'class', detail: '辞書型' },
  { label: 'set', type: 'class', detail: '集合型' },
  snippetCompletion('def ${1:func_name}(${2:args}) -> ${3:None}:\n    ${4:pass}', {
    label: 'defn',
    detail: 'def func_name(...):',
    type: 'function',
  }),
  snippetCompletion('if __name__ == "__main__":\n    ${1:main()}', {
    label: 'ifmain',
    detail: 'if __name__ == "__main__":',
    type: 'keyword',
  }),
];

const SQL_ITEMS: Completion[] = [
  'SELECT', 'FROM', 'WHERE', 'INSERT INTO', 'VALUES', 'UPDATE', 'SET', 'DELETE FROM',
  'CREATE TABLE', 'ALTER TABLE', 'DROP TABLE', 'JOIN', 'LEFT JOIN', 'INNER JOIN',
  'ON', 'GROUP BY', 'HAVING', 'ORDER BY', 'ASC', 'DESC', 'LIMIT', 'OFFSET',
  'PRIMARY KEY', 'FOREIGN KEY', 'REFERENCES', 'NOT NULL', 'UNIQUE', 'DEFAULT',
  'COUNT(*)', 'SUM()', 'AVG()', 'COALESCE()', 'NOW()',
].map((kw) => ({ label: kw, type: 'keyword', detail: 'SQL' }));

const CPP_PREPROCESSOR_ITEMS: Completion[] = [
  { label: '#include <iostream>', type: 'keyword', detail: 'C++ 標準入出力', boost: 20 },
  { label: '#include <vector>', type: 'keyword', detail: '動的配列 std::vector', boost: 18 },
  { label: '#include <string>', type: 'keyword', detail: '文字列 std::string', boost: 16 },
  { label: '#include <algorithm>', type: 'keyword', detail: 'sort / find などのアルゴリズム', boost: 14 },
  { label: '#include <memory>', type: 'keyword', detail: 'スマートポインタ (unique_ptr / shared_ptr)', boost: 12 },
  { label: '#include <unordered_map>', type: 'keyword', detail: 'ハッシュマップ', boost: 10 },
  { label: '#include <stdio.h>', type: 'keyword', detail: 'C 標準入出力', boost: 9 },
  { label: '#include <stdlib.h>', type: 'keyword', detail: 'C 標準ライブラリ', boost: 8 },
  snippetCompletion('#include <${1:iostream}>', { label: '#include <...>', type: 'keyword', detail: '標準ヘッダをインクルード', boost: 5 }),
  snippetCompletion('#include "${1:header.hpp}"', { label: '#include "..."', type: 'keyword', detail: 'ローカルヘッダをインクルード', boost: 2 }),
  { label: '#pragma once', type: 'keyword', detail: 'インクルードガード' },
  { label: '#define ', type: 'keyword', detail: 'マクロ定義' },
  { label: '#ifdef ', type: 'keyword', detail: '条件コンパイル' },
  { label: '#ifndef ', type: 'keyword', detail: '未定義時の条件コンパイル' },
  { label: '#endif', type: 'keyword', detail: '条件コンパイル終了' },
];

const CPP_STD_MEMBERS: Completion[] = [
  { label: 'cout', type: 'variable', detail: 'std::ostream', info: '標準出力ストリーム' },
  { label: 'cin', type: 'variable', detail: 'std::istream', info: '標準入力ストリーム' },
  { label: 'cerr', type: 'variable', detail: 'std::ostream', info: '標準エラー出力' },
  { label: 'endl', type: 'constant', detail: '改行 + フラッシュ' },
  { label: 'string', type: 'type', detail: 'std::basic_string<char>', info: 'C++ 文字列クラス' },
  { label: 'vector', type: 'type', detail: 'template<class T>', info: '動的配列コンテナ', apply: 'vector<>' },
  { label: 'map', type: 'type', detail: 'template<K, V>', info: '順序付き連想配列' },
  { label: 'unordered_map', type: 'type', detail: 'template<K, V>', info: 'ハッシュテーブル連想配列' },
  { label: 'set', type: 'type', detail: 'template<T>', info: '順序付き集合' },
  { label: 'pair', type: 'type', detail: 'template<T1, T2>', info: '2値の組' },
  { label: 'optional', type: 'type', detail: 'template<T>', info: '値が存在しない可能性を表す型' },
  { label: 'unique_ptr', type: 'type', detail: 'template<T>', info: '排他的所有権スマートポインタ' },
  { label: 'shared_ptr', type: 'type', detail: 'template<T>', info: '共有所有権スマートポインタ' },
  { label: 'make_unique', type: 'function', detail: 'std::make_unique<T>(args...)' },
  { label: 'make_shared', type: 'function', detail: 'std::make_shared<T>(args...)' },
  { label: 'sort', type: 'function', detail: '(first, last, comp?)' },
  { label: 'find', type: 'function', detail: '(first, last, value)' },
  { label: 'move', type: 'function', detail: '(t) -> T&&', info: 'ムーブセマンティクス用の右辺値参照キャスト' },
  { label: 'size_t', type: 'type', detail: '符号なし整数サイズ型' },
];

const CPP_ITEMS: Completion[] = [
  ...[
    'auto', 'bool', 'break', 'case', 'catch', 'char', 'class', 'const', 'constexpr',
    'continue', 'default', 'delete', 'do', 'double', 'else', 'enum', 'explicit',
    'extern', 'false', 'float', 'for', 'friend', 'if', 'inline', 'int', 'long',
    'namespace', 'new', 'noexcept', 'nullptr', 'operator', 'override', 'private',
    'protected', 'public', 'return', 'short', 'signed', 'sizeof', 'static',
    'static_cast', 'struct', 'switch', 'template', 'this', 'throw', 'true', 'try',
    'typedef', 'typename', 'unsigned', 'using', 'virtual', 'void', 'volatile', 'while',
    'std', 'size_t', 'uint8_t', 'int32_t', 'int64_t', 'printf', 'scanf', 'malloc', 'free',
  ].map((kw) => ({ label: kw, type: 'keyword' as const, detail: 'C / C++' })),
  snippetCompletion('#include <iostream>\n\nint main() {\n  std::cout << "${1:Hello, World!}" << std::endl;\n  return 0;\n}', {
    label: 'cppmain',
    type: 'function',
    detail: 'C++ main() テンプレート',
  }),
  snippetCompletion('#include <stdio.h>\n\nint main(void) {\n  printf("${1:Hello, World!}\\n");\n  return 0;\n}', {
    label: 'cmain',
    type: 'function',
    detail: 'C main() テンプレート',
  }),
  snippetCompletion('class ${1:ClassName} {\npublic:\n  ${1:ClassName}() = default;\n  ~${1:ClassName}() = default;\n\nprivate:\n  ${2}\n};', {
    label: 'cls',
    type: 'class',
    detail: 'C++ class 定義',
  }),
  snippetCompletion('for (size_t ${1:i} = 0; ${1:i} < ${2:n}; ++${1:i}) {\n  ${3}\n}', {
    label: 'fori',
    type: 'keyword',
    detail: 'for (size_t i = 0; ...)',
  }),
  snippetCompletion('std::cout << ${1:value} << std::endl;', {
    label: 'cout',
    type: 'function',
    detail: 'std::cout 出力',
  }),
];

const LANGUAGE_KEYWORD_MAP: Partial<Record<EditorLanguage, Completion[]>> = {
  csharp: [
    ...['using', 'namespace', 'class', 'struct', 'interface', 'enum', 'record', 'public', 'private', 'protected',
      'internal', 'static', 'readonly', 'async', 'await', 'var', 'void', 'int', 'long', 'double', 'bool', 'string',
      'object', 'return', 'if', 'else', 'for', 'foreach', 'in', 'while', 'switch', 'case', 'try', 'catch', 'finally',
      'new', 'null', 'true', 'false', 'Task', 'List', 'Dictionary', 'Console', 'WriteLine'].map((k) => ({
      label: k, type: 'keyword' as const, detail: 'C#',
    })),
    snippetCompletion('Console.WriteLine(${1:value});', { label: 'cw', type: 'function', detail: 'Console.WriteLine(...)' }),
    snippetCompletion('public class ${1:Program} {\n  public static void Main(string[] args) {\n    ${2}\n  }\n}', { label: 'csmain', type: 'function', detail: 'C# Main テンプレート' }),
  ],
  rust: [
    ...['fn', 'let', 'mut', 'const', 'static', 'pub', 'struct', 'enum', 'impl', 'trait', 'for', 'in', 'while', 'loop',
      'match', 'if', 'else', 'return', 'use', 'mod', 'crate', 'self', 'super', 'async', 'await', 'where', 'type',
      'Result', 'Option', 'Some', 'None', 'Ok', 'Err', 'Vec', 'String', 'HashMap', 'println!', 'format!', 'vec!'].map((k) => ({
      label: k, type: 'keyword' as const, detail: 'Rust',
    })),
    snippetCompletion('fn main() {\n    println!("${1:Hello, Rust!}");\n}', { label: 'fnmain', type: 'function', detail: 'Rust main()' }),
    snippetCompletion('struct ${1:Name} {\n    ${2:field}: ${3:String},\n}', { label: 'struct', type: 'type', detail: 'struct 定義' }),
  ],
  go: [
    ...['package', 'import', 'func', 'var', 'const', 'type', 'struct', 'interface', 'map', 'chan', 'go', 'defer',
      'select', 'range', 'return', 'if', 'else', 'for', 'switch', 'case', 'default', 'break', 'continue',
      'nil', 'true', 'false', 'error', 'string', 'int', 'int64', 'float64', 'bool', 'byte', 'make', 'len', 'append', 'cap', 'fmt'].map((k) => ({
      label: k, type: 'keyword' as const, detail: 'Go',
    })),
    snippetCompletion('package main\n\nimport "fmt"\n\nfunc main() {\n\tfmt.Println("${1:Hello, Go!}")\n}', { label: 'gomain', type: 'function', detail: 'Go main()' }),
    snippetCompletion('if err != nil {\n\treturn ${1:err}\n}', { label: 'iferr', type: 'keyword', detail: 'if err != nil' }),
  ],
  java: [
    ...['package', 'import', 'public', 'private', 'protected', 'class', 'interface', 'enum', 'extends', 'implements',
      'static', 'final', 'void', 'int', 'long', 'double', 'boolean', 'char', 'String', 'var', 'new', 'return',
      'if', 'else', 'for', 'while', 'switch', 'case', 'try', 'catch', 'finally', 'throw', 'throws', 'null', 'true', 'false',
      'List', 'ArrayList', 'Map', 'HashMap', 'Optional', 'System'].map((k) => ({
      label: k, type: 'keyword' as const, detail: 'Java',
    })),
    snippetCompletion('System.out.println(${1:value});', { label: 'sout', type: 'function', detail: 'System.out.println(...)' }),
    snippetCompletion('public static void main(String[] args) {\n  ${1}\n}', { label: 'psvm', type: 'function', detail: 'Java main()' }),
  ],
  kotlin: [
    ...['package', 'import', 'fun', 'val', 'var', 'class', 'data', 'sealed', 'object', 'interface', 'enum',
      'override', 'open', 'private', 'internal', 'return', 'if', 'else', 'when', 'for', 'in', 'while',
      'null', 'true', 'false', 'suspend', 'println', 'listOf', 'mutableListOf', 'mapOf', 'String', 'Int', 'Boolean'].map((k) => ({
      label: k, type: 'keyword' as const, detail: 'Kotlin',
    })),
    snippetCompletion('fun main() {\n    println("${1:Hello, Kotlin!}")\n}', { label: 'ktmain', type: 'function', detail: 'Kotlin main()' }),
  ],
  swift: [
    ...['import', 'func', 'var', 'let', 'struct', 'class', 'enum', 'protocol', 'extension', 'guard', 'defer',
      'return', 'if', 'else', 'switch', 'case', 'for', 'in', 'while', 'try', 'catch', 'throw', 'throws',
      'async', 'await', 'nil', 'true', 'false', 'self', 'Self', 'print', 'String', 'Int', 'Double', 'Bool'].map((k) => ({
      label: k, type: 'keyword' as const, detail: 'Swift',
    })),
  ],
  dart: [
    ...['import', 'void', 'main', 'class', 'extends', 'implements', 'mixin', 'var', 'final', 'const', 'late',
      'async', 'await', 'Future', 'Stream', 'List', 'Map', 'Set', 'String', 'int', 'double', 'bool', 'dynamic',
      'return', 'if', 'else', 'for', 'while', 'switch', 'case', 'null', 'true', 'false', 'print'].map((k) => ({
      label: k, type: 'keyword' as const, detail: 'Dart',
    })),
  ],
  php: [
    ...['<?php', 'namespace', 'use', 'class', 'interface', 'trait', 'function', 'public', 'private', 'protected',
      'static', 'return', 'if', 'elseif', 'else', 'foreach', 'for', 'while', 'switch', 'case', 'try', 'catch',
      'echo', 'print_r', 'var_dump', 'array', 'match', 'fn', 'null', 'true', 'false'].map((k) => ({
      label: k, type: 'keyword' as const, detail: 'PHP',
    })),
  ],
  ruby: [
    ...['def', 'end', 'class', 'module', 'include', 'extend', 'attr_accessor', 'attr_reader', 'require', 'require_relative',
      'if', 'elsif', 'else', 'unless', 'case', 'when', 'while', 'until', 'do', 'yield', 'return', 'begin', 'rescue', 'ensure',
      'puts', 'print', 'p', 'nil', 'true', 'false', 'self'].map((k) => ({
      label: k, type: 'keyword' as const, detail: 'Ruby',
    })),
  ],
  lua: [
    ...['local', 'function', 'end', 'if', 'then', 'elseif', 'else', 'for', 'in', 'do', 'while', 'repeat', 'until',
      'return', 'break', 'and', 'or', 'not', 'nil', 'true', 'false', 'print', 'pairs', 'ipairs', 'table', 'string', 'math'].map((k) => ({
      label: k, type: 'keyword' as const, detail: 'Lua',
    })),
  ],
  shell: [
    ...['#!/usr/bin/env bash', 'if', 'then', 'elif', 'else', 'fi', 'for', 'in', 'do', 'done', 'while', 'case', 'esac',
      'function', 'local', 'export', 'echo', 'printf', 'read', 'exit', 'return', 'set -euo pipefail', 'cd', 'ls', 'grep', 'sed', 'awk', 'curl', 'git'].map((k) => ({
      label: k, type: 'keyword' as const, detail: 'Shell / Bash',
    })),
  ],
  powershell: [
    ...['param', 'function', 'if', 'elseif', 'else', 'foreach', 'for', 'while', 'switch', 'return', 'try', 'catch',
      'Write-Host', 'Write-Output', 'Get-ChildItem', 'Get-Content', 'Set-Content', 'Invoke-RestMethod', '$true', '$false', '$null'].map((k) => ({
      label: k, type: 'keyword' as const, detail: 'PowerShell',
    })),
  ],
  dockerfile: [
    ...['FROM', 'WORKDIR', 'COPY', 'ADD', 'RUN', 'ENV', 'ARG', 'EXPOSE', 'VOLUME', 'USER', 'LABEL', 'CMD', 'ENTRYPOINT', 'HEALTHCHECK'].map((k) => ({
      label: k, type: 'keyword' as const, detail: 'Dockerfile',
    })),
  ],
  cmake: [
    ...['cmake_minimum_required', 'project', 'add_executable', 'add_library', 'target_link_libraries', 'target_include_directories',
      'set', 'option', 'if', 'else', 'endif', 'foreach', 'find_package', 'message', 'CMAKE_CXX_STANDARD'].map((k) => ({
      label: k, type: 'keyword' as const, detail: 'CMake',
    })),
  ],
  r: [
    ...['function', 'if', 'else', 'for', 'in', 'while', 'repeat', 'break', 'next', 'return', 'library', 'require',
      'TRUE', 'FALSE', 'NULL', 'NA', 'print', 'cat', 'c', 'list', 'data.frame', 'ggplot'].map((k) => ({
      label: k, type: 'keyword' as const, detail: 'R',
    })),
  ],
  julia: [
    ...['function', 'end', 'struct', 'mutable', 'module', 'using', 'import', 'export', 'if', 'elseif', 'else',
      'for', 'in', 'while', 'return', 'println', 'nothing', 'true', 'false'].map((k) => ({
      label: k, type: 'keyword' as const, detail: 'Julia',
    })),
  ],
  haskell: [
    ...['module', 'import', 'qualified', 'where', 'let', 'in', 'case', 'of', 'if', 'then', 'else', 'data', 'type',
      'newtype', 'class', 'instance', 'deriving', 'do', 'return', 'putStrLn', 'map', 'filter', 'foldl', 'foldr'].map((k) => ({
      label: k, type: 'keyword' as const, detail: 'Haskell',
    })),
  ],
  scala: [
    ...['package', 'import', 'object', 'class', 'case', 'trait', 'extends', 'with', 'def', 'val', 'var', 'lazy',
      'if', 'else', 'match', 'for', 'yield', 'while', 'return', 'println', 'Option', 'Some', 'None', 'Seq', 'Map'].map((k) => ({
      label: k, type: 'keyword' as const, detail: 'Scala',
    })),
  ],
};

export interface ExtractedSymbols {
  locals: Array<{ name: string; kind: Completion['type']; detail: string; line: number }>;
  exports: Array<{ name: string; kind: Completion['type']; detail: string; line: number }>;
  varTypes: Map<string, string>;
  typeMembers: Map<string, MemberItem[]>;
}

export function extractSymbolsFromCode(code: string): ExtractedSymbols {
  const locals: ExtractedSymbols['locals'] = [];
  const exports: ExtractedSymbols['exports'] = [];
  const varTypes = new Map<string, string>();
  const typeMembers = new Map<string, MemberItem[]>();
  const seen = new Set<string>();
  const lines = code.split('\n');

  const addLocal = (name: string, kind: Completion['type'], detail: string, line: number, isExport = false) => {
    if (!name || seen.has(`${kind}:${name}`)) return;
    seen.add(`${kind}:${name}`);
    locals.push({ name, kind, detail, line });
    if (isExport) {
      exports.push({ name, kind, detail, line });
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineNo = i + 1;

    // JS/TS/PHP export function / function
    const fnMatch = line.match(/^\s*(export\s+(?:default\s+)?)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*(\([^)]*\))/);
    if (fnMatch) {
      addLocal(fnMatch[2], 'function', `function ${fnMatch[2]}${fnMatch[3]}`, lineNo, Boolean(fnMatch[1]));
    }

    // class / interface / type / enum / struct / trait / namespace
    const clsMatch = line.match(/^\s*(?:export\s+)?(?:public\s+|private\s+|protected\s+|internal\s+|data\s+|sealed\s+|abstract\s+)?(class|interface|type|enum|struct|trait|namespace)\s+([A-Za-z_$][\w$]*)/);
    if (clsMatch) {
      const kw = clsMatch[1];
      const kind = kw === 'class' || kw === 'struct' ? 'class' : kw === 'interface' || kw === 'trait' ? 'interface' : 'type';
      addLocal(clsMatch[2], kind, `${kw} ${clsMatch[2]}`, lineNo, /^\s*export\b/.test(line));

      if (kw === 'interface' || kw === 'class' || kw === 'struct') {
        const members: MemberItem[] = [];
        for (let j = i + 1; j < Math.min(lines.length, i + 45); j++) {
          const bodyLine = lines[j].trim();
          if (bodyLine.startsWith('}')) break;
          const propMatch = bodyLine.match(/^(?:readonly\s+|public\s+|private\s+)?([A-Za-z_$][\w$]*)\s*\??\s*:\s*([^;]+)/);
          if (propMatch) {
            members.push({
              label: propMatch[1],
              type: 'property',
              detail: propMatch[2].trim(),
              info: `${clsMatch[2]}.${propMatch[1]}`,
            });
          } else {
            const methodMatch = bodyLine.match(/^(?:async\s+)?([A-Za-z_$][\w$]*)\s*(\([^)]*\))/);
            if (methodMatch && methodMatch[1] !== 'constructor') {
              members.push({
                label: methodMatch[1],
                type: 'method',
                detail: `${methodMatch[1]}${methodMatch[2]}`,
                info: `${clsMatch[2]}.${methodMatch[1]}()`,
              });
            }
          }
        }
        if (members.length > 0) {
          typeMembers.set(clsMatch[2], members);
        }
      }
    }

    // Python / Ruby / Kotlin / Rust / Go / Swift / Scala / Julia function defs
    const multiFnMatch = line.match(/^\s*(?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?(?:def|fn|func|fun)\s+(?:\([^)]*\)\s+)?([A-Za-z_]\w*)\s*(?:<[^>]+>)?\s*\(/);
    if (multiFnMatch) {
      addLocal(multiFnMatch[1], 'function', line.trim().slice(0, 60), lineNo);
    }

    // C / C++ / Java / C# / Dart function definitions (excluding control flow keywords)
    const cStyleFnMatch = line.match(/^\s*(?:(?:public|private|protected|static|inline|virtual|constexpr|override|extern|async)\s+)*(?:[\w:<>&*\[\]]+\s+)+([A-Za-z_]\w*)\s*\([^;]*\)\s*(?:const\s*)?(?:override\s*)?\{?\s*$/);
    if (cStyleFnMatch && !/^(if|for|while|switch|catch|return|else)$/.test(cStyleFnMatch[1])) {
      addLocal(cStyleFnMatch[1], 'function', line.trim().replace(/\{$/, '').trim(), lineNo);
    }

    // const / let / var with type inference
    const varMatch = line.match(
      /^\s*(export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)(?:\s*:\s*([A-Za-z_$][\w$<>\[\]]*))?\s*(?:=\s*(.+))?/,
    );
    if (varMatch) {
      const isExport = Boolean(varMatch[1]);
      const name = varMatch[2];
      const explicitType = varMatch[3];
      const rhs = (varMatch[4] || '').trim();

      let inferred = explicitType || '';
      if (!inferred && rhs) {
        if (rhs.startsWith('[')) inferred = 'array';
        else if (rhs.startsWith('"') || rhs.startsWith("'") || rhs.startsWith('`')) inferred = 'string';
        else if (/^new\s+Map\b/.test(rhs)) inferred = 'map';
        else if (/^new\s+Set\b/.test(rhs)) inferred = 'set';
        else if (/^new\s+Promise\b/.test(rhs)) inferred = 'promise';
        else if (/^(?:await\s+)?fetch\s*\(/.test(rhs)) inferred = 'response';
        else if (/^document\.querySelector\b/.test(rhs) || /^document\.getElementById\b/.test(rhs)) inferred = 'element';
        else if (/^(?:async\s*)?\([^)]*\)\s*=>/.test(rhs)) inferred = 'function';
      }
      if (inferred) {
        varTypes.set(name, inferred);
      }
      addLocal(name, inferred === 'function' ? 'function' : 'variable', inferred || 'variable', lineNo, isExport);
    }

    // Named imports
    const importMatch = line.match(/^\s*import\s+(?:type\s+)?\{([^}]+)\}\s+from\s+['"]([^'"]+)['"]/);
    if (importMatch) {
      const names = importMatch[1].split(',').map((s) => s.trim().split(/\s+as\s+/).pop()!.trim());
      for (const n of names) {
        if (n) addLocal(n, 'variable', `imported from "${importMatch[2]}"`, lineNo);
      }
    }
  }

  return { locals, exports, varTypes, typeMembers };
}

export function extractDocumentSymbols(code: string, lang: EditorLanguage): DocumentSymbol[] {
  const symbols: DocumentSymbol[] = [];
  const lines = code.split('\n');

  if (lang === 'markdown') {
    for (let i = 0; i < lines.length; i++) {
      const m = lines[i].match(/^(#{1,4})\s+(.+)/);
      if (m) {
        symbols.push({
          name: m[2].trim(),
          kind: 'heading',
          line: i + 1,
          detail: `H${m[1].length}`,
        });
      }
    }
    return symbols;
  }

  if (lang === 'css' || lang === 'scss' || lang === 'sass' || lang === 'less' || lang === 'stylus') {
    for (let i = 0; i < lines.length; i++) {
      const m = lines[i].match(/^\s*([.#@]?[A-Za-z0-9_-][^{]*)\s*\{/);
      if (m) {
        symbols.push({
          name: m[1].trim(),
          kind: 'rule',
          line: i + 1,
        });
      }
    }
    return symbols;
  }

  const parsed = extractSymbolsFromCode(code);
  for (const item of parsed.locals) {
    if (item.kind === 'function' || item.kind === 'class' || item.kind === 'interface' || item.kind === 'type') {
      symbols.push({
        name: item.name,
        kind: item.kind,
        line: item.line,
        detail: item.detail,
      });
    }
  }
  return symbols;
}

export function expandEmmetAbbreviation(abbr: string): string | null {
  const trimmed = abbr.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;
  if (trimmed === '!' || trimmed === 'html:5') {
    return [
      '<!DOCTYPE html>',
      '<html lang="ja">',
      '<head>',
      '  <meta charset="UTF-8" />',
      '  <meta name="viewport" content="width=device-width, initial-scale=1.0" />',
      '  <title>Document</title>',
      '</head>',
      '<body>',
      '  ',
      '</body>',
      '</html>',
    ].join('\n');
  }

  // Match simple tags like div.card#main or ul>li*3
  const segments = trimmed.split('>');
  if (segments.length > 4) return null;
  const tagPattern = /^([a-zA-Z][a-zA-Z0-9-]*)?((?:[.#][a-zA-Z0-9_-]+)*)(?:\*(\d+))?$/;
  const parsed: Array<{ tag: string; id?: string; classes: string[]; count: number }> = [];

  for (const seg of segments) {
    const m = seg.match(tagPattern);
    if (!m) return null;
    const tag = m[1] || (m[2] ? 'div' : '');
    if (!tag) return null;
    let id: string | undefined;
    const classes: string[] = [];
    if (m[2]) {
      const tokens = m[2].match(/[.#][a-zA-Z0-9_-]+/g) || [];
      for (const tok of tokens) {
        if (tok.startsWith('#')) id = tok.slice(1);
        else if (tok.startsWith('.')) classes.push(tok.slice(1));
      }
    }
    const count = m[3] ? Math.min(20, Math.max(1, Number(m[3]))) : 1;
    parsed.push({ tag, id, classes, count });
  }

  const renderNode = (idx: number, indent: number): string => {
    const node = parsed[idx];
    const pad = '  '.repeat(indent);
    const attrs: string[] = [];
    if (node.id) attrs.push(`id="${node.id}"`);
    if (node.classes.length > 0) attrs.push(`class="${node.classes.join(' ')}"`);
    const attrStr = attrs.length > 0 ? ` ${attrs.join(' ')}` : '';
    const voidTags = new Set(['img', 'input', 'br', 'hr', 'meta', 'link']);

    const lines: string[] = [];
    for (let c = 0; c < node.count; c++) {
      if (voidTags.has(node.tag.toLowerCase())) {
        lines.push(`${pad}<${node.tag}${attrStr} />`);
      } else if (idx === parsed.length - 1) {
        lines.push(`${pad}<${node.tag}${attrStr}></${node.tag}>`);
      } else {
        lines.push(`${pad}<${node.tag}${attrStr}>`);
        lines.push(renderNode(idx + 1, indent + 1));
        lines.push(`${pad}</${node.tag}>`);
      }
    }
    return lines.join('\n');
  };

  return renderNode(0, 0);
}

export function createWorkspaceCompletionSource(
  getLanguage: () => EditorLanguage,
  getCurrentPath: () => string,
  getWorkspaceFiles: () => WorkspaceFileInfo[],
) {
  return (context: CompletionContext): CompletionResult | null => {
    const lang = getLanguage();
    const currentPath = getCurrentPath();
    const files = getWorkspaceFiles();
    const docText = context.state.doc.toString();
    const lineObj = context.state.doc.lineAt(context.pos);
    const textBeforeOnLine = lineObj.text.slice(0, context.pos - lineObj.from);

    // 1. JS / TS / JSX / TSX
    if (lang === 'typescript' || lang === 'tsx' || lang === 'javascript' || lang === 'jsx') {
      // 1a. Relative import path completion: from './...'
      const pathMatch = textBeforeOnLine.match(/(?:from|import)\s+['"](\.[^'"]*)$/);
      if (pathMatch) {
        const prefix = pathMatch[1];
        const fromPos = context.pos - prefix.length;
        const options: Completion[] = files
          .filter((f) => normalizePath(f.path) !== normalizePath(currentPath))
          .map((f) => {
            const rel = computeRelativePath(currentPath, f.path);
            const stripped = rel.replace(/\.(ts|tsx|js|jsx|mts|mjs)$/, '');
            return {
              label: stripped,
              type: 'namespace',
              detail: f.path,
              info: 'ワークスペース内のモジュール',
            };
          });
        return { from: fromPos, options, validFor: /^[^'"]*$/ };
      }

      // 1b. Named import completion: import { ... } from './file'
      const namedImportMatch = lineObj.text.match(/import\s+\{([^}]*)\}\s+from\s+['"]([^'"]+)['"]/);
      if (namedImportMatch) {
        const targetPath = resolveRelativeImportPath(
          currentPath,
          namedImportMatch[2],
          files.map((f) => f.path),
        );
        if (targetPath) {
          const targetFile = files.find((f) => normalizePath(f.path) === targetPath);
          if (targetFile) {
            const word = context.matchBefore(/[A-Za-z_$][\w$]*/);
            const syms = extractSymbolsFromCode(targetFile.content);
            const options: Completion[] = syms.exports.map((e) => ({
              label: e.name,
              type: e.kind,
              detail: `${e.detail} (${targetPath})`,
            }));
            return {
              from: word ? word.from : context.pos,
              options,
              validFor: /^[A-Za-z_$][\w$]*$/,
            };
          }
        }
      }

      // 1c. Dot member completion: obj.method
      const dotMatch = textBeforeOnLine.match(/([A-Za-z_$][\w$]*)\.\s*([A-Za-z_$][\w$]*)?$/);
      if (dotMatch) {
        const receiver = dotMatch[1];
        const partial = dotMatch[2] || '';
        const fromPos = context.pos - partial.length;
        const parsed = extractSymbolsFromCode(docText);

        let memberList: MemberItem[] | undefined;
        const lower = receiver.toLowerCase();
        if (JS_STDLIB_MEMBERS[lower]) {
          memberList = JS_STDLIB_MEMBERS[lower];
        } else if (parsed.varTypes.has(receiver)) {
          const inferred = parsed.varTypes.get(receiver)!;
          const cleanType = inferred.replace(/<.*>$/, '').replace(/\[\]$/, 'array').toLowerCase();
          memberList =
            parsed.typeMembers.get(inferred) ||
            JS_STDLIB_MEMBERS[cleanType] ||
            (inferred.endsWith('[]') ? JS_STDLIB_MEMBERS.array : undefined);
        }

        // Also check imported interfaces/classes across workspace
        if (!memberList) {
          for (const f of files) {
            if (f.path === currentPath) continue;
            const otherSyms = extractSymbolsFromCode(f.content);
            const tName = parsed.varTypes.get(receiver);
            if (tName && otherSyms.typeMembers.has(tName)) {
              memberList = otherSyms.typeMembers.get(tName);
              break;
            }
          }
        }

        if (memberList && memberList.length > 0) {
          return {
            from: fromPos,
            options: memberList.map((m) => ({
              label: m.label,
              type: m.type,
              detail: m.detail,
              info: m.info,
              apply: m.apply,
            })),
            validFor: /^[A-Za-z_$][\w$]*$/,
          };
        }
      }

      // 1c-bis. JSX / TSX tag auto-completion on '<'
      if (lang === 'tsx' || lang === 'jsx') {
        const jsxTagMatch = textBeforeOnLine.match(/<([a-zA-Z][\w]*)?$/);
        if (jsxTagMatch) {
          const partial = jsxTagMatch[1] || '';
          const fromPos = context.pos - partial.length;
          const tags = ['div', 'span', 'button', 'input', 'form', 'section', 'header', 'main', 'footer', 'ul', 'li', 'p', 'h1', 'h2', 'a', 'img'];
          return {
            from: fromPos,
            options: tags.map((t) => ({
              label: t,
              type: 'type',
              detail: `JSX <${t}>`,
              apply: `${t}>`,
            })),
            validFor: /^[a-zA-Z][\w]*$/,
          };
        }
      }

      // 1d. Standard identifier & snippet completion
      const word = context.matchBefore(/[A-Za-z_$][\w$]*/);
      if (!word && !context.explicit) return null;

      const parsed = extractSymbolsFromCode(docText);
      const options: Completion[] = [];
      const added = new Set<string>();

      for (const s of parsed.locals) {
        if (!added.has(s.name)) {
          added.add(s.name);
          options.push({
            label: s.name,
            type: s.kind,
            detail: `${s.detail} (L${s.line})`,
            boost: 20,
          });
        }
      }

      // Exported symbols from other workspace files
      for (const f of files) {
        if (normalizePath(f.path) === normalizePath(currentPath)) continue;
        const otherSyms = extractSymbolsFromCode(f.content);
        for (const exp of otherSyms.exports) {
          if (!added.has(exp.name)) {
            added.add(exp.name);
            options.push({
              label: exp.name,
              type: exp.kind,
              detail: `export · ${f.path}`,
              boost: 10,
            });
          }
        }
      }

      for (const rc of REACT_COMPLETIONS) {
        if (!added.has(rc.label)) {
          added.add(rc.label);
          options.push(rc);
        }
      }

      for (const snip of JS_SNIPPETS) {
        options.push(snip);
      }

      for (const kw of JS_TS_KEYWORDS) {
        if (!added.has(kw)) {
          added.add(kw);
          options.push({ label: kw, type: 'keyword', boost: -5 });
        }
      }

      return {
        from: word ? word.from : context.pos,
        options,
        validFor: /^[A-Za-z_$][\w$]*$/,
      };
    }

    // 2. HTML / Vue Emmet expansion & <tag completion
    if (lang === 'html' || lang === 'vue') {
      const tagMatch = textBeforeOnLine.match(/<([a-zA-Z][\w-]*)?$/);
      if (tagMatch) {
        const partial = tagMatch[1] || '';
        const fromPos = context.pos - partial.length;
        const htmlTags = [
          ...(lang === 'vue' ? ['template', 'script', 'style', 'transition'] : []),
          'div', 'span', 'p', 'a', 'button', 'input', 'form', 'label', 'select', 'option',
          'section', 'header', 'nav', 'main', 'footer', 'article', 'aside', 'ul', 'ol', 'li',
          'h1', 'h2', 'h3', 'img', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'script', 'style', 'link', 'meta',
        ];
        return {
          from: fromPos,
          options: htmlTags.map((t) => ({
            label: t,
            type: 'type',
            detail: `${lang === 'vue' ? 'Vue / ' : ''}HTML <${t}>`,
          })),
          validFor: /^[a-zA-Z][\w-]*$/,
        };
      }

      const emmetWord = context.matchBefore(/[a-zA-Z!][a-zA-Z0-9.#>*:-]*/);
      if (emmetWord) {
        const expanded = expandEmmetAbbreviation(emmetWord.text);
        if (expanded && (emmetWord.text.includes('>') || emmetWord.text.includes('.') || emmetWord.text.includes('#') || emmetWord.text.includes('*') || emmetWord.text === '!' || emmetWord.text === 'html:5')) {
          return {
            from: emmetWord.from,
            options: [
              {
                label: emmetWord.text,
                type: 'text',
                detail: 'Emmet 展開',
                info: expanded,
                apply: expanded,
                boost: 50,
              },
            ],
          };
        }
      }
      return null;
    }

    // 3. CSS / SCSS / Sass / Less / Stylus completions
    if (lang === 'css' || lang === 'scss' || lang === 'sass' || lang === 'less' || lang === 'stylus') {
      const cssVars = new Set<string>();
      for (const f of files) {
        if (/\.(css|scss|sass|less)$/i.test(f.path)) {
          const matches = f.content.matchAll(/(--[a-zA-Z0-9_-]+)\s*:/g);
          for (const m of matches) cssVars.add(m[1]);
        }
      }

      const valMatch = textBeforeOnLine.match(/:\s*([a-zA-Z0-9_-]*)$/);
      if (valMatch) {
        const partial = valMatch[1] || '';
        const fromPos = context.pos - partial.length;
        const commonValues = [
          'flex', 'grid', 'block', 'inline-flex', 'none', 'center', 'space-between',
          'flex-start', 'flex-end', 'stretch', 'column', 'row', 'relative', 'absolute',
          'fixed', 'sticky', 'hidden', 'auto', 'pointer', '100%', '1rem', '0 auto',
        ];
        return {
          from: fromPos,
          options: [
            ...commonValues.map((v) => ({ label: v, type: 'keyword' as const, detail: 'CSS 値' })),
            ...Array.from(cssVars).map((v) => ({
              label: `var(${v})`,
              type: 'variable' as const,
              detail: 'CSS カスタムプロパティ',
            })),
          ],
          validFor: /^[a-zA-Z0-9_-]*$/,
        };
      }

      const word = context.matchBefore(/[a-zA-Z-@][a-zA-Z0-9_-]*/);
      if (!word && !context.explicit) return null;

      const options: Completion[] = [
        ...CSS_PROPERTIES.map((p) => ({
          label: `${p.label}: `,
          type: 'property' as const,
          detail: p.detail,
        })),
        ...Array.from(cssVars).map((v) => ({
          label: `var(${v})`,
          type: 'variable' as const,
          detail: 'CSS カスタムプロパティ',
        })),
      ];

      return {
        from: word ? word.from : context.pos,
        options,
      };
    }

    // 4. C / C++ / Objective-C (preprocessor #, std::, keywords, snippets, locals)
    if (lang === 'cpp' || lang === 'c' || lang === 'objectivec') {
      const preMatch = textBeforeOnLine.match(/^\s*(#[a-zA-Z]*)$/);
      if (preMatch) {
        return {
          from: context.pos - preMatch[1].length,
          options: CPP_PREPROCESSOR_ITEMS,
          validFor: /^#[a-zA-Z0-9_]*$/,
        };
      }

      const stdMatch = textBeforeOnLine.match(/\bstd::([a-zA-Z0-9_]*)$/);
      if (stdMatch) {
        return {
          from: context.pos - stdMatch[1].length,
          options: CPP_STD_MEMBERS,
          validFor: /^[a-zA-Z0-9_]*$/,
        };
      }

      const word = context.matchBefore(/[A-Za-z_]\w*/);
      if (!word && !context.explicit) return null;
      const parsed = extractSymbolsFromCode(docText);
      const localWords = collectDocumentWords(docText, word?.text);
      const options: Completion[] = [
        ...parsed.locals.map((s) => ({ label: s.name, type: s.kind, detail: s.detail, boost: 20 })),
        ...CPP_ITEMS,
        ...localWords,
      ];
      return {
        from: word ? word.from : context.pos,
        options,
        validFor: /^[A-Za-z_]\w*$/,
      };
    }

    // 5. Python
    if (lang === 'python') {
      const word = context.matchBefore(/[A-Za-z_]\w*/);
      if (!word && !context.explicit) return null;
      const parsed = extractSymbolsFromCode(docText);
      const options: Completion[] = [
        ...parsed.locals.map((s) => ({ label: s.name, type: s.kind, detail: s.detail, boost: 15 })),
        ...PYTHON_ITEMS,
        ...collectDocumentWords(docText, word?.text),
      ];
      return {
        from: word ? word.from : context.pos,
        options,
        validFor: /^[A-Za-z_]\w*$/,
      };
    }

    // 6. SQL
    if (lang === 'sql') {
      const word = context.matchBefore(/[A-Za-z_]\w*/);
      if (!word && !context.explicit) return null;
      return {
        from: word ? word.from : context.pos,
        options: SQL_ITEMS,
      };
    }

    // 7. JSON (package.json / tsconfig.json helpers)
    if (lang === 'json') {
      const word = context.matchBefore(/"?[a-zA-Z0-9_-]*/);
      if (!word && !context.explicit) return null;
      const baseName = currentPath.split('/').pop()?.toLowerCase() || '';
      const keys =
        baseName === 'package.json'
          ? ['"name": ""', '"version": "1.0.0"', '"scripts": {}', '"dependencies": {}', '"devDependencies": {}', '"type": "module"']
          : baseName === 'tsconfig.json'
            ? ['"compilerOptions": {}', '"target": "ES2022"', '"module": "ESNext"', '"strict": true', '"jsx": "react-jsx"']
            : [];
      if (keys.length === 0) return null;
      return {
        from: word ? word.from : context.pos,
        options: keys.map((k) => ({ label: k, type: 'property' })),
      };
    }

    // 8. All other languages: language-specific keywords + extracted symbols + document words
    if (lang !== 'plaintext' && lang !== 'markdown' && lang !== 'diff') {
      const word = context.matchBefore(/[A-Za-z_$@][A-Za-z0-9_$-]*/);
      if (!word && !context.explicit) return null;
      const parsed = extractSymbolsFromCode(docText);
      const langKeywords = LANGUAGE_KEYWORD_MAP[lang] || [];
      const docWords = collectDocumentWords(docText, word?.text);
      const options: Completion[] = [
        ...parsed.locals.map((s) => ({ label: s.name, type: s.kind, detail: s.detail, boost: 18 })),
        ...langKeywords,
        ...docWords,
      ];
      if (options.length === 0) return null;
      return {
        from: word ? word.from : context.pos,
        options,
        validFor: /^[A-Za-z_$@][A-Za-z0-9_$-]*$/,
      };
    }

    return null;
  };
}

function collectDocumentWords(docText: string, currentWord?: string): Completion[] {
  const seen = new Set<string>();
  const matches = docText.match(/\b[A-Za-z_][A-Za-z0-9_]{2,}\b/g) || [];
  const results: Completion[] = [];
  for (const w of matches) {
    if (w === currentWord || seen.has(w)) continue;
    seen.add(w);
    results.push({ label: w, type: 'text', detail: 'ファイル内の識別子', boost: -10 });
    if (results.length >= 60) break;
  }
  return results;
}

function computeRelativePath(fromFile: string, toFile: string): string {
  const fromParts = normalizePath(fromFile).split('/').slice(0, -1);
  const toParts = normalizePath(toFile).split('/');
  let common = 0;
  while (common < fromParts.length && common < toParts.length && fromParts[common] === toParts[common]) {
    common += 1;
  }
  const ups = fromParts.length - common;
  const relParts = [...Array(ups).fill('..'), ...toParts.slice(common)];
  const joined = relParts.join('/');
  return joined.startsWith('.') ? joined : `./${joined}`;
}

export function createHoverTooltip(
  getLanguage: () => EditorLanguage,
  getCurrentPath: () => string,
  getWorkspaceFiles: () => WorkspaceFileInfo[],
) {
  return (view: EditorView, pos: number): Tooltip | null => {
    const lang = getLanguage();
    const { from, to, text } = view.state.doc.lineAt(pos);
    let start = pos;
    let end = pos;
    while (start > from && /[\w$]/.test(text[start - from - 1])) start--;
    while (end < to && /[\w$]/.test(text[end - from])) end++;
    if (start === end) return null;

    const word = text.slice(start - from, end - from);
    const fullText = view.state.doc.toString();
    const parsed = extractSymbolsFromCode(fullText);

    let title = '';
    let desc = '';

    const local = parsed.locals.find((s) => s.name === word);
    if (local) {
      title = local.detail;
      desc = `現在のファイル (行 ${local.line})`;
    }

    if (!title && (lang === 'typescript' || lang === 'tsx' || lang === 'javascript' || lang === 'jsx')) {
      const reactHit = REACT_COMPLETIONS.find((r) => r.label === word);
      if (reactHit) {
        title = `${reactHit.label}${reactHit.detail || ''}`;
        desc = String(reactHit.info || '');
      }
      if (!title) {
        for (const group of Object.values(JS_STDLIB_MEMBERS)) {
          const hit = group.find((m) => m.label === word);
          if (hit) {
            title = `${hit.label}: ${hit.detail}`;
            desc = hit.info;
            break;
          }
        }
      }
    }

    if (!title && (lang === 'cpp' || lang === 'c')) {
      const stdHit = CPP_STD_MEMBERS.find((m) => m.label === word);
      if (stdHit) {
        title = `std::${stdHit.label}${stdHit.detail ? ` — ${stdHit.detail}` : ''}`;
        desc = String(stdHit.info || 'C++ 標準ライブラリ');
      }
    }

    if (!title) {
      const currentPath = getCurrentPath();
      for (const f of getWorkspaceFiles()) {
        if (normalizePath(f.path) === normalizePath(currentPath)) continue;
        const other = extractSymbolsFromCode(f.content);
        const exp = other.exports.find((e) => e.name === word);
        if (exp) {
          title = `export ${exp.detail}`;
          desc = `${f.path} (行 ${exp.line})`;
          break;
        }
      }
    }

    if (!title) return null;

    return {
      pos: start,
      end,
      above: true,
      create() {
        const dom = document.createElement('div');
        dom.className =
          'px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 shadow-lg max-w-xs';
        const sigEl = document.createElement('div');
        sigEl.className = 'font-mono font-semibold text-blue-600 dark:text-blue-400 break-words';
        sigEl.textContent = title;
        dom.appendChild(sigEl);
        if (desc) {
          const descEl = document.createElement('div');
          descEl.className = 'mt-1 text-slate-600 dark:text-slate-400';
          descEl.textContent = desc;
          dom.appendChild(descEl);
        }
        return { dom };
      },
    };
  };
}

export function runSyntaxDiagnostics(
  view: EditorView,
  lang: EditorLanguage,
): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  const docText = view.state.doc.toString();

  if (lang === 'json' && docText.trim().length > 0) {
    try {
      JSON.parse(docText);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'JSON 構文エラー';
      let pos = 0;
      const posMatch = message.match(/position\s+(\d+)/i);
      if (posMatch) {
        pos = Math.min(docText.length, Number(posMatch[1]));
      }
      diagnostics.push({
        from: pos,
        to: Math.min(docText.length, pos + 1),
        severity: 'error',
        message: `JSONエラー: ${message}`,
      });
    }
    return diagnostics;
  }

  // Lezer incremental AST syntax error detection (works for TS, JS, C/C++, Java, Go, PHP, Python, Rust, SQL, HTML, CSS/SCSS/Less, Vue, XML, YAML)
  const tree = syntaxTree(view.state);
  tree.cursor().iterate((node) => {
    if (node.type.isError && diagnostics.length < 25) {
      const from = node.from;
      const to = Math.max(node.to, Math.min(docText.length, from + 1));
      diagnostics.push({
        from,
        to,
        severity: 'error',
        message: '構文エラーの可能性があります',
      });
    }
  });

  return diagnostics;
}
