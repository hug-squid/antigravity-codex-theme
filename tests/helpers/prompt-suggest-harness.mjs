/**
 * tests/helpers/prompt-suggest-harness.mjs — Shared mock child & single-target CDP harness
 * for prompt-suggestions, prompt-suggest-hardening, and settings-ui tests.
 */
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';

export const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export async function waitFor(predicate, { timeoutMs = 400, intervalMs = 2 } = {}) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return true;
    await wait(intervalMs);
  }
  return Boolean(predicate());
}

export function createMockChild(bin, args, opts = {}, { pid } = {}) {
  const child = new EventEmitter();
  child.bin = bin;
  child.args = args;
  child.spawnOpts = opts;
  if (pid !== undefined) child.pid = pid;
  child.exitCode = null;
  child.signalCode = null;
  child.killed = false;
  child.unrefCalled = false;
  child.signals = [];
  child.written = [];
  child.stdin = {
    ended: false,
    destroyed: false,
    write(chunk) {
      child.written.push(String(chunk));
      return true;
    },
    end() {
      this.ended = true;
    },
    destroy() {
      this.destroyed = true;
    }
  };
  child.stdout = new EventEmitter();
  child.stdout.destroyed = false;
  child.stdout.destroy = function () {
    this.destroyed = true;
  };
  child.stderr = new EventEmitter();
  child.stderr.destroyed = false;
  child.stderr.resume = function () {};
  child.stderr.destroy = function () {
    this.destroyed = true;
  };
  child.unref = () => {
    child.unrefCalled = true;
  };
  child.kill = (sig = 'SIGTERM') => {
    child.killed = true;
    child.signals.push(sig);
    return true;
  };
  child.emitStdout = (obj) => {
    const line = typeof obj === 'string' ? obj : JSON.stringify(obj) + '\n';
    child.stdout.emit('data', Buffer.from(line, 'utf8'));
  };
  child.finishExit = (code = 0, signal = null) => {
    child.exitCode = code;
    child.signalCode = signal;
    child.emit('exit', code, signal);
    child.emit('close', code, signal);
  };
  return child;
}

export function warmWorker(child, conversationId = '') {
  if (conversationId) {
    child.emitStdout({ event: 'init', conversation_id: conversationId, init: { permission_mode: 'strict' } });
    child.emitStdout({ event: 'result', conversation_id: conversationId, result: { status: 'OK', response: 'OK' } });
  } else {
    child.emitStdout({ event: 'init' });
    child.emitStdout({ event: 'result', result: { response: 'OK' } });
  }
}

export async function createSingleTargetCdpHarness({
  tmpPrefix = 'ag-cdp-test-',
  targetId = 'HOST_PAGE',
  targetUrl = ({ port }) => `https://127.0.0.1:${port}/index.html`,
  usePortFile = true
} = {}) {
  const tmpDir = usePortFile ? fs.mkdtempSync(path.join(os.tmpdir(), tmpPrefix)) : null;
  const portFile = tmpDir ? path.join(tmpDir, 'DevToolsActivePort') : '';
  let port = 0;

  const server = http.createServer((req, res) => {
    if (req.url === '/json/list' || req.url === '/json') {
      const resolvedUrl = typeof targetUrl === 'function' ? targetUrl({ port }) : targetUrl;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify([
          {
            id: targetId,
            type: 'page',
            title: 'Antigravity',
            url: resolvedUrl,
            webSocketDebuggerUrl: `ws://127.0.0.1:${port}/devtools/page/${targetId}`
          }
        ])
      );
      return;
    }
    res.writeHead(404);
    res.end();
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  port = server.address().port;
  if (portFile) {
    fs.writeFileSync(portFile, `${port}\n/devtools/browser/test\n`, 'utf8');
  }

  const OrigWebSocket = globalThis.WebSocket;
  let activeWs = null;
  const settingsReplies = [];
  const promptReplies = [];
  const settingsWaiters = [];
  const promptWaiters = [];

  class MockWebSocket extends EventTarget {
    static OPEN = 1;
    static CLOSED = 3;
    constructor(url) {
      super();
      this.url = url;
      this.readyState = MockWebSocket.OPEN;
      activeWs = this;
      queueMicrotask(() => this.dispatchEvent(new Event('open')));
    }
    send(raw) {
      const msg = JSON.parse(raw);
      if (msg.method === 'Runtime.evaluate' && typeof msg.params?.expression === 'string') {
        const expr = msg.params.expression;
        const sm = expr.match(/window\.__ag_on_settings_state\("([^"]+)",\s*(\{[\s\S]*\})\);/);
        if (sm) {
          const entry = { reqId: sm[1], payload: JSON.parse(sm[2]) };
          settingsReplies.push(entry);
          while (settingsWaiters.length > 0) settingsWaiters.shift()(entry);
        }
        const pm = expr.match(/window\.__ag_on_prompt_suggestion\(([^,]+),\s*(\{[\s\S]*\})\)/);
        if (pm) {
          const entry = { reqId: JSON.parse(pm[1]), payload: JSON.parse(pm[2]) };
          promptReplies.push(entry);
          while (promptWaiters.length > 0) promptWaiters.shift()(entry);
        }
      }
      queueMicrotask(() => {
        this.dispatchEvent(
          new MessageEvent('message', {
            data: JSON.stringify({ id: msg.id, result: { result: { value: true } } })
          })
        );
      });
    }
    close() {
      this.readyState = MockWebSocket.CLOSED;
      this.dispatchEvent(new Event('close'));
    }
  }
  globalThis.WebSocket = MockWebSocket;

  const fireBinding = (name, payload) => {
    activeWs.dispatchEvent(
      new MessageEvent('message', {
        data: JSON.stringify({
          method: 'Runtime.bindingCalled',
          params: {
            name,
            payload: typeof payload === 'string' ? payload : JSON.stringify(payload)
          }
        })
      })
    );
  };

  const callSettingsBinding = async (name, payload, { timeoutMs = 400 } = {}) => {
    const before = settingsReplies.length;
    const replyPromise = new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const idx = settingsWaiters.indexOf(onReply);
        if (idx !== -1) settingsWaiters.splice(idx, 1);
        reject(new Error(`Timed out waiting for __ag_on_settings_state (${name})`));
      }, timeoutMs);
      const onReply = () => {
        if (settingsReplies.length > before) {
          clearTimeout(timer);
          resolve(settingsReplies.at(-1));
        } else {
          settingsWaiters.push(onReply);
        }
      };
      settingsWaiters.push(onReply);
    });
    fireBinding(name, payload);
    return replyPromise;
  };

  const callPromptBinding = async (payload, { timeoutMs = 400 } = {}) => {
    const before = promptReplies.length;
    const replyPromise = new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const idx = promptWaiters.indexOf(onReply);
        if (idx !== -1) promptWaiters.splice(idx, 1);
        reject(new Error('Timed out waiting for __ag_on_prompt_suggestion'));
      }, timeoutMs);
      const onReply = () => {
        if (promptReplies.length > before) {
          clearTimeout(timer);
          resolve(promptReplies.at(-1));
        } else {
          promptWaiters.push(onReply);
        }
      };
      promptWaiters.push(onReply);
    });
    fireBinding('__agRequestPromptSuggestion', payload);
    return replyPromise;
  };

  const makeEndpoint = (overrides = {}) => ({
    channel: 'stable',
    portFile,
    lsLogFile: tmpDir ? path.join(tmpDir, 'ls.log') : '',
    fallbackPort: usePortFile ? 0 : port,
    channelInstalled: true,
    conversationsDir: tmpDir ? path.join(tmpDir, 'conversations') : '',
    ...overrides
  });

  const close = async (manager) => {
    if (manager) manager.closeAll();
    globalThis.WebSocket = OrigWebSocket;
    await new Promise((resolve) => server.close(resolve));
    if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
  };

  return {
    port,
    portFile,
    tmpDir,
    settingsReplies,
    promptReplies,
    getActiveWs: () => activeWs,
    fireBinding,
    callSettingsBinding,
    callPromptBinding,
    makeEndpoint,
    close
  };
}
