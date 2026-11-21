import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { mkdtemp, readFile, writeFile, rm, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const require = createRequire(import.meta.url);
const createReporter = require('../packages/sdk/metro-reporter.cjs');
const { SessionStore, MetroOutputService } = require('../apps/desktop/dist/collector-tools.cjs');
async function waitFor(check) {
  const deadline = Date.now() + 4000;
  while (Date.now() < deadline) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('Collector contract timed out.');
}
async function main() {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'bkb-reporters-')));
  const store = new SessionStore();
  const outputs = new MetroOutputService(store);
  let reporter;
  const server = createServer((request, response) =>
    reporter.middleware((request, response) => {
      if (request.url.startsWith('/bad.bundle')) {
        response.writeHead(500, { 'content-type': 'application/json' });
        response.end(JSON.stringify({ message: 'Example bundle failure ✓' }));
      } else response.end('original bundle bytes');
    })(request, response),
  );
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const endpoint = 'http://127.0.0.1:' + server.address().port;
  const file = join(root, 'metro.jsonl');
  const project = {
    id: 'logical',
    workspaceId: 'workspace',
    root,
    name: 'app',
    token: 'test',
    framework: 'react-native',
    reactNativeVersion: '0.70.15',
    metroEndpoints: [endpoint],
  };
  store.projects.set(project.workspaceId, project);
  reporter = createReporter({ root, endpoint, file });
  try {
    reporter.update({ type: 'bundle_build_started', message: 'before attach' });
    await outputs.attach(project.workspaceId, endpoint, file);
    const response = await fetch(endpoint + '/index.bundle');
    assert.equal(await response.text(), 'original bundle bytes');
    const failed = await fetch(endpoint + '/bad.bundle');
    assert.equal(failed.status, 500);
    assert.equal((await failed.json()).message, 'Example bundle failure ✓');
    reporter.update({ type: 'client_log', data: ['duplicate JS'] });
    await waitFor(() => store.snapshot().events.length === 4);
    const events = store.snapshot().events;
    assert(events.every((event) => event.source === 'metro' && event.metroEndpoint === endpoint));
    assert(
      events.some(
        (event) => event.level === 'error' && event.payload.includes('Example bundle failure ✓'),
      ),
    );
    assert(!JSON.stringify(events).includes('duplicate JS'));
    const other = { ...project, workspaceId: 'other', metroEndpoints: [endpoint] };
    store.projects.set(other.workspaceId, other);
    await assert.rejects(
      outputs.attach(other.workspaceId, endpoint, file),
      /another project|another.*workspace|Reporter/,
    );
    reporter.close();
    reporter = createReporter({ root, endpoint, file });
    await waitFor(() => store.metroOutputs[0]?.status === 'unavailable');
    const protectedFile = join(root, 'existing.txt');
    await writeFile(protectedFile, 'do not overwrite');
    assert.throws(() => createReporter({ root, endpoint, file: protectedFile }));
    assert.equal(await readFile(protectedFile, 'utf8'), 'do not overwrite');
    console.log(
      'Collector contracts passed: original HTTP responses, bundle errors, scoped reporter output, JS-log exclusion, session replacement and file ownership.',
    );
  } finally {
    outputs.close();
    reporter.close();
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    await rm(root, { recursive: true, force: true });
  }
}
await main();
