import { randomUUID } from 'node:crypto';
import { stat, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import type { Project } from '@bkb/protocol/models';
import { PAIRING_FILE } from '@bkb/protocol/bkb-config';
import { readJsonFile } from '../../../agent/src/json-file';
import { planFromExisting, savePairingSetup } from '../../../agent/src/pairing-file';
import type { PairingJson } from '../../../agent/src/pairing-file';
import type { StepResult } from '../result';
import { CliError } from '../result';
import { changedStatus, tense } from './context';
import type { InitContext } from './context';
import { reservedMetroPorts } from './desktop-ports';
import type { ProjectInfo } from './project';

// The identity this run writes: the file's own project ID when it has one, new otherwise (or
// with --force). The token is BKB's: the app creates it when it registers the project.
function projectFor(info: ProjectInfo, existing: PairingJson | undefined): Project {
  return {
    id: typeof existing?.projectId === 'string' ? existing.projectId : randomUUID(),
    workspaceId: 'bkb-cli',
    name: info.name,
    root: info.root,
    framework: info.isExpo ? 'expo' : 'react-native',
    reactNativeVersion: 'unknown',
    token: '',
    metroEndpoints: [],
  };
}

async function readExisting(path: string, force: boolean): Promise<PairingJson | undefined> {
  if (force) return undefined;
  if (
    !(await stat(path).then(
      () => true,
      () => false,
    ))
  )
    return undefined;
  const value = await readJsonFile(path);
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new CliError(`${PAIRING_FILE} is not a JSON object. Fix it, or run again with --force.`);
  return value;
}

async function writeStep(
  context: InitContext,
  info: ProjectInfo,
  existing: PairingJson | undefined,
): Promise<StepResult> {
  const step = 'config';
  const taken = await reservedMetroPorts(info.root, context.env, context.platform, context.home);
  const plan = await planFromExisting(projectFor(info, existing), existing, taken, new Set());
  if (!plan.setup)
    return { step, status: 'failed', message: `${PAIRING_FILE} belongs to another project.` };
  const before = existing ? JSON.stringify(existing) : undefined;
  if (before === JSON.stringify(plan.setup))
    return { step, status: 'unchanged', message: `${PAIRING_FILE} is up to date.` };
  if (!context.dryRun) await savePairingSetup(info.root, plan.setup);
  const missingApp = plan.appId ? '' : ' Set android.id and ios.id to your native application IDs.';
  return {
    step,
    status: plan.appId ? changedStatus(context) : 'warning',
    message: `${existing ? tense(context, 'Updated', 'Would update') : tense(context, 'Wrote', 'Would write')} ${PAIRING_FILE} for ${plan.setup.name}.${missingApp}`,
    files: [PAIRING_FILE],
  };
}

// Writes bkb.config.json (a new project ID, the project name, the detected application IDs)
// for the project to commit. An existing file keeps its values and only gets missing fields
// filled.
export async function configSteps(context: InitContext, info: ProjectInfo): Promise<StepResult[]> {
  const path = join(info.root, PAIRING_FILE);
  const existing = await readExisting(path, context.force);
  if (context.force && !context.dryRun) await unlink(path).catch(() => undefined);
  return [await writeStep(context, info, existing)];
}
