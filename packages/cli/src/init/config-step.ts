import { randomBytes, randomUUID } from 'node:crypto';
import { stat, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import type { Project } from '@bkb/protocol/models';
import { DEFAULT_SDK_ENDPOINT, PAIRING_FILE } from '@bkb/protocol/bkb-config';
import { ensureGitignored, gitIgnored } from '../../../agent/src/gitignore';
import { readJsonFile } from '../../../agent/src/json-file';
import { planFromExisting, savePairingSetup } from '../../../agent/src/pairing-file';
import type { PairingJson } from '../../../agent/src/pairing-file';
import type { StepResult } from '../result';
import { CliError } from '../result';
import { changedStatus, tense } from './context';
import type { InitContext } from './context';
import { reservedMetroPorts } from './desktop-ports';
import type { ProjectInfo } from './project';

const TOKEN_LENGTH = 32;

function validToken(value: unknown): value is string {
  return typeof value === 'string' && value.length >= TOKEN_LENGTH;
}

// The identity this run writes: the file's own when it has one, new otherwise (or with --force).
function projectFor(info: ProjectInfo, existing: PairingJson | undefined): Project {
  const legacyToken = existing?.connection?.token;
  return {
    id: typeof existing?.projectId === 'string' ? existing.projectId : randomUUID(),
    workspaceId: 'bkb-cli',
    name: info.name,
    root: info.root,
    framework: info.isExpo ? 'expo' : 'react-native',
    reactNativeVersion: 'unknown',
    token:
      [existing?.token, legacyToken].find(validToken) ?? randomBytes(TOKEN_LENGTH).toString('hex'),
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

async function gitignoreStep(context: InitContext): Promise<StepResult> {
  const step = 'gitignore';
  const ignored = await gitIgnored(context.root, PAIRING_FILE);
  if (ignored === undefined)
    return { step, status: 'unchanged', message: 'Not a Git work tree, nothing to ignore.' };
  if (ignored) return { step, status: 'unchanged', message: `${PAIRING_FILE} is already ignored.` };
  if (!context.dryRun) await ensureGitignored(context.root, PAIRING_FILE);
  return {
    step,
    status: changedStatus(context),
    message: `${tense(context, 'Added', 'Would add')} ${PAIRING_FILE} to .gitignore (it holds a token).`,
    files: ['.gitignore'],
  };
}

async function writeStep(
  context: InitContext,
  info: ProjectInfo,
  existing: PairingJson | undefined,
): Promise<StepResult> {
  const step = 'config';
  const taken = await reservedMetroPorts(info.root, context.env, context.platform, context.home);
  const endpoint = existing?.connection?.endpoint;
  const plan = await planFromExisting(
    projectFor(info, existing),
    existing,
    typeof endpoint === 'string' ? endpoint : DEFAULT_SDK_ENDPOINT,
    taken,
    new Set(),
  );
  if (!plan.setup)
    return { step, status: 'failed', message: `${PAIRING_FILE} belongs to another project.` };
  const before = existing ? JSON.stringify(existing) : undefined;
  if (before === JSON.stringify(plan.setup))
    return { step, status: 'unchanged', message: `${PAIRING_FILE} is up to date.` };
  if (!context.dryRun) await savePairingSetup(info.root, plan.setup);
  const missingApp = plan.appId ? '' : ' Set app.id to your native application ID.';
  return {
    step,
    status: plan.appId ? changedStatus(context) : 'warning',
    message: `${existing ? tense(context, 'Updated', 'Would update') : tense(context, 'Wrote', 'Would write')} ${PAIRING_FILE} (Metro port ${plan.metroPort ?? 'unset'}).${missingApp}`,
    files: [PAIRING_FILE],
  };
}

// Writes bkb.config.json (new project ID and token, detected app ID, a free Metro port) and
// ignores it in Git. An existing file keeps its values and only gets missing fields filled.
export async function configSteps(context: InitContext, info: ProjectInfo): Promise<StepResult[]> {
  const path = join(info.root, PAIRING_FILE);
  const existing = await readExisting(path, context.force);
  if (context.force && !context.dryRun) await unlink(path).catch(() => undefined);
  const written = await writeStep(context, info, existing);
  if (written.status === 'failed') return [written];
  return [written, await gitignoreStep(context)];
}
