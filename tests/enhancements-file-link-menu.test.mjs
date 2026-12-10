/**
 * tests/enhancements-file-link-menu.test.mjs
 * Tests for local file-link right-click menu path parsing, URL roundtrip & DOM guards.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const FILE_CTX_PATH = path.join(ROOT, 'enhancements', 'ui', 'file-link-context-menu.js');

const require = createRequire(import.meta.url);
const fileCtx = require(FILE_CTX_PATH);

function makeMockNode(opts) {
  const attrs = Object.assign({}, opts.attrs || {});
  const node = {
    nodeType: opts.nodeType || 1,
    tagName: opts.tagName || 'DIV',
    className: opts.className || '',
    isContentEditable: Boolean(opts.isContentEditable),
    textContent: opts.textContent || '',
    parentElement: opts.parentElement || null,
    getAttribute: (name) => (Object.prototype.hasOwnProperty.call(attrs, name) ? attrs[name] : null),
  };
  if (opts.reactProps) {
    node.__reactProps$test = opts.reactProps;
  }
  return node;
}

test('normalizeClientWinPath and winPathToFileUrl handle spaces, hashes, line numbers and CJK', () => {
  const roundtripCases = [
    'C:\\Users\\dev\\workspace\\demo\\setup-guide.bat',
    'C:\\Program Files (x86)\\My App (1)\\test#1%20notes.md',
    'C:\\work\\folder with spaces\\note (v2).txt',
    'C:\\',
  ];
  for (const expected of roundtripCases) {
    const fileUrl = fileCtx.winPathToFileUrl(expected);
    assert.ok(fileUrl && fileUrl.startsWith('file:///'), `Expected file:/// URL for ${expected}`);
    const decoded = fileURLToPath(fileUrl, { windows: true });
    assert.equal(decoded, expected);
    assert.equal(fileCtx.normalizeClientWinPath(fileUrl), expected);
  }

  assert.equal(
    fileCtx.normalizeClientWinPath('file:///C:/work/dir%20one/test%231.md#L10-L20'),
    'C:\\work\\dir one\\test#1.md'
  );
  assert.equal(fileCtx.normalizeClientWinPath('C:/work/app.js:42:8'), 'C:\\work\\app.js');
  assert.equal(fileCtx.normalizeClientWinPath('C:\\work\\note.md。'), 'C:\\work\\note.md');
  assert.equal(fileCtx.getParentDirPath('C:\\work\\dir\\file.txt'), 'C:\\work\\dir');
  assert.equal(fileCtx.getParentDirPath('C:\\'), 'C:\\');
  assert.equal(fileCtx.winPathToFileUrl('https://example.com/a.md'), null);
});

test('extractLocalPathFromNode extracts from DOM/React props and skips editors', () => {
  const linkNode = makeMockNode({
    tagName: 'A',
    attrs: { href: 'file:///C:/Users/dev/workspace/notes.md#L12' },
    textContent: 'notes.md',
  });
  assert.equal(fileCtx.extractLocalPathFromNode(linkNode), 'C:\\Users\\dev\\workspace\\notes.md');

  const codeChildTextNode = {
    nodeType: 3,
    parentElement: makeMockNode({
      tagName: 'CODE',
      textContent: 'C:\\Users\\dev\\workspace\\test.md',
    }),
  };
  assert.equal(fileCtx.extractLocalPathFromNode(codeChildTextNode), 'C:\\Users\\dev\\workspace\\test.md');

  const dataPathNode = makeMockNode({
    tagName: 'SPAN',
    attrs: { 'data-path': 'C:/work/project/spec.json' },
    textContent: 'spec.json',
  });
  assert.equal(fileCtx.extractLocalPathFromNode(dataPathNode), 'C:\\work\\project\\spec.json');

  const reactPropsNode = makeMockNode({
    tagName: 'BUTTON',
    textContent: 'readme.md',
    reactProps: { uri: 'file:///C:/docs/guide.md' },
  });
  assert.equal(fileCtx.extractLocalPathFromNode(reactPropsNode), 'C:\\docs\\guide.md');

  const editorWrap = makeMockNode({ tagName: 'DIV', isContentEditable: true });
  const editorInner = makeMockNode({
    tagName: 'CODE',
    textContent: 'C:\\should\\not\\intercept.txt',
    parentElement: editorWrap,
  });
  assert.equal(fileCtx.extractLocalPathFromNode(editorInner), null);

  const textareaNode = makeMockNode({ tagName: 'TEXTAREA', attrs: { 'data-path': 'C:\\a\\b.txt' } });
  assert.equal(fileCtx.extractLocalPathFromNode(textareaNode), null);

  const monacoWrap = makeMockNode({ tagName: 'DIV', className: 'monaco-editor vs-dark' });
  const monacoInner = makeMockNode({
    tagName: 'SPAN',
    textContent: 'C:\\monaco\\file.js',
    parentElement: monacoWrap,
  });
  assert.equal(fileCtx.extractLocalPathFromNode(monacoInner), null);

  execFileSync(process.execPath, ['--check', FILE_CTX_PATH], { stdio: 'pipe' });
});
