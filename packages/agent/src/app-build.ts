import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { delimiter, dirname, join } from 'node:path';
import type { AppBuildState, Device, Project, Target } from '@bkb/protocol';
import type { SessionStore } from './store';
import { gitIgnored } from './gitignore';
import { nativePreparation } from './app-rebuild';
import { resolveNode } from './node-runtime';
import { expoDeviceArgument } from './expo-device';
import { captureOutput, killGroup, processTarget } from './process-output';

type Exists = (path: string) => boolean;

const STUDIO_JDK = '/Applications/Android Studio.app/Contents/jbr/Contents/Home';

export interface BuildCommand {
  // `node` runs with the project's Node version; anything else is an executable path.
  file: string;
  args: string[];
  cwd: string;
  serial?: string | undefined;
  // Names the step in a failure message; the build itself has none.
  label?: string;
}

// The project's own build-and-install command for one device. Metro runs separately, and
// BKB opens the app afterwards, so the command neither starts a bundler nor launches.
export function buildCommand(
  project: Project,
  device: Device,
  port: number,
  exists: Exists = existsSync,
  // What `expo run --device` accepts for this device (see expo-device.ts); the serial by default.
  expoDevice?: string,
): BuildCommand {
  const serial = device.id.slice(device.id.indexOf(':') + 1);
  const android = device.platform === 'android';
  if (!android && device.kind !== 'simulator')
    throw new Error('Physical iOS devices are not supported.');
  const expo = join(project.root, 'node_modules/expo/bin/cli');
  if (project.framework === 'expo' && exists(expo)) {
    const run = android ? 'run:android' : 'run:ios';
    // expo run rejects --port with --no-bundler; Connect points the app at Metro.
    const args = [expo, run, '--device', expoDevice ?? serial, '--no-bundler'];
    return { file: 'node', args, cwd: project.root };
  }
  // run-android, given a device, makes older RN CLIs build every variant (release too);
  // the Gradle task it runs otherwise installs the debug build on ANDROID_SERIAL only.
  if (android) {
    const gradlew = join(project.root, 'android/gradlew');
    if (!exists(gradlew)) throw new Error('android/gradlew was not found in the project.');
    const args = ['installDebug', `-PreactNativeDevServerPort=${port}`];
    return { file: gradlew, args, cwd: join(project.root, 'android'), serial };
  }
  const cli = join(project.root, 'node_modules/react-native/cli.js');
  if (!exists(cli))
    throw new Error(
      'React Native CLI not found in node_modules. Install the project dependencies.',
    );
  const args = [cli, 'run-ios', '--udid', serial, '--port', String(port), '--no-packager'];
  return { file: 'node', args, cwd: project.root };
}

// Gradle needs ANDROID_HOME and a JDK; an app opened from Finder may have neither set.
export function buildEnvironment(
  env: NodeJS.ProcessEnv,
  nodePath: string,
  adbPath: string | undefined,
  exists: Exists = existsSync,
): NodeJS.ProcessEnv {
  const androidHome =
    env.ANDROID_HOME ?? env.ANDROID_SDK_ROOT ?? (adbPath ? dirname(dirname(adbPath)) : undefined);
  const javaHome = env.JAVA_HOME ?? (exists(STUDIO_JDK) ? STUDIO_JDK : undefined);
  return {
    ...env,
    PATH: dirname(nodePath) + delimiter + (env.PATH ?? ''),
    ...(androidHome ? { ANDROID_HOME: androidHome } : {}),
    ...(javaHome ? { JAVA_HOME: javaHome } : {}),
    CI: 'false',
    EXPO_NO_TELEMETRY: '1',
  };
}

// One build per project at a time. Output goes to Console; `installed` runs after success.
export class AppBuildService {
  private readonly running = new Map<string, number>();

  constructor(
    private readonly store: SessionStore,
    private readonly installed: (project: Project, deviceId: string) => Promise<void>,
  ) {}

  // `rebuild` runs the native preparation first (see app-rebuild.ts).
  async start(project: Project, device: Device, port: number, rebuild = false): Promise<void> {
    if (this.running.has(project.workspaceId)) throw new Error('A build is already running.');
    const expoDevice =
      project.framework === 'expo' ? await expoDeviceArgument(project.root, device) : undefined;
    const build = buildCommand(project, device, port, existsSync, expoDevice);
    const steps = [...(rebuild ? await this.preparation(project, device) : []), build];
    const node = await resolveNode(project.root);
    const env = buildEnvironment(process.env, node.path, this.store.tools.adb);
    const target = processTarget(project, 'Build', `http://127.0.0.1:${port}`);
    this.store.targets.set(target.id, target);
    this.running.set(project.workspaceId, 0);
    this.publish({ ...this.base(project, device), status: 'building' });
    void this.runSteps(project, device, steps, { node: node.path, env, target });
  }

  private async preparation(project: Project, device: Device): Promise<BuildCommand[]> {
    const folder = device.platform === 'android' ? 'android' : 'ios';
    const exists = existsSync(join(project.root, folder));
    const ignored = exists ? await gitIgnored(project.root, folder) : undefined;
    return nativePreparation(project, device, { exists, ignored });
  }

  private async runSteps(
    project: Project,
    device: Device,
    steps: BuildCommand[],
    context: { node: string; env: NodeJS.ProcessEnv; target: Target },
  ): Promise<void> {
    let code: number | null = 0;
    let failed: BuildCommand | undefined;
    try {
      for (const step of steps) {
        code = await this.runStep(project, step, context);
        if (code !== 0) {
          failed = step;
          break;
        }
      }
    } catch (error) {
      this.ended(project, context.target);
      this.publish({
        ...this.base(project, device),
        status: 'failed',
        message: error instanceof Error ? error.message : 'The build could not start.',
      });
      return;
    }
    this.ended(project, context.target);
    await this.finish(project, device.id, code, failed?.label);
  }

  private runStep(
    project: Project,
    step: BuildCommand,
    context: { node: string; env: NodeJS.ProcessEnv; target: Target },
  ): Promise<number | null> {
    return new Promise((resolve, reject) => {
      const child = spawn(step.file === 'node' ? context.node : step.file, step.args, {
        cwd: step.cwd,
        detached: true,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: step.serial ? { ...context.env, ANDROID_SERIAL: step.serial } : context.env,
      });
      this.running.set(project.workspaceId, child.pid ?? 0);
      captureOutput(this.store, project, context.target, child);
      child.once('error', reject);
      child.once('exit', resolve);
    });
  }

  private ended(project: Project, target: Target): void {
    this.running.delete(project.workspaceId);
    this.store.targets.set(target.id, { ...target, status: 'disconnected' });
  }

  close(): void {
    for (const pid of this.running.values()) if (pid) killGroup(pid);
    this.running.clear();
  }

  private async finish(
    project: Project,
    deviceId: string,
    code: number | null,
    step = 'Build',
  ): Promise<void> {
    const base = { workspaceId: project.workspaceId, deviceId };
    if (code !== 0) {
      this.publish({
        ...base,
        status: 'failed',
        message: `${step} exited with code ${code ?? 'unknown'}. See Console for its output.`,
      });
      return;
    }
    this.publish({ ...base, status: 'installed' });
    await this.installed(project, deviceId).catch((error: unknown) =>
      this.publish({
        ...base,
        status: 'failed',
        message: error instanceof Error ? error.message : 'The app did not open after the build.',
      }),
    );
  }

  private base(project: Project, device: Device): { workspaceId: string; deviceId: string } {
    return { workspaceId: project.workspaceId, deviceId: device.id };
  }

  private publish(state: AppBuildState): void {
    this.store.appBuilds.set(state.workspaceId, state);
  }
}
