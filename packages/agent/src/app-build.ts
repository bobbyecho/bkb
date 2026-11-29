import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { delimiter, dirname, join } from 'node:path';
import type { AppBuildState, Device, Project, Target } from '@bkb/protocol';
import type { SessionStore } from './store';
import { gitIgnored } from './gitignore';
import { nativePreparation } from './app-rebuild';
import type { BuildCommand } from './app-rebuild';
import { resolveNode } from './node-runtime';
import { userEnvironment } from './shell-env';
import { expoDeviceArgument } from './expo-device';
import { captureOutput, killGroup, processTarget } from './process-output';

type Exists = (path: string) => boolean;

const STUDIO_JDK = '/Applications/Android Studio.app/Contents/jbr/Contents/Home';

export type { BuildCommand };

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
    args.push(...expoVariantArguments(project, android));
    return { file: 'node', args, cwd: project.root };
  }
  // run-android, given a device, makes older RN CLIs build every variant (release too);
  // the Gradle task it runs otherwise installs the debug build on ANDROID_SERIAL only.
  if (android) {
    const gradlew = join(project.root, 'android/gradlew');
    if (!exists(gradlew)) throw new Error('android/gradlew was not found in the project.');
    const variant = project.build?.androidVariant;
    const task = variant
      ? `install${variant[0]?.toUpperCase()}${variant.slice(1)}`
      : 'installDebug';
    const args = [task, `-PreactNativeDevServerPort=${port}`];
    return { file: gradlew, args, cwd: join(project.root, 'android'), serial };
  }
  const cli = join(project.root, 'node_modules/react-native/cli.js');
  if (!exists(cli))
    throw new Error(
      'React Native CLI not found in node_modules. Install the project dependencies.',
    );
  const args = [cli, 'run-ios', '--udid', serial, '--port', String(port), '--no-packager'];
  if (project.build?.iosScheme) args.push('--scheme', project.build.iosScheme);
  return { file: 'node', args, cwd: project.root };
}

const NO_DEVELOPMENT_BUILD = /No development build \(([^)\s]+)\)/;

// The application ID in Expo's "No development build (ID) ... is installed" error line.
export function missingBuildId(line: string): string | undefined {
  return NO_DEVELOPMENT_BUILD.exec(line)?.[1];
}

// Expo installed one variant and then looked for another: it looks for the production ID unless
// the Application ID (and Android variant) are set.
export function missingBuildMessage(appId: string): string {
  return `Expo looked for ${appId}, but that build is not the one installed. Set the Application ID and Android variant under Build variant and preflight in Setup, then try again.`;
}

// The build variant for `expo run:*`: Gradle variant and application ID, or Xcode scheme and
// configuration. Without them Expo builds and looks for the production identifier.
function expoVariantArguments(project: Project, android: boolean): string[] {
  const build = project.build;
  if (!build) return [];
  if (android)
    return [
      ...(build.androidVariant ? ['--variant', build.androidVariant] : []),
      ...(build.appId ? ['--app-id', build.appId] : []),
    ];
  return [
    ...(build.iosScheme ? ['--scheme', build.iosScheme] : []),
    ...(build.iosConfiguration ? ['--configuration', build.iosConfiguration] : []),
  ];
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
  // The application ID Expo reported as not installed after the last build of a project.
  private readonly missingBuild = new Map<string, string>();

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
    const user = await userEnvironment();
    if (user.problem) this.store.notice(user.problem);
    const env = {
      ...buildEnvironment(user.env, node.path, this.store.tools.adb),
      ...project.build?.env,
    };
    const target = processTarget(project, 'Build', `http://127.0.0.1:${port}`);
    this.store.targets.set(target.id, target);
    this.running.set(project.workspaceId, 0);
    this.missingBuild.delete(project.workspaceId);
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
      captureOutput(this.store, project, context.target, child, (line) => {
        const id = missingBuildId(line);
        if (id) this.missingBuild.set(project.workspaceId, id);
      });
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
    const missing = this.missingBuild.get(project.workspaceId);
    if (code !== 0 && missing) {
      this.publish({ ...base, status: 'failed', message: missingBuildMessage(missing) });
      return;
    }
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
