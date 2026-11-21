import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  defaultNavigationPreferences,
  navigationPreferencesSchema,
  parseJsonFrame,
} from '@bkb/protocol';
import type { NavigationPreferences, NavigationSettingsState } from '@bkb/protocol';

export class NavigationSettingsStore {
  private writes = Promise.resolve();
  private readonly defaults: NavigationPreferences;
  private readonly filename: string;

  constructor(
    private readonly directory: string,
    isMac: boolean,
  ) {
    this.defaults = defaultNavigationPreferences(isMac);
    this.filename = join(directory, 'navigation-settings.json');
  }

  async read(): Promise<NavigationSettingsState> {
    await this.writes;
    return this.load();
  }

  private async load(): Promise<NavigationSettingsState> {
    let preferences: NavigationPreferences;
    try {
      if ((await stat(this.filename)).size > 65536)
        throw new Error('Source navigation settings are too large.');
      preferences = navigationPreferencesSchema.parse(
        parseJsonFrame(await readFile(this.filename, 'utf8')),
      );
    } catch (error) {
      if (!(error instanceof Error) || !('code' in error) || error.code !== 'ENOENT')
        throw new Error(
          'Could not read source navigation settings. Check navigation-settings.json in the application data directory.',
          { cause: error },
        );
      preferences = navigationPreferencesSchema.parse(this.defaults);
    }
    preferences = navigationPreferencesSchema.parse({
      ...preferences,
      refreshShortcut: preferences.refreshShortcut ?? this.defaults.refreshShortcut,
    });
    return { preferences, defaults: navigationPreferencesSchema.parse(this.defaults) };
  }

  async editorFor(workspaceId: string) {
    const { preferences } = await this.read();
    return (
      preferences.projectEditors?.find((entry) => entry.workspaceId === workspaceId)?.editor ??
      preferences.editor
    );
  }

  save(input: unknown): Promise<NavigationPreferences> {
    const parsed = navigationPreferencesSchema.parse(input);
    const preferences = navigationPreferencesSchema.parse({
      ...parsed,
      refreshShortcut: parsed.refreshShortcut ?? this.defaults.refreshShortcut,
    });
    const operation = this.writes.then(async () => {
      const current = (await this.load()).preferences;
      const merged = navigationPreferencesSchema.parse({
        ...preferences,
        projectEditors: current.projectEditors,
      });
      await this.write(merged);
      return merged;
    });
    this.writes = operation.then(
      () => undefined,
      () => undefined,
    );
    return operation;
  }

  saveProjectEditor(
    workspaceId: string,
    editor: NavigationPreferences['editor'] | null,
  ): Promise<void> {
    const operation = this.writes.then(async () => {
      const current = (await this.load()).preferences;
      const retained = (current.projectEditors ?? []).filter(
        (entry) => entry.workspaceId !== workspaceId,
      );
      if (editor) retained.push({ workspaceId, editor });
      await this.write(
        navigationPreferencesSchema.parse({ ...current, projectEditors: retained.slice(-32) }),
      );
    });
    this.writes = operation.catch(() => undefined);
    return operation;
  }

  private async write(preferences: NavigationPreferences): Promise<void> {
    const encoded = JSON.stringify(preferences, null, 2) + '\n';
    if (Buffer.byteLength(encoded) > 65536)
      throw new Error('Source navigation settings exceed 64 KiB.');
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    const temporary = this.filename + '.' + randomUUID() + '.tmp';
    try {
      await writeFile(temporary, encoded, { mode: 0o600 });
      await rename(temporary, this.filename);
    } finally {
      await rm(temporary, { force: true });
    }
  }
}
