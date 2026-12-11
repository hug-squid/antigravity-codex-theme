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

test('extractContextTarget distinguishes web URLs from local files and skips prose/internal links', () => {
  const tdWrap = makeMockNode({
    tagName: 'TD',
    textContent: 'Repository: https://github.com/hug-squid/antigravity-codex-theme',
  });
  const inlineCodeUrl = makeMockNode({
    tagName: 'CODE',
    textContent: 'https://github.com/hug-squid/antigravity-codex-theme',
    parentElement: tdWrap,
  });
  assert.equal(fileCtx.extractLocalPathFromNode(inlineCodeUrl), null);
  assert.deepEqual(fileCtx.extractContextTarget(inlineCodeUrl), {
    kind: 'url',
    url: 'https://github.com/hug-squid/antigravity-codex-theme',
    label: '',
  });
  assert.equal(
    fileCtx.formatUrlHeader('https://github.com/hug-squid/antigravity-codex-theme'),
    'github.com/hug-squid/antigravity-codex-theme'
  );

  const bareWebLink = makeMockNode({
    tagName: 'A',
    attrs: { href: 'https://developers.openai.com' },
    textContent: 'https://developers.openai.com (opens in external browser)',
  });
  assert.equal(fileCtx.extractLocalPathFromNode(bareWebLink), null);
  assert.deepEqual(fileCtx.extractContextTarget(bareWebLink), {
    kind: 'url',
    url: 'https://developers.openai.com',
    label: '',
  });
  assert.equal(fileCtx.formatUrlHeader('https://developers.openai.com'), 'developers.openai.com');

  const localBatLink = makeMockNode({
    tagName: 'A',
    attrs: { href: 'file:///C:/work/sync-codex-theme.bat' },
    textContent: 'sync-codex-theme.bat',
  });
  assert.deepEqual(fileCtx.extractContextTarget(localBatLink), {
    kind: 'file',
    path: 'C:\\work\\sync-codex-theme.bat',
  });

  const titledWebLink = makeMockNode({
    tagName: 'A',
    attrs: { href: 'https://github.com/hug-squid/antigravity-codex-theme/actions/runs/48464602617' },
    textContent: 'Run #48464602617',
  });
  assert.deepEqual(fileCtx.extractContextTarget(titledWebLink), {
    kind: 'url',
    url: 'https://github.com/hug-squid/antigravity-codex-theme/actions/runs/48464602617',
    label: 'Run #48464602617',
  });

  for (const internalHref of ['/c/1234', '/?project=demo', '#top', 'mailto:dev@example.com']) {
    const internalLink = makeMockNode({ tagName: 'A', attrs: { href: internalHref }, textContent: 'nav' });
    assert.equal(fileCtx.extractContextTarget(internalLink), null);
  }

  const proseP = makeMockNode({
    tagName: 'P',
    textContent: 'Read https://example.com/guide or C:\\work\\notes.md for details',
  });
  assert.equal(fileCtx.extractContextTarget(proseP), null);
  assert.deepEqual(fileCtx.extractContextTarget(proseP, 'https://example.com/guide'), {
    kind: 'url',
    url: 'https://example.com/guide',
    label: '',
  });
  assert.deepEqual(fileCtx.extractContextTarget(proseP, 'C:\\work\\notes.md'), {
    kind: 'file',
    path: 'C:\\work\\notes.md',
  });

  for (const schemeUrl of ['http://localhost:3000', 'ftp://files.example.com/a', 'ssh://git@host/repo', 'ws://127.0.0.1:8080']) {
    const codeNode = makeMockNode({ tagName: 'CODE', textContent: schemeUrl });
    assert.equal(fileCtx.extractLocalPathFromNode(codeNode), null);
  }

  const artifactRowNode = makeMockNode({
    tagName: 'BUTTON',
    attrs: { 'data-testid': 'artifact-row' },
    textContent: '实施方案',
  });
  artifactRowNode.__reactFiber$test = {
    key: null,
    return: {
      key: null,
      return: { key: 'file:///C:/work/brain/implementation_plan.md' },
    },
  };
  assert.deepEqual(fileCtx.extractContextTarget(artifactRowNode), {
    kind: 'file',
    path: 'C:\\work\\brain\\implementation_plan.md',
  });
});

test('POSIX / macOS file paths, file:///Users URLs and slash-command exclusions work cleanly', () => {
  const posixCases = [
    '/Users/alice/projects/demo/notes.md',
    '/Users/alice/My Docs/测试#1 notes.txt',
    '/home/dev/workspace/app/index.js',
  ];
  for (const expected of posixCases) {
    const fileUrl = fileCtx.winPathToFileUrl(expected);
    assert.ok(fileUrl && fileUrl.startsWith('file:///'), `Expected file:/// URL for ${expected}`);
    assert.equal(fileURLToPath(fileUrl, { windows: false }), expected);
    assert.equal(fileCtx.normalizeClientWinPath(fileUrl), expected);
  }

  assert.equal(
    fileCtx.normalizeClientWinPath('file:///Users/alice/dir%20one/test%231.md#L10-L20'),
    '/Users/alice/dir one/test#1.md'
  );
  assert.equal(fileCtx.normalizeClientWinPath('/Users/alice/app.js:42:8'), '/Users/alice/app.js');
  assert.equal(fileCtx.normalizeClientWinPath('/Users/alice/note.md。'), '/Users/alice/note.md');
  assert.equal(fileCtx.getParentDirPath('/Users/alice/dir/file.txt'), '/Users/alice/dir');
  assert.equal(fileCtx.getParentDirPath('/Users'), '/');

  for (const nonFile of ['/save', '/compact', '/api/v1/users', '/c/1234', 'https://example.com/Users/alice/a.md']) {
    assert.equal(fileCtx.normalizeClientWinPath(nonFile), null);
    const codeNode = makeMockNode({ tagName: 'CODE', textContent: nonFile });
    assert.equal(fileCtx.extractLocalPathFromNode(codeNode), null);
  }

  const macArtifactRow = makeMockNode({
    tagName: 'BUTTON',
    attrs: { 'data-testid': 'artifact-row' },
    textContent: 'Walkthrough',
  });
  macArtifactRow.__reactFiber$test = {
    key: null,
    return: { key: 'file:///Users/alice/.gemini/antigravity/brain/123/walkthrough.md' },
  };
  assert.deepEqual(fileCtx.extractContextTarget(macArtifactRow), {
    kind: 'file',
    path: '/Users/alice/.gemini/antigravity/brain/123/walkthrough.md',
  });
});

test('percent-encoded Windows drive colons (%3A) and raw % filenames decode before POSIX check', () => {
  const cjkUri =
    'file:///c%3A/Users/dev/workspace/02-%E6%95%B0%E6%8D%AE/%E8%A7%86%E8%A7%89%E6%96%B9%E6%A1%88/index.html#L10-L20';
  const cjkExpected = 'c:\\Users\\dev\\workspace\\02-数据\\视觉方案\\index.html';
  assert.equal(fileCtx.normalizeClientWinPath(cjkUri), cjkExpected);
  const cjkRoundtrip = fileCtx.winPathToFileUrl(cjkExpected);
  assert.ok(cjkRoundtrip && cjkRoundtrip.startsWith('file:///c:/'));
  assert.equal(fileCtx.normalizeClientWinPath(cjkRoundtrip), cjkExpected);

  assert.equal(fileCtx.normalizeClientWinPath('file:///C%3A/work/notes.md'), 'C:\\work\\notes.md');
  assert.equal(fileCtx.normalizeClientWinPath('file:///c%3a/work/notes.md'), 'c:\\work\\notes.md');
  assert.equal(fileCtx.normalizeClientWinPath('file:///c%3A/'), 'c:\\');
  assert.equal(fileCtx.normalizeClientWinPath('file://c:/work/notes.md'), 'c:\\work\\notes.md');
  assert.equal(fileCtx.normalizeClientWinPath('file:///c%3A/work/100%测试.md'), 'c:\\work\\100%测试.md');
  assert.equal(fileCtx.normalizeClientWinPath('/c:/work/notes.md'), 'c:\\work\\notes.md');

  const agyBtn = makeMockNode({
    tagName: 'BUTTON',
    attrs: {
      'data-uri': 'file:///c%3A/Users/dev/docs/index.html',
      title: 'c:\\Users\\dev\\docs\\index.html',
    },
    textContent: 'index.html',
  });
  const ctx = fileCtx.extractContextTarget(agyBtn);
  assert.deepEqual(ctx, {
    kind: 'file',
    path: 'c:\\Users\\dev\\docs\\index.html',
  });
  assert.equal(fileCtx.winPathToFileUrl(ctx.path), 'file:///c:/Users/dev/docs/index.html');
});
