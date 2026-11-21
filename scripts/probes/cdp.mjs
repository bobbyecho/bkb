import { WebSocket } from 'ws';
import { once } from 'node:events';
import endpointAdapter from '../../apps/desktop/dist/metro-endpoint.cjs';

const { resolveMetroDebuggerUrl, selectMetroDebuggerTargets } = endpointAdapter;

export async function discoverRuntimes(endpoint) {
  const response = await fetch(new URL('/json/list', endpoint), {
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error('Runtime discovery returned HTTP ' + response.status);
  const list = await response.json();
  if (!Array.isArray(list)) throw new Error('Runtime discovery did not return a target list.');
  return selectMetroDebuggerTargets(list)
    .filter((item) => typeof item.webSocketDebuggerUrl === 'string')
    .map((item) => {
      const url = resolveMetroDebuggerUrl(item.webSocketDebuggerUrl, new URL(endpoint));
      if (!url) throw new Error('Fixture debugger target points outside its owned Metro endpoint.');
      return {
        id: String(item.id),
        title: String(item.title ?? ''),
        url: url.href,
        origin: new URL(endpoint).origin,
      };
    });
}

export async function connectRuntime(target) {
  const socket = new WebSocket(target.url, {
    origin: target.origin,
    handshakeTimeout: 5000,
    maxPayload: 2 * 1024 * 1024,
  });
  const pending = new Map();
  let sequence = 0;
  socket.on('message', (frame) => {
    try {
      const reply = JSON.parse(frame.toString());
      const complete = pending.get(reply.id);
      if (complete) complete(reply);
    } catch {
      socket.close(1008, 'Invalid protocol data');
    }
  });
  socket.on('error', () => socket.close());
  socket.on('close', () => {
    for (const complete of pending.values())
      complete({ error: { message: 'Runtime disconnected.' } });
  });
  await once(socket, 'open');
  function request(method, params = {}) {
    const id = ++sequence;
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(
        () => complete({ error: { message: method + ' timed out.' } }),
        5000,
      );
      function complete(reply) {
        clearTimeout(timeout);
        pending.delete(id);
        if (reply.error) reject(new Error(reply.error.message));
        else resolve(reply.result);
      }
      pending.set(id, complete);
      socket.send(JSON.stringify({ id, method, params }));
    });
  }
  return { request, close: () => socket.terminate() };
}

async function attempt(operation) {
  try {
    return { status: 'observed', result: await operation() };
  } catch (error) {
    return { status: 'unavailable', reason: error.message };
  }
}

export async function probeRuntime(target) {
  const client = await connectRuntime(target);
  try {
    await client.request('Runtime.enable');
    await client.request('Debugger.enable').catch(() => undefined);
    await client.request('Runtime.runIfWaitingForDebugger').catch(() => undefined);
    const runtime = await attempt(async () => {
      const result = await client.request('Runtime.evaluate', {
        expression:
          '(function() { const root = typeof globalThis !== "undefined" ? globalThis : this; return { engine: root.HermesInternal ? "hermes" : "jsc", fabric: !!root.nativeFabricUIManager, symbolType: typeof Symbol, inspectorHook: typeof root.__REACT_DEVTOOLS_GLOBAL_HOOK__ }; })()',
        returnByValue: true,
        objectGroup: 'bkb-s2-probe',
      });
      if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
      return result;
    });
    return { runtime };
  } finally {
    await client
      .request('Runtime.releaseObjectGroup', { objectGroup: 'bkb-s2-probe' })
      .catch(() => undefined);
    client.close();
  }
}
