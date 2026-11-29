import { describe, expect, it } from 'vitest';
import { resolveProjectConfig } from '../packages/sdk/src/project-config';
import type { BkbProjectFile } from '../packages/sdk/src/project-config';

const file: BkbProjectFile = {
  projectId: 'p',
  token: 't'.repeat(32),
  name: 'Nexa',
  android: { id: 'systems.bukan.nexa.staging' },
  ios: { id: 'systems.bukan.nexa' },
};

describe('project file to SDK configuration', () => {
  it('uses the block of the platform the app runs on, with the project name', () => {
    expect(resolveProjectConfig(file, 'android')?.app).toEqual({
      id: 'systems.bukan.nexa.staging',
      name: 'Nexa',
    });
    expect(resolveProjectConfig(file, 'ios')?.app.id).toBe('systems.bukan.nexa');
  });

  it('still reads the one app block of format 1 for both platforms', () => {
    const old: BkbProjectFile = {
      projectId: 'p',
      token: 't'.repeat(32),
      app: { id: 'com.old', name: 'Old', version: '1' },
    };
    expect(resolveProjectConfig(old, 'ios')?.app).toEqual({
      id: 'com.old',
      name: 'Old',
      version: '1',
    });
  });

  it('is null without a file or without an ID for the platform', () => {
    expect(resolveProjectConfig(null, 'android')).toBeNull();
    const androidOnly: BkbProjectFile = {
      projectId: 'p',
      token: 't'.repeat(32),
      android: { id: 'com.a' },
    };
    expect(resolveProjectConfig(androidOnly, 'ios')).toBeNull();
  });

  it('passes the Metro port and connection override through', () => {
    const config = resolveProjectConfig(
      { ...file, metro: { port: 8090 }, connection: { endpoint: 'ws://10.0.0.2:8347' } },
      'android',
    );
    expect(config).toMatchObject({
      metro: { port: 8090 },
      connection: { endpoint: 'ws://10.0.0.2:8347' },
    });
  });
});
