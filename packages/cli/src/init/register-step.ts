import { readJsonFile } from '../../../agent/src/json-file';
import { pendingRegistrations, requestRegistration } from '../../../agent/src/registrations';
import { PAIRING_FILE } from '@bkb/protocol/bkb-config';
import { join } from 'node:path';
import type { StepResult } from '../result';
import { changedStatus, tense } from './context';
import type { InitContext } from './context';
import { registeredRoots, registrationFolder } from './desktop-ports';
import type { ProjectInfo } from './project';

const TOKEN_LENGTH = 32;

// The token a file from before BKB kept it in its own data still holds: the request carries it,
// so an app already paired with that token stays paired.
export async function legacyToken(info: ProjectInfo): Promise<string | undefined> {
  const file = (await readJsonFile(join(info.root, PAIRING_FILE))) as
    { token?: unknown; connection?: { token?: unknown } } | undefined;
  const candidates = [file?.token, file?.connection?.token];
  return candidates.find(
    (value): value is string => typeof value === 'string' && value.length >= TOKEN_LENGTH,
  );
}

// Asks BKB to add the project. BKB adds it at once when it is open and the next time it opens
// otherwise; a project it already holds needs no request.
export async function registerStep(
  context: InitContext,
  info: ProjectInfo,
  token: string | undefined,
): Promise<StepResult> {
  const step = 'register';
  const held = await registeredRoots(context.env, context.platform, context.home);
  if (held.includes(info.root))
    return { step, status: 'unchanged', message: `BKB already has ${info.name}.` };
  const folder = registrationFolder(context.env, context.platform, context.home);
  const waiting = (await pendingRegistrations(folder)).some(
    (pending) => pending.request?.root === info.root,
  );
  if (waiting)
    return {
      step,
      status: 'unchanged',
      message: `BKB was already asked to add ${info.name}. It adds it when it is open.`,
    };
  if (!context.dryRun) await requestRegistration(folder, { root: info.root, token });
  return {
    step,
    status: changedStatus(context),
    message: `${tense(context, 'Asked', 'Would ask')} BKB to add ${info.name}. It appears as soon as BKB is open, now or the next time you open it.`,
  };
}
