import { readFile, writeFile } from 'node:fs/promises';
import { resolve, relative, sep } from 'node:path';
import { checksumFile } from './probes/evidence.mjs';

const filename = resolve(process.argv[2] ?? '');
const evidenceRoot = resolve('.bkb-local/evidence');
if (!filename.startsWith(evidenceRoot + sep))
  throw new Error('Select a result.json within local probe evidence.');
const result = JSON.parse(await readFile(filename, 'utf8'));
if (!result.passed || !result.metadata || result.probeContractVersion !== 2)
  throw new Error('Only successful version-2 probes with artifact metadata can be recorded.');
const destination = 'compatibility/verification.json';
let manifest = {
  schemaVersion: 1,
  scope: 'development feasibility; feature-specific observations',
  configurations: [],
};
try {
  manifest = JSON.parse(await readFile(destination, 'utf8'));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
const debuggerProbe = result.scenario.debuggerProbe;
const capabilities = debuggerProbe.capabilities;
const inspector = result.scenario.inspector;
const entry = {
  fixture: result.fixture,
  probeContractVersion: 2,
  capturedAt: result.capturedAt,
  metadata: result.metadata,
  platform: 'android',
  api: result.native.sdk,
  abi: result.native.abi,
  engine: result.engine,
  architecture: result.scenario.firstMount.payload.fabric ? 'fabric' : 'paper',
  apkSha256: result.apk.sha256,
  observations: {
    customSdk: {
      status: 'verified',
      operations: ['log', 'channel', 'table', 'span'],
      reloadIdentity: 'verified',
    },
    runtimeConsole: { status: result.scenario.consoleObserved ? 'verified' : 'unverified' },
    runtimeDiscovery: { status: debuggerProbe.status, reason: debuggerProbe.reason },
    runtimeIdentity: capabilities?.runtime ?? { status: 'unverified' },
    nativeLogs: {
      status: result.native.fixtureConsoleObserved ? 'limited' : 'unverified',
      source: 'PID-scoped logcat',
    },
    preview: {
      status: 'limited',
      scope: inspector
        ? 'captured-frame native hit-testing; fixed portrait fixture; no continuous preview'
        : 'one screenshot; no continuous preview or hit-testing',
    },
    elementInspector: inspector
      ? {
          status: 'limited',
          source: 'opt-in development JSX opening-element metadata',
          selectedComponent: 'InspectorTarget',
          location: inspector.selection.developmentSource,
          guards: inspector.guards,
          reactDevToolsFrontend: 'unverified',
        }
      : { status: 'unverified' },
    sourceNavigation: inspector?.preview
      ? {
          status: 'limited',
          editor: 'vscode',
          scope: inspector.preview.scope,
          routes: [
            'middle click',
            'remapped Alt+left click',
            'remapped Alt+Shift+P',
            'Open in editor action',
          ],
          successfulCommands: inspector.preview.launches.length,
        }
      : { status: 'unverified' },
  },
  evidence: {
    path: relative(resolve('.'), filename),
    sha256: await checksumFile(filename),
  },
  excludedClaims: [
    'other RN minors',
    'iOS',
    'physical devices',
    'all profiling',
    ...(inspector ? [] : ['component hit-testing']),
    ...(inspector?.preview ? [] : ['middle-click editor navigation']),
    'continuous preview and orientation changes',
    'production inspector/device binding',
    'network capture',
  ],
};
const historical = manifest.configurations.filter(
  (row) => row.fixture === result.fixture && row.probeContractVersion !== 2,
);
if (historical.length)
  manifest.historicalConfigurations = [...(manifest.historicalConfigurations ?? []), ...historical];
manifest.configurations = manifest.configurations.filter((row) => row.fixture !== result.fixture);
manifest.configurations.push(entry);
manifest.configurations.sort((first, second) => first.fixture.localeCompare(second.fixture));
await writeFile(destination, JSON.stringify(manifest, null, 2) + '\n');
console.log('Recorded feature-specific evidence for ' + result.fixture);
