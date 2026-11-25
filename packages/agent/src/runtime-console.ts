import { z } from 'zod';
import type { JsonValue, LogLevel } from '@bkb/protocol';
const consoleSchema = z.object({
  method: z.literal('Runtime.consoleAPICalled'),
  params: z.object({
    type: z.string(),
    args: z
      .array(
        z.object({
          value: z.json().optional(),
          description: z.string().optional(),
          type: z.string().optional(),
        }),
      )
      .max(100),
  }),
});
const exceptionSchema = z.object({
  method: z.literal('Runtime.exceptionThrown'),
  params: z.object({
    exceptionDetails: z.object({
      text: z.string().max(65536),
      exception: z.object({ description: z.string().max(65536).optional() }).optional(),
    }),
  }),
});
export function runtimeConsoleEvent(
  message: unknown,
): { name: string; payload: JsonValue; level: LogLevel } | undefined {
  const error = exceptionSchema.safeParse(message);
  if (error.success) {
    const details = error.data.params.exceptionDetails;
    const text = details.exception?.description ?? details.text;
    return {
      name: text.slice(0, 512) || 'Uncaught runtime exception',
      payload: { text: details.text, description: text },
      level: 'error',
    };
  }
  const result = consoleSchema.safeParse(message);
  if (!result.success) return;
  const payload: JsonValue[] = result.data.params.args.map((argument) =>
    argument.value === undefined
      ? (argument.description ?? argument.type ?? '[value unavailable]')
      : argument.value,
  );
  const type = result.data.params.type;
  const level: LogLevel =
    type === 'error' || type === 'assert'
      ? 'error'
      : type === 'warning'
        ? 'warn'
        : type === 'debug'
          ? 'debug'
          : type === 'log'
            ? 'log'
            : 'info';
  const name = payload
    .map((value) => (typeof value === 'string' ? value : JSON.stringify(value)))
    .join(' ')
    .slice(0, 512);
  return { name: name || 'console', payload, level };
}
