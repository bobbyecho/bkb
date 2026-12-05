// Summarises the `events.json` that scripts/network-images-probe.mjs wrote: runs the protocol's
// own `networkRows` over the collected events, so the output shows what Network would show.
//
//   node scripts/network-images-report.mjs <events.json>
import { build } from 'esbuild';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

async function loadNetworkRows() {
  const outfile = join(tmpdir(), 'bkb-network-rows-' + process.pid + '.mjs');
  await build({
    entryPoints: [resolve('packages/protocol/src/network.ts')],
    bundle: true,
    format: 'esm',
    platform: 'node',
    outfile,
    logLevel: 'silent',
  });
  return (await import(pathToFileURL(outfile).href)).networkRows;
}

function describeRow(row) {
  const end = row.end ?? {};
  const start = row.start ?? row.latest;
  return {
    transport: start.transport,
    method: start.method,
    url: start.url,
    status: row.status,
    hint: start.hint ?? end.hint,
    bytes: end.bytes,
    ttfbMs: end.ttfbMs,
    durationMs: end.durationMs,
    boundary: end.boundary,
    protocol: end.protocol,
    httpCache: end.httpCache,
    image: end.image,
    requestHeaders: Object.keys(start.request?.headers ?? {}),
    responseHeaders: Object.keys(end.response?.headers ?? {}),
    load: row.load && {
      library: row.load.library,
      target: row.load.target,
      decoded: row.load.decoded,
      error: row.load.error,
    },
  };
}

const file = process.argv[2];
const { targets, events, fixture } = JSON.parse(await readFile(file, 'utf8'));
const networkRows = await loadNetworkRows();
const runtime = targets.find((target) => target.name === fixture);
const result = networkRows(events, runtime);
console.log(
  JSON.stringify(
    {
      rows: result.rows.map(describeRow),
      unmatchedLoads: result.unmatchedLoads,
      coverage: result.coverage,
    },
    null,
    2,
  ),
);
