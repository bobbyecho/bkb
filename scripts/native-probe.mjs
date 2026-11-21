import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { selectFixture } from './probes/fixtures.mjs';
import { startAgent } from './probes/agent.mjs';
import { android, launchFixture, ensureInstalled } from './probes/android.mjs';
import { assertPortAvailable, startProcess, waitFor } from './probes/process.mjs';
import { pairFixture, cleanUpResources, stopOwnedProcess } from './probes/workspace.mjs';
import { runScenario } from './probes/scenario.mjs';
import { captureNativeEvidence } from './probes/native.mjs';
import { describeFixture } from './probes/evidence.mjs';

const fixture = selectFixture(process.argv[2]);
const serial = process.env.BKB_ANDROID_SERIAL;
const node = process.env.BKB_FIXTURE_NODE;
if (!serial || !node) throw new Error('Set BKB_ANDROID_SERIAL and BKB_FIXTURE_NODE explicitly.');

async function main() {
  await assertPortAvailable(fixture.port);
  const directory = resolve('.bkb-local/evidence', fixture.name, String(Date.now()));
  await mkdir(directory, { recursive: true });
  const cleanup = [];
  const agent = startAgent(join(directory, 'agent'));
  cleanup.push(() => stopOwnedProcess(agent.child));
  let metro;
  let result;
  let failure;
  try {
    const pairing = await pairFixture(agent, fixture, cleanup);
    metro = startProcess(node, fixture.metroArgs, {
      cwd: fixture.root,
      env: { ...process.env, CI: 'false', EXPO_NO_TELEMETRY: '1' },
    });
    cleanup.push(() => stopOwnedProcess(metro.child));
    await waitFor(
      () =>
        fetch(`http://127.0.0.1:${fixture.port}/status`, {
          signal: AbortSignal.timeout(2000),
        }).then((r) => r.text()),
      (body) => body.includes('packager-status:running'),
      60000,
    );
    const adb = android(serial);
    for (const port of [pairing.sdkPort, String(fixture.port)]) {
      adb(['reverse', '--no-rebind', `tcp:${port}`, `tcp:${port}`]);
      cleanup.push(() => adb(['reverse', '--remove', `tcp:${port}`]));
    }
    const apk = await ensureInstalled(serial, fixture);
    cleanup.push(() => adb(['shell', 'am', 'force-stop', fixture.appId]));
    launchFixture(serial, fixture);
    const scenario = await runScenario(agent, fixture, pairing.workspaceId, serial, directory);
    const native = await captureNativeEvidence(serial, fixture, directory);
    result = {
      passed: true,
      probeContractVersion: 2,
      fixture: fixture.name,
      reactNative: fixture.version,
      expo: fixture.expo,
      apk,
      metadata: await describeFixture(fixture, node),
      engine: fixture.engine,
      capturedAt: new Date().toISOString(),
      scenario,
      native,
    };
  } catch (error) {
    failure = error;
    if (error.observedTree)
      await writeFile(
        join(directory, 'failure-tree.json'),
        JSON.stringify(error.observedTree, null, 2),
      );
    result = {
      passed: false,
      fixture: fixture.name,
      error: error.message,
      cause: error.cause?.message,
    };
  } finally {
    await writeFile(join(directory, 'metro.log'), metro?.output() ?? 'Metro did not start.');
    try {
      await cleanUpResources(cleanup);
    } catch (error) {
      failure = error;
      result = { ...result, passed: false, cleanupError: error.message };
    }
    await writeFile(join(directory, 'result.json'), JSON.stringify(result, null, 2));
    console.log('Native probe evidence: ' + directory);
  }
  if (failure) throw failure;
  console.log(
    fixture.name +
      ': SDK logs/tables/spans, button input, reload identity, and native capture passed.',
  );
}

await main();
