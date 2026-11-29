import { describe, expect, it } from 'vitest';
import { configProblems } from '../apps/desktop/src/renderer/config-problems';

const file = (extra: object = {}): string =>
  JSON.stringify({ projectId: 'p', name: 'n', android: { id: 'a.b.c' }, ...extra }, null, 2);

describe('problems in the text of bkb.config.json', () => {
  it('finds none in a file that passes the schema', () => {
    expect(configProblems(file({ preflight: ['pnpm env:dev'] }))).toEqual([]);
  });

  it('points at the line where the JSON stops making sense', () => {
    const [problem] = configProblems('{\n  "projectId": "p",\n  "name": \n}');
    expect(problem?.line).toBeGreaterThanOrEqual(3);
    expect(problem?.message).not.toMatch(/position/);
  });

  it('points at the member a schema problem is about', () => {
    const text = file({ android: { id: 'not an id' } });
    const [problem] = configProblems(text);
    expect(problem?.message).toMatch(/^android\.id: /);
    expect(text.slice(problem?.from, problem?.to)).toContain('not an id');
    expect(problem?.line).toBe(text.slice(0, problem?.from).split('\n').length);
  });

  it('names an entry of a list by its position', () => {
    const text = file({ preflight: ['ok', ''] });
    const [problem] = configProblems(text);
    expect(problem?.message).toMatch(/^preflight\[1\]: /);
    expect(text.slice(problem?.from, problem?.to)).toBe('""');
  });

  it('reports every problem, and a value that is not an object', () => {
    expect(configProblems(file({ name: '', android: { id: 'x' } })).length).toBe(2);
    expect(configProblems('[1]')[0]?.message).toBe('The file must be a JSON object.');
  });
});
