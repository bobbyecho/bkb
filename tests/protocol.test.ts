import { describe, expect, it } from 'vitest';
import { agentRequestSchema, parseJsonFrame, sdkHelloSchema } from '../packages/protocol/src/index';

describe('untrusted protocol boundaries', () => {
  it('rejects unsupported versions and missing pairing credentials', () => {
    const hello = {
      type: 'hello',
      protocolVersion: 2,
      projectId: 'app',
      runtimeInstanceId: 'runtime',
      app: { id: 'app', name: 'App' },
    };
    expect(sdkHelloSchema.safeParse(hello).success).toBe(false);
    expect(sdkHelloSchema.safeParse({ ...hello, protocolVersion: 1, token: 'short' }).success).toBe(
      false,
    );
  });

  it('rejects arbitrary agent commands', () => {
    expect(
      agentRequestSchema.safeParse({
        id: 'request',
        command: { type: 'execute', shell: 'touch file' },
      }).success,
    ).toBe(false);
  });

  it('bounds JSON nesting before recursive validation', () => {
    expect(() => parseJsonFrame('['.repeat(40) + '0' + ']'.repeat(40))).toThrow('nesting');
    expect(parseJsonFrame('{"message":"braces { [ in text","nested":[1]}')).toEqual({
      message: 'braces { [ in text',
      nested: [1],
    });
  });
});
