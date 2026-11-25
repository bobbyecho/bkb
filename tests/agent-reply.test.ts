import { describe, expect, it } from 'vitest';
import { agentReplySchema } from '../packages/protocol/src';

describe('agent replies the desktop accepts', () => {
  it('accepts a network body reply, which carries no snapshot', () => {
    const reply = {
      id: 'r1',
      ok: true,
      networkBody: { text: '{"rows":[]}', length: 11, done: true },
    };
    expect(agentReplySchema.safeParse(reply).success).toBe(true);
  });

  it('accepts a snapshot reply and an error reply', () => {
    expect(agentReplySchema.safeParse({ id: 'r2', ok: true, snapshot: {} }).success).toBe(true);
    expect(agentReplySchema.safeParse({ id: 'r3', ok: false, error: 'No.' }).success).toBe(true);
  });
});
