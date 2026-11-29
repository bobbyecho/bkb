import { readFile, writeFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { bkbConfigJsonSchema, bkbConfigSchema } from '../packages/protocol/src/bkb-config-schema';
import { buildBkbConfig } from '../packages/protocol/src/bkb-config';

const FILE = new URL('../schemas/v2/bkb.config.schema.json', import.meta.url);

describe('bkb.config.json schema', () => {
  it('matches the checked-in file (pnpm schema:config rewrites it)', async () => {
    if (process.env.BKB_UPDATE_SCHEMA)
      await writeFile(FILE, JSON.stringify(bkbConfigJsonSchema(), null, 2) + '\n');
    expect(JSON.parse(await readFile(FILE, 'utf8'))).toEqual(bkbConfigJsonSchema());
  });

  it('accepts what BKB writes, with the schema link and format version', () => {
    const config = buildBkbConfig({
      projectId: 'p',
      name: 'Orders',
      android: { id: 'com.orders' },
      ios: { id: 'com.orders', scheme: 'Orders' },
      metroPort: 8081,
    });
    expect(config).toMatchObject({
      version: 2,
      android: { variant: 'debug' },
      ios: { configuration: 'Debug' },
    });
    expect(config.$schema).toContain('/schemas/v2/bkb.config.schema.json');
    expect(bkbConfigSchema.safeParse(config).success).toBe(true);
  });

  it('describes every field', () => {
    const properties = bkbConfigJsonSchema().properties as Record<string, { description?: string }>;
    for (const name of ['$schema', 'version', 'projectId', 'name', 'android', 'ios'])
      expect(properties[name]?.description).toBeTruthy();
  });
});
