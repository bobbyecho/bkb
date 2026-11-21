import { z } from 'zod';
import { previewRequestSchema, previewFrameSchema } from './preview';
const number = z.number().finite().min(-100000).max(100000);
const size = z.number().finite().positive().max(100000);
export const inspectorGeometrySchema = z.strictObject({
  rootId: z.string().min(1).max(256).optional(),
  root: z.strictObject({ pageX: number, pageY: number, width: size, height: size }),
  pixelRatio: z.number().positive().max(16),
  screen: z.strictObject({ width: size, height: size }),
  interfaceOrientation: z
    .enum(['portrait', 'portrait-upside-down', 'landscape-left', 'landscape-right'])
    .optional(),
});
const source = z.strictObject({
  file: z.string().min(1).max(4096),
  line: z.number().int().positive(),
  column: z.number().int().positive(),
});
export const inspectorSelectionSchema = z
  .strictObject({
    hierarchy: z
      .array(z.strictObject({ name: z.string().max(128), source: source.optional() }))
      .min(1)
      .max(40),
    selectedIndex: z.number().int().min(0).max(39),
    props: z.json(),
    source: source.optional(),
    frame: z.strictObject({ left: number, top: number, width: size, height: size }),
  })
  .refine((selection) => selection.selectedIndex < selection.hierarchy.length);
export const inspectorActionSchema = z.strictObject({
  scope: previewRequestSchema,
  instanceId: z.string().min(1).max(256),
  command: z.discriminatedUnion('operation', [
    z.strictObject({ operation: z.literal('measure') }),
    z.strictObject({
      operation: z.literal('inspect'),
      x: number,
      y: number,
      index: z.number().int().min(0).max(39).optional(),
    }),
  ]),
});
export const inspectorDataSchema = z.union([inspectorGeometrySchema, inspectorSelectionSchema]);
export const inspectorReplySchema = z.strictObject({
  type: z.literal('inspector-result'),
  requestId: z.uuid(),
  instanceId: z.string().max(256),
  data: inspectorDataSchema.optional(),
  error: z.string().max(512).optional(),
});
export const inspectionFrameSchema = z.strictObject({
  id: z.uuid(),
  frame: previewFrameSchema,
  expiresAt: z.number(),
});
export const inspectionPointSchema = z.strictObject({
  id: z.uuid(),
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  index: z.number().int().min(0).max(39).optional(),
});
export type InspectorAction = z.infer<typeof inspectorActionSchema>;
export type InspectionPoint = z.infer<typeof inspectionPointSchema>;
export type InspectionFrame = z.infer<typeof inspectionFrameSchema>;

export const inspectorNavigationSchema = z.discriminatedUnion('status', [
  z.strictObject({ status: z.literal('available'), id: z.uuid() }),
  z.strictObject({ status: z.literal('unavailable'), reason: z.string().max(512) }),
]);
export const inspectorResultSchema = inspectorSelectionSchema.safeExtend({
  navigation: inspectorNavigationSchema,
});
export type InspectorNavigationState = z.infer<typeof inspectorNavigationSchema>;
export type InspectorResult = z.infer<typeof inspectorResultSchema>;
