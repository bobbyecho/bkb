import { randomBytes, randomUUID } from 'node:crypto';
import { mkdir, readFile, realpath, rename, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { z } from 'zod';
import type { Project } from '@bkb/protocol';
import { NOT_REACT_NATIVE_MESSAGE, parseJsonFrame, projectSchema } from '@bkb/protocol';
import { detectRunEngine } from './run-engine';
import type { SessionStore } from './store';

const packageSchema = z.object({
  name: z.string().optional(),
  dependencies: z.record(z.string(), z.string()).optional(),
  devDependencies: z.record(z.string(), z.string()).optional(),
});

// `fallbackToken` is the token an earlier file held (see `bkb import`): used when the file holds none.
export async function inspectProject(root: string, fallbackToken?: string): Promise<Project> {
  const canonicalRoot = await realpath(root);
  const metadata = packageSchema.parse(
    parseJsonFrame(await readFile(join(canonicalRoot, 'package.json'), 'utf8')),
  );
  const dependencies = { ...metadata.devDependencies, ...metadata.dependencies };
  const rn = dependencies['react-native'];
  if (!rn) throw new Error(NOT_REACT_NATIVE_MESSAGE);
  const identity = await configuredIdentity(canonicalRoot);
  const project: Project = {
    id: identity.projectId,
    workspaceId: randomUUID(),
    name: identity.name ?? metadata.name ?? basename(canonicalRoot),
    root: canonicalRoot,
    framework: await detectRunEngine(canonicalRoot, !!dependencies.expo),
    reactNativeVersion: rn,
    token: identity.token ?? fallbackToken ?? randomBytes(32).toString('hex'),
    metroEndpoints: [],
  };
  if (dependencies.expo) project.expoVersion = dependencies.expo;
  return project;
}

const fileIdentitySchema = z.object({
  projectId: z.string().min(1).max(256),
  token: z.string().min(32).max(256).optional(),
  name: z.string().trim().min(1).max(256).optional(),
  // The shape before `token` moved to the top level.
  connection: z.object({ token: z.string().min(32).max(256).optional() }).optional(),
});

// A project added after `bkb init` (or after an earlier BKB) keeps the ID and token the file
// already holds, so the app that reads the file stays paired. Without a file both are new.
async function configuredIdentity(
  root: string,
): Promise<{ projectId: string; token: string | undefined; name: string | undefined }> {
  try {
    const content = parseJsonFrame(await readFile(join(root, 'bkb.config.json'), 'utf8'));
    const file = fileIdentitySchema.parse(content);
    return {
      projectId: file.projectId,
      token: file.token ?? file.connection?.token,
      name: file.name,
    };
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT')
      return { projectId: randomUUID(), token: undefined, name: undefined };
    throw new Error('Invalid bkb.config.json. Expected a nonempty projectId.', { cause: error });
  }
}

export async function loadProjects(directory: string, store: SessionStore): Promise<void> {
  try {
    const content = parseJsonFrame(await readFile(join(directory, 'projects.json'), 'utf8'));
    for (const row of z.array(projectSchema).parse(content)) {
      const { expoVersion, ...fields } = row;
      const project: Project = { ...fields };
      if (expoVersion !== undefined) project.expoVersion = expoVersion;
      // Native folders and the manifest may have changed since the project was added.
      project.framework = await detectRunEngine(project.root, expoVersion !== undefined);
      store.projects.set(project.workspaceId, project);
    }
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return;
    store.notice('Saved project configuration could not be loaded. Existing files were preserved.');
  }
}

export async function saveProjects(directory: string, store: SessionStore): Promise<void> {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const destination = join(directory, 'projects.json');
  await writeFile(`${destination}.tmp`, JSON.stringify([...store.projects.values()], null, 2), {
    mode: 0o600,
  });
  await rename(`${destination}.tmp`, destination);
}
