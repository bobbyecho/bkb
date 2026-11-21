import { mkdir, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';

async function getJson(url) {
  const response = await fetch(url, {
    headers: { Accept: 'application/vnd.npm.install-v1+json' },
    signal: AbortSignal.timeout(45000),
  });
  if (!response.ok) throw new Error(`${response.status}: ${url}`);
  return response.json();
}

function stableVersionsByMinor(versions, minimum, maximum) {
  const selected = new Map();
  for (const version of Object.keys(versions)) {
    const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
    if (!match || Number(match[1]) !== 0) continue;
    const minor = Number(match[2]);
    if (minor < minimum || minor > maximum) continue;
    const previous = selected.get(minor);
    if (!previous || Number(match[3]) > Number(previous.split('.')[2]))
      selected.set(minor, version);
  }
  return [...selected.entries()].sort(([left], [right]) => left - right);
}

async function expoPairing(version, metadata) {
  const source = metadata.dist.tarball;
  try {
    const response = await fetch(source, { signal: AbortSignal.timeout(45000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const archive = Buffer.from(await response.arrayBuffer());
    const content = execFileSync('tar', ['-xzOf', '-', 'package/bundledNativeModules.json'], {
      input: archive,
      maxBuffer: 1024 * 1024,
      timeout: 10000,
    });
    const bundled = JSON.parse(content.toString());
    return {
      expoVersion: version,
      reactNative: bundled['react-native'] ?? null,
      react: bundled.react ?? null,
      source,
      integrity: metadata.dist.integrity,
      verification: 'unverified',
      workflows: ['app-specific-native'],
      expoGo: 'excluded',
    };
  } catch (error) {
    return {
      expoVersion: version,
      reactNative: null,
      source,
      verification: 'unverified',
      gap: String(error),
      expoGo: 'excluded',
    };
  }
}

async function inventoryExpo() {
  const metadata = await getJson('https://registry.npmjs.org/expo');
  const historicalSource = 'https://exp.host/--/api/v2/versions';
  const historical = await getJson(historicalSource);
  const lastMajor = Number(metadata['dist-tags'].latest.split('.')[0]);
  const versions = [];
  for (let major = 38; major <= lastMajor; major++) {
    const candidates = Object.keys(metadata.versions).filter((version) =>
      new RegExp(`^${major}\\.0\\.\\d+$`).test(version),
    );
    candidates.sort((left, right) => Number(right.split('.')[2]) - Number(left.split('.')[2]));
    if (candidates[0]) versions.push(candidates[0]);
  }
  const rows = [];
  for (let start = 0; start < versions.length; start += 4) {
    rows.push(
      ...(await Promise.all(
        versions
          .slice(start, start + 4)
          .map((version) => expoPairing(version, metadata.versions[version])),
      )),
    );
  }
  for (const row of rows) {
    if (row.reactNative) continue;
    const sdk = row.expoVersion.split('.')[0] + '.0.0';
    const mapping = historical.sdkVersions[sdk];
    if (!mapping?.facebookReactNativeVersion) throw new Error(`No RN mapping for Expo ${sdk}`);
    row.reactNative = mapping.facebookReactNativeVersion;
    row.react = mapping.facebookReactVersion;
    row.mappingSource = historicalSource;
    row.nativePackage = mapping.packagesToInstallWhenEjecting?.['react-native'] ?? null;
  }
  return rows;
}

const rn = await getJson('https://registry.npmjs.org/react-native');
const latest = rn['dist-tags'].latest;
const upperMinor = Number(latest.split('.')[1]);
const reactNative = stableVersionsByMinor(rn.versions, 62, upperMinor).map(([minor, version]) => ({
  minor: `0.${minor}`,
  fixtureVersion: version,
  react: rn.versions[version].peerDependencies?.react ?? null,
  node: rn.versions[version].engines?.node ?? null,
  source: `https://registry.npmjs.org/react-native/${version}`,
  integrity: rn.versions[version].dist.integrity,
  verification: 'unverified',
  platforms: ['android', 'ios'],
}));
const expo = await inventoryExpo();
await mkdir('compatibility', { recursive: true });
await writeFile(
  'compatibility/inventory.json',
  JSON.stringify(
    { capturedAt: new Date().toISOString(), rnUpperBound: latest, reactNative, expo },
    null,
    2,
  ) + '\n',
);
console.log(
  `Recorded ${reactNative.length} RN minors and ${expo.length} Expo SDK releases. No runtime compatibility is claimed.`,
);
