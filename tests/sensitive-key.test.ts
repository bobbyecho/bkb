import { expect, it } from 'vitest';
import { isSensitiveKey } from '../packages/protocol/src/sensitive-key';

it('flags key names that carry credentials, in any letter case', () => {
  for (const key of [
    'authorization',
    'Set-Cookie',
    'password',
    'passwd',
    'clientSecret',
    'accessToken',
    'api_key',
    'apiKey',
    'API-KEY',
    'credentials',
  ])
    expect(isSensitiveKey(key), key).toBe(true);
});

it('leaves ordinary key names alone', () => {
  for (const key of ['items', 'total', 'theme', 'user.name', 'keyboard', ''])
    expect(isSensitiveKey(key), key).toBe(false);
});
