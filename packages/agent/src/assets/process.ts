import { spawn } from 'node:child_process';
import type { BundlePlan } from './generate';

export function runBundleCommand(
  plan: BundlePlan,
  signal: AbortSignal,
  onOutput?: (chunk: Buffer) => void,
): Promise<void> {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const child = spawn(plan.executable, plan.args, {
      cwd: plan.root,
      shell: false,
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, CI: '1', EXPO_NO_TELEMETRY: '1', EXPO_OFFLINE: '1' },
    });
    let outputBytes = 0;
    let stopping = false;
    let failure: Error | undefined;
    let escalation: ReturnType<typeof setTimeout> | undefined;
    const stop = (): void => {
      if (stopping) return;
      stopping = true;
      if (child.pid) {
        failure = signalGroup(child.pid, 'SIGTERM') ?? failure;
        escalation = setTimeout(() => {
          failure = signalGroup(child.pid, 'SIGKILL') ?? failure;
        }, 1000);
      }
    };
    const abort = (): void => {
      failure = new Error('Bundle generation cancelled.');
      stop();
    };
    const deadline = setTimeout(() => {
      failure = new Error('Bundle generation exceeded five minutes.');
      stop();
    }, 300000);
    const consume = (chunk: Buffer): void => {
      outputBytes += chunk.length;
      if (outputBytes <= 8 * 1024 * 1024) onOutput?.(chunk);
      if (outputBytes > 8 * 1024 * 1024 && !failure) {
        failure = new Error('Bundle command exceeded its output budget.');
        stop();
      }
    };
    child.stdout.on('data', consume);
    child.stderr.on('data', consume);
    signal.addEventListener('abort', abort, { once: true });
    child.once('error', (error) => {
      failure = error;
    });
    child.once('close', (code) => {
      clearTimeout(deadline);
      if (escalation) clearTimeout(escalation);
      signal.removeEventListener('abort', abort);
      failure = signalGroup(child.pid, 'SIGKILL') ?? failure;
      if (failure) reject(failure);
      else if (code !== 0)
        reject(
          new Error(
            `Bundle command exited with code ${String(code)}. Run the displayed command in the project terminal for build diagnostics.`,
          ),
        );
      else resolve();
    });
  });
}

function signalGroup(pid: number | undefined, signal: NodeJS.Signals): Error | undefined {
  if (!pid) return undefined;
  try {
    process.kill(-pid, signal);
    return undefined;
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ESRCH') return undefined;
    return new Error('Could not stop the owned bundle process group.', { cause: error });
  }
}
