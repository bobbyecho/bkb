import { z } from 'zod';
const id = z.string().min(1).max(256);
export const lanPairingActionSchema = z.discriminatedUnion('operation', [
  z.strictObject({ operation: z.literal('start'), workspaceId: id, appId: id, address: z.ipv4() }),
  z.strictObject({ operation: z.literal('stop'), workspaceId: id }),
]);
export const lanPairingSessionSchema = z.strictObject({
  id,
  workspaceId: id,
  appId: id,
  address: z.ipv4(),
  endpoint: z.string().max(2048),
  expiresAt: z.number().finite(),
  setup: z.strictObject({
    $schema: z.string().max(512),
    version: z.number().int(),
    projectId: id,
    name: id,
    token: z.string().min(32).max(256),
    android: z.strictObject({ id, variant: id }).optional(),
    ios: z.strictObject({ id, scheme: id.optional(), configuration: id }).optional(),
    connection: z.strictObject({ endpoint: z.string().max(2048) }).optional(),
  }),
});
export const lanInterfaceSchema = z.strictObject({ name: id, address: z.ipv4() });
export type LanPairingAction = z.infer<typeof lanPairingActionSchema>;
export type LanPairingSession = z.infer<typeof lanPairingSessionSchema>;
export type LanInterface = z.infer<typeof lanInterfaceSchema>;
