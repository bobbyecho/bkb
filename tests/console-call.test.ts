import { describe, expect, it } from 'vitest';
import type { LogEvent } from '../packages/protocol/src';
import {
  channelLabel,
  consoleArguments,
  consoleRowText,
  consoleText,
  cutNotice,
  isConsoleCall,
  loadsByItself,
  sourceLabel,
  valuesToLoad,
} from '../apps/desktop/src/renderer/console-call';

function call(payload: LogEvent['payload'], change: Partial<LogEvent> = {}): LogEvent {
  return {
    eventId: 'event-1',
    sequence: 1,
    timestamp: 1_000,
    channel: 'console',
    name: 'first argument',
    kind: 'log',
    level: 'log',
    payload,
    tags: {},
    projectId: 'project',
    workspaceId: 'workspace',
    targetId: 'target',
    runtimeInstanceId: 'runtime',
    source: 'sdk',
    ...change,
  };
}

describe('console arguments', () => {
  it('keeps a string raw, with its real line breaks and no quotes', () => {
    const [argument] = consoleArguments(['Cannot connect.\n\nTry "this".']);
    expect(argument).toMatchObject({ kind: 'Text', text: 'Cannot connect.\n\nTry "this".' });
  });

  it('pretty prints objects and strings that are complete JSON', () => {
    const [object, text, broken] = consoleArguments([{ a: 1 }, '{"b":[1,2]}', '{not json']);
    expect(object).toMatchObject({ kind: 'JSON', text: '{\n  "a": 1\n}' });
    expect(text).toMatchObject({ kind: 'JSON', text: '{\n  "b": [\n    1,\n    2\n  ]\n}' });
    expect(broken).toMatchObject({ kind: 'Text', text: '{not json' });
  });

  it('numbers the arguments from 1 and sizes them', () => {
    const args = consoleArguments(['token valid', 42, null, 'x'.repeat(2048)]);
    expect(args.map((argument) => [argument.position, argument.kind, argument.text])).toEqual([
      [1, 'Text', 'token valid'],
      [2, 'Value', '42'],
      [3, 'Value', 'null'],
      [4, 'Text', 'x'.repeat(2048)],
    ]);
    expect(args[3]?.size).toBe('2.0 kB');
  });

  it('copies the arguments joined like a console prints them', () => {
    expect(consoleText(['token valid', 'abc', 7])).toBe('token valid abc 7');
  });
});

describe('console call recognition and the Source label', () => {
  it('recognises the SDK console capture with an array payload only', () => {
    expect(isConsoleCall(call(['a']))).toBe(true);
    expect(isConsoleCall(call({ a: 1 }))).toBe(false);
    expect(isConsoleCall(call(['a'], { channel: 'auth' }))).toBe(false);
    expect(isConsoleCall(call(['a'], { source: 'metro' }))).toBe(false);
  });

  it('names each source once for the list, the detail and the filter', () => {
    expect(sourceLabel(call([]))).toBe('App console');
    expect(sourceLabel(call([], { channel: 'auth' }))).toBe('auth');
    expect(sourceLabel(call([], { source: 'metro', channel: 'metro' }))).toBe('Metro');
    expect(sourceLabel(call([], { source: 'runtime' }))).toBe('JS runtime');
    expect(sourceLabel(call([], { source: 'native', channel: 'tag' }))).toBe('Native');
    expect(channelLabel('console')).toBe('App console');
    expect(channelLabel('auth')).toBe('auth');
  });
});

describe('console list rows', () => {
  it('shows the first line, then the other arguments on one line', () => {
    expect(consoleRowText(['token valid', 'eyJhbGci', { id: 1 }])).toEqual({
      message: 'token valid',
      preview: 'eyJhbGci {"id":1}',
    });
    expect(consoleRowText(['Cannot connect.\n\nTry this.'])).toEqual({
      message: 'Cannot connect.',
      preview: 'Try this.',
    });
    expect(consoleRowText([{ a: 1 }])).toEqual({ message: '{"a":1}', preview: '' });
  });

  it('clips a long preview', () => {
    expect(consoleRowText(['x', 'y'.repeat(500)]).preview).toHaveLength(200);
  });
});

describe('long console arguments in the detail', () => {
  const preview = (text: string, size: number, kind: 'string' | 'json' = 'string') => ({
    __bkbValue: kind,
    preview: text,
    size,
    bodyId: 'id-' + size,
  });

  it('shows a loaded value like a complete one, JSON pretty printed, with its full size', () => {
    const value = preview('{"a":1,', 8300, 'json');
    const full = new Map([[value.bodyId, '{"a":1,"b":[2,3]}']]);
    const [argument] = consoleArguments([value], full);
    expect(argument).toMatchObject({ kind: 'JSON', size: '8.3 kB' });
    expect(argument?.text).toBe(JSON.stringify({ a: 1, b: [2, 3] }, null, 2));
    expect(argument?.cut).toBeUndefined();
  });

  it('pretty prints a string whose full value is JSON and keeps other text raw', () => {
    const json = preview('{"x":', 5000);
    const text = preview('plain', 5000);
    const [first, second] = consoleArguments(
      [json, { ...text, bodyId: 'other' }],
      new Map([
        [json.bodyId, '{"x":{"y":1}}'],
        ['other', 'line one\nline two'],
      ]),
    );
    expect(first?.text).toBe('{\n  "x": {\n    "y": 1\n  }\n}');
    expect(second).toMatchObject({ kind: 'Text', text: 'line one\nline two' });
  });

  it('keeps an unparsable cut preview raw and reports what is shown', () => {
    const value = preview('{"a": [1, 2', 2_200_000, 'json');
    const [argument] = consoleArguments([value]);
    expect(argument?.text).toBe('{"a": [1, 2');
    expect(argument && cutNotice(argument, 'large')).toBe(
      'Showing the first 11 B of 2.2 MB. Copy argument 1 copies all.',
    );
  });
});

describe('long console argument notices and Copy logs', () => {
  const preview = (text: string, size: number, kind: 'string' | 'json' = 'string') => ({
    __bkbValue: kind,
    preview: text,
    size,
    bodyId: 'id-' + size,
  });

  it('words the notices for loading and for a value the agent no longer keeps', () => {
    const [argument] = consoleArguments([preview('start', 5000)]);
    if (!argument) throw new Error('No argument');
    expect(cutNotice(argument, 'loading')).toContain('Loading the full value.');
    expect(cutNotice(argument, 'gone')).toContain('no longer kept');
    expect(
      cutNotice({ position: 1, kind: 'Text', text: 'x', size: '1 B' }, 'gone'),
    ).toBeUndefined();
  });

  it('loads by itself only the values up to 1 MB', () => {
    const small = preview('a', 1024 * 1024);
    const large = preview('b', 1024 * 1024 + 1);
    expect(valuesToLoad(['text', small, large, { n: 1 }])).toEqual([small]);
    expect(loadsByItself(large)).toBe(false);
  });

  it('assembles Copy logs from the full values, and from previews for those missing', () => {
    const first = preview('/outlets/15', 5000);
    const second = { ...preview('{"data"', 6000, 'json'), bodyId: 'two' };
    const payload = [first, second, 'tail'];
    expect(consoleText(payload, new Map([[first.bodyId, '/outlets/15/dashboard']]))).toBe(
      '/outlets/15/dashboard {"data" tail',
    );
    expect(
      consoleText(
        payload,
        new Map([
          [first.bodyId, 'a'],
          ['two', '{"k":1}'],
        ]),
      ),
    ).toBe('a {\n  "k": 1\n} tail');
  });

  it('shows the short preview in the list row', () => {
    expect(consoleRowText(['/outlets/15', preview('{"data":[1,2', 9000, 'json')])).toEqual({
      message: '/outlets/15',
      preview: '{"data":[1,2',
    });
  });
});
