import { z } from 'zod';
import {
  APP_ID_PATTERN,
  APP_VARIANT_PATTERN,
  CONFIG_SCHEMA_URL,
  CONFIG_VERSION,
  DEFAULT_ANDROID_VARIANT,
  DEFAULT_IOS_CONFIGURATION,
} from './bkb-config';
import type { BkbConfigFile } from './bkb-config';

const environmentName = z.string().regex(/^[A-Za-z_][A-Za-z0-9_]{0,63}$/);

// The JSON Schema of bkb.config.json (`schemas/v2/bkb.config.schema.json`) is generated from
// this definition. It stays out of bkb-config.ts so the SDK and the CLI do not bundle zod.
export const bkbConfigSchema = z.object({
  $schema: z
    .string()
    .optional()
    .describe('Link to this schema, so editors validate and complete the file.'),
  version: z
    .number()
    .int()
    .min(1)
    .optional()
    .describe(`Version of this file format, currently ${CONFIG_VERSION}. Not the BKB release.`),
  projectId: z.string().min(1).max(256).describe('Identifies the project to BKB.'),
  name: z.string().min(1).max(256).describe('The project name BKB shows.'),
  android: z
    .object({
      id: z.string().regex(APP_ID_PATTERN).describe('Android application ID (applicationId).'),
      variant: z
        .string()
        .regex(APP_VARIANT_PATTERN)
        .optional()
        .describe(
          `Gradle variant BKB builds, for example stagingDebug. Default: ${DEFAULT_ANDROID_VARIANT}.`,
        ),
    })
    .optional()
    .describe('How BKB builds and opens the Android app.'),
  ios: z
    .object({
      id: z.string().regex(APP_ID_PATTERN).describe('iOS bundle identifier.'),
      scheme: z.string().min(1).max(128).optional().describe('Xcode scheme BKB builds.'),
      configuration: z
        .string()
        .min(1)
        .max(64)
        .optional()
        .describe(`Xcode configuration BKB builds. Default: ${DEFAULT_IOS_CONFIGURATION}.`),
    })
    .optional()
    .describe('How BKB builds and opens the iOS app.'),
  env: z
    .record(environmentName, z.string().max(1024))
    .optional()
    .describe('Environment variables for the build, Metro and preflight commands.'),
  preflight: z
    .array(z.string().min(1).max(2048))
    .max(8)
    .optional()
    .describe(
      'Shell commands run in the project folder before a build or Metro start, in order. BKB runs them only after you approve them.',
    ),
  metro: z
    .object({
      port: z
        .number()
        .int()
        .min(1024)
        .max(65535)
        .describe('Override of the Metro port BKB chose for this project. Leave it out.'),
    })
    .optional()
    .describe('Optional. BKB keeps its own Metro port; set this only to force one.'),
  connection: z
    .object({
      endpoint: z
        .url()
        .describe('Override of the BKB listener address, for example one on the LAN.'),
    })
    .optional()
    .describe('Optional. The app reaches BKB on its own; set this only to override it.'),
});

export interface ConfigIssue {
  // Where in the file: ['android', 'id'], ['preflight', 0]; empty for the file as a whole.
  path: (string | number)[];
  message: string;
}

// What is wrong with a parsed file, one entry per problem, in words the owner can act on.
export function configIssues(value: unknown): ConfigIssue[] {
  const result = bkbConfigSchema.safeParse(value);
  if (result.success) return [];
  return result.error.issues.map((issue) => ({
    path: issue.path.filter((part): part is string | number => typeof part !== 'symbol'),
    message: issue.code === 'invalid_format' ? 'Not in the expected format.' : issue.message,
  }));
}

// "android.id: Not in the expected format." for a list of problems.
export function describeIssue(issue: ConfigIssue): string {
  const where = issue.path.reduce<string>(
    (text, part) =>
      typeof part === 'number' ? `${text}[${part}]` : text ? `${text}.${part}` : part,
    '',
  );
  return where ? `${where}: ${issue.message}` : issue.message;
}

// Fails to compile when the file's TypeScript shape and this schema drift apart.
export const matchesSchema = (config: BkbConfigFile): z.infer<typeof bkbConfigSchema> => config;

// The checked-in schema: draft-07 for the widest editor support.
export function bkbConfigJsonSchema(): Record<string, unknown> {
  // `input` keeps objects open: a file may carry fields a newer BKB added.
  const schema = z.toJSONSchema(bkbConfigSchema, { target: 'draft-7', io: 'input' }) as Record<
    string,
    unknown
  >;
  delete schema.$schema;
  return {
    $schema: 'http://json-schema.org/draft-07/schema#',
    $id: CONFIG_SCHEMA_URL,
    title: 'BKB project file (bkb.config.json)',
    ...schema,
  };
}
