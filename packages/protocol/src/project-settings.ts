import { z } from 'zod';
import { APP_ID_PATTERN, APP_VARIANT_PATTERN } from './bkb-config';
import type { ProjectSettingsInput } from './bkb-config';

const environmentName = z.string().regex(/^[A-Za-z_][A-Za-z0-9_]{0,63}$/);

// Shell commands, in order, run before a build or a Metro start once the owner approved them.
export const preflightStepsSchema = z.array(z.string().trim().min(1).max(2048)).max(8);

// What Setup saves to bkb.config.json. An empty `env` or `preflight` removes the key from the
// file; an absent `metroPort` or `endpoint` removes the override, so BKB's own choice applies.
export const projectSettingsSchema = z.strictObject({
  name: z.string().trim().min(1).max(256),
  android: z
    .strictObject({
      id: z.string().regex(APP_ID_PATTERN).optional(),
      variant: z.string().regex(APP_VARIANT_PATTERN).optional(),
    })
    .optional(),
  ios: z
    .strictObject({
      id: z.string().regex(APP_ID_PATTERN).optional(),
      scheme: z.string().min(1).max(128).optional(),
      configuration: z.string().min(1).max(64).optional(),
    })
    .optional(),
  env: z.record(environmentName, z.string().max(1024)),
  preflight: preflightStepsSchema,
  metroPort: z.number().int().min(1024).max(65535).optional(),
  endpoint: z
    .string()
    .max(2048)
    .regex(/^wss?:\/\/[^\s#]+$/)
    .optional(),
});

// The build arguments one action derives from the project file: what differs from the build
// tools' own defaults. Never saved.
export const buildSettingsSchema = z.strictObject({
  appId: z.string().min(1).max(256).optional(),
  androidVariant: z.string().regex(APP_VARIANT_PATTERN).optional(),
  iosScheme: z.string().min(1).max(128).optional(),
  iosConfiguration: z.string().min(1).max(64).optional(),
  // Added to the environment of the build, Metro and preflight processes.
  env: z.record(environmentName, z.string().max(1024)).optional(),
});

export type BuildSettings = z.infer<typeof buildSettingsSchema>;
export type ProjectSettings = z.infer<typeof projectSettingsSchema>;

// Fails to compile when the schema and the interface the file writer takes drift apart.
export const matchesInput = (settings: ProjectSettings): ProjectSettingsInput => settings;
