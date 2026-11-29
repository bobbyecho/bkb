import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PAIRING_FILE } from '@bkb/protocol/bkb-config';
import type { ConfigApproval, PairingFileState, Project } from '@bkb/protocol/models';
import { hashSteps } from './pairing-file';

// What the owner approved of bkb.config.json is the preflight commands: they run as a shell in
// the project folder. A change the owner makes in their own working tree is theirs, so it is
// approved as it arrives. A change that arrives with the git history (a pull, a checkout) or a
// project cloned just now waits for a decision. The approval keeps a copy of the approved file,
// so a rejected change leaves actions on the file the owner last accepted.

export type HeadReader = (root: string) => Promise<string | undefined>;

// The commit the project's working tree is on; undefined outside git.
export const gitHead: HeadReader = (root) =>
  new Promise((resolve) => {
    execFile('git', ['rev-parse', 'HEAD'], { cwd: root, timeout: 3000 }, (error, stdout) =>
      resolve(error ? undefined : String(stdout).trim() || undefined),
    );
  });

const format = (value: unknown): string => JSON.stringify(value, null, 2);

function commandsOf(value: unknown): string[] {
  const list = (value as { preflight?: unknown } | null)?.preflight;
  return Array.isArray(list) ? list.filter((step): step is string => typeof step === 'string') : [];
}

export interface Settled {
  state: PairingFileState;
  // True when the project's approval changed and the project list needs saving.
  changed: boolean;
}

// The state with the owner's decision on what the file holds. Updates the project's approval
// when the file is approved as it is (nothing to run, the same commands, or the owner's own edit).
export async function settleApproval(
  project: Project,
  state: PairingFileState,
  head: HeadReader = gitHead,
): Promise<Settled> {
  if (state.status === 'missing' || state.status === 'foreign' || state.status === 'invalid')
    return { state, changed: false };
  const text = await readFile(join(project.root, PAIRING_FILE), 'utf8').catch(() => undefined);
  if (text === undefined) return { state, changed: false };
  const parsed: unknown = JSON.parse(text);
  const after = format(parsed);
  const hash = hashSteps(commandsOf(parsed));
  const current = await head(project.root);
  const decision = decide(project, hash, after, current);
  const changed = decision.record !== undefined || project.preflightApproval !== undefined;
  if (decision.record) project.configApproval = decision.record;
  delete project.preflightApproval;
  if (decision.status === 'approved') return { state: { ...state, approval: 'approved' }, changed };
  const before = project.configApproval?.config ?? '';
  return { state: { ...state, approval: decision.status, diff: { before, after } }, changed };
}

interface Decision {
  status: 'approved' | 'pending' | 'rejected';
  record?: ConfigApproval;
}

function decide(project: Project, hash: string, after: string, head: string | undefined): Decision {
  const approval = project.configApproval;
  const next: ConfigApproval = { hash, config: after, ...(head ? { head } : {}) };
  const unchanged =
    approval?.hash === hash &&
    approval.config === after &&
    approval.head === next.head &&
    !approval.rejected;
  const approved = (): Decision => ({ status: 'approved', ...(unchanged ? {} : { record: next }) });
  // Nothing to run, the commands the owner approved, or an earlier version's approval of them.
  if (hash === hashSteps([]) || approval?.hash === hash) return approved();
  if (!approval && project.preflightApproval === hash) return approved();
  if (approval?.rejected === hash) return { status: 'rejected' };
  // Different commands with the same HEAD: the owner edited their own working tree.
  if (approval && head && approval.head === head) return approved();
  return { status: 'pending' };
}

// The owner approves what the file holds now.
export async function approveCurrent(project: Project, head: HeadReader = gitHead): Promise<void> {
  const text = await readFile(join(project.root, PAIRING_FILE), 'utf8');
  const parsed: unknown = JSON.parse(text);
  const current = await head(project.root);
  project.configApproval = {
    hash: hashSteps(commandsOf(parsed)),
    config: format(parsed),
    ...(current ? { head: current } : {}),
  };
  delete project.preflightApproval;
}

// The owner keeps the last approved file: the commands the file holds now are remembered as
// rejected, and actions go on with the approved copy.
export async function rejectCurrent(project: Project): Promise<void> {
  const text = await readFile(join(project.root, PAIRING_FILE), 'utf8');
  const hash = hashSteps(commandsOf(JSON.parse(text)));
  project.configApproval = {
    hash: project.configApproval?.hash ?? '',
    config: project.configApproval?.config ?? '',
    ...(project.configApproval?.head ? { head: project.configApproval.head } : {}),
    rejected: hash,
  };
}
