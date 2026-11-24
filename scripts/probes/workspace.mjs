import { readFile, writeFile, chmod, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { waitFor } from './process.mjs';

export async function pairFixture(agent, fixture, cleanup) {
  await waitFor(
    () => agent.request({ type: 'snapshot' }),
    () => true,
    15000,
  );
  const root = await realpath(fixture.root);
  // Adding the project makes the agent write the pairing file, so keep the original first.
  const filename = join(fixture.root, 'bkb.config.json');
  const previous = await readFile(filename);
  const snapshot = await agent.request({ type: 'add-project', root });
  const project = snapshot.projects.find((item) => item.root === root);
  if (!project) throw new Error('Fixture workspace was not registered.');
  cleanup.push(() => writeFile(filename, previous, { mode: 0o600 }));
  const setup = {
    enabled: true,
    projectId: project.id,
    token: project.token,
    connection: { endpoint: snapshot.endpoint },
    app: { id: fixture.appId, name: fixture.name },
  };
  await writeFile(filename, JSON.stringify(setup, null, 2), { mode: 0o600 });
  await chmod(filename, 0o600);
  return { workspaceId: project.workspaceId, sdkPort: new URL(snapshot.endpoint).port };
}

export async function stopOwnedProcess(child) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  child.kill('SIGTERM');
  try {
    await waitFor(
      () => Promise.resolve(child.exitCode !== null || child.signalCode !== null),
      Boolean,
      3000,
    );
  } catch {
    child.kill('SIGKILL');
    await waitFor(
      () => Promise.resolve(child.exitCode !== null || child.signalCode !== null),
      Boolean,
      3000,
    );
  }
}

export async function cleanUpResources(cleanup) {
  const failures = [];
  for (const close of cleanup.reverse()) {
    try {
      await close();
    } catch (error) {
      failures.push(error instanceof Error ? error.message : String(error));
    }
  }
  if (failures.length) throw new Error('Probe cleanup failed: ' + failures.join('; '));
}

// A connected app runtime: an SDK connection that is not a Storage, Images or Assets
// provider (the SDK opens those beside the app by itself).
export function isAppRuntime(target) {
  const providers = ['storage', 'images', 'assetRegistration'];
  return (
    target.source === 'sdk' &&
    target.status === 'connected' &&
    !providers.some((name) => {
      const status = target.capabilities?.[name]?.status;
      return status !== undefined && status !== 'unavailable';
    })
  );
}
