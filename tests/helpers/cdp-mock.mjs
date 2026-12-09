/**
 * tests/helpers/cdp-mock.mjs — Reusable mock CDP /json/list server, MockWebSocket & fs.watch harness
 */
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import http from 'node:http';

export function createMockCdpServer({ initialTargets = [] } = {}) {
  let targetList = Array.isArray(initialTargets) ? [...initialTargets] : [];
  let listFetchCount = 0;
  let pendingHoldResolve = null;

  const server = http.createServer((req, res) => {
    if (req.url === '/json/list' || req.url === '/json') {
      listFetchCount += 1;
      const bodySnapshot = JSON.stringify(targetList);
      const sendList = () => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(bodySnapshot);
      };
      if (pendingHoldResolve) {
        const resolveHold = pendingHoldResolve;
        pendingHoldResolve = null;
        resolveHold(sendList);
      } else {
        sendList();
      }
      return;
    }
    res.writeHead(404);
    res.end();
  });

  return {
    server,
    async start() {
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
      const { port } = server.address();
      return { port, baseUrl: `http://127.0.0.1:${port}`, wsBaseUrl: `ws://127.0.0.1:${port}` };
    },
    close() {
      try {
        server.closeAllConnections?.();
        server.close();
      } catch {}
    },
    setTargets(nextTargets) {
      targetList = Array.isArray(nextTargets) ? [...nextTargets] : [];
    },
    getTargets() {
      return targetList;
    },
    getListFetchCount() {
      return listFetchCount;
    },
    holdNextList() {
      return new Promise((resolve) => {
        pendingHoldResolve = resolve;
      });
    }
  };
}

export function createMockWebSocketHarness({ onRuntimeEvaluate = null } = {}) {
  const socketsByUrl = new Map();
  let origWebSocket = null;

  class MockWebSocket extends EventTarget {
    static OPEN = 1;
    static CLOSED = 3;

    constructor(url) {
      super();
      this.url = url;
      this.readyState = MockWebSocket.OPEN;
      this.sentMethods = [];
      socketsByUrl.set(url, this);
      queueMicrotask(() => this.dispatchEvent(new Event('open')));
    }

    emitCdpEvent(payload) {
      this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(payload) }));
    }

    send(raw) {
      const req = JSON.parse(String(raw));
      this.sentMethods.push(req.method);
      queueMicrotask(() => {
        if (this.readyState !== MockWebSocket.OPEN) return;
        let result = {};
        if (req.method === 'Runtime.evaluate') {
          const expr = String(req.params?.expression || '');
          if (typeof onRuntimeEvaluate === 'function') {
            result = onRuntimeEvaluate(expr, req, this);
          } else if (expr.includes('window.__APP_CONFIG__')) {
            result = { result: { value: true } };
          } else if (expr.includes('data-ag-theme-mode')) {
            result = { result: { value: 'light' } };
          } else {
            result = { result: { value: true } };
          }
        } else if (req.method === 'Page.addScriptToEvaluateOnNewDocument') {
          result = { identifier: `doc-${req.id}` };
        }
        this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ id: req.id, result }) }));
      });
    }

    close() {
      if (this.readyState === MockWebSocket.CLOSED) return;
      this.readyState = MockWebSocket.CLOSED;
      this.dispatchEvent(new Event('close'));
    }
  }

  return {
    MockWebSocket,
    socketsByUrl,
    install() {
      origWebSocket = globalThis.WebSocket;
      globalThis.WebSocket = MockWebSocket;
    },
    restore() {
      if (origWebSocket !== null) {
        globalThis.WebSocket = origWebSocket;
        origWebSocket = null;
      }
    }
  };
}

export function createMockWatchDir() {
  const active = new Set();
  let closeCount = 0;

  const watchDirImpl = (dir, _opts, listener) => {
    const watcher = new EventEmitter();
    const entry = { dir, listener, watcher, closed: false };
    watcher.close = () => {
      if (entry.closed) return;
      entry.closed = true;
      closeCount += 1;
      active.delete(entry);
    };
    active.add(entry);
    return watcher;
  };

  return {
    watchDirImpl,
    emit(eventType, filename, dir = null) {
      for (const entry of [...active]) {
        if (entry.closed) continue;
        if (dir && entry.dir !== dir) continue;
        entry.listener(eventType, filename);
      }
    },
    getActiveCount() {
      return active.size;
    },
    getCloseCount() {
      return closeCount;
    }
  };
}

export async function waitUntil(pred, timeoutMs = 1500, intervalMs = 1) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (pred()) return;
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  assert.fail(`Timed out waiting for condition after ${timeoutMs}ms`);
}
