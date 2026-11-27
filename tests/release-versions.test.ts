import { describe, expect, it } from 'vitest';
import { parseCommit, recommendBump } from '../scripts/release/commits.mjs';
import { recommend } from '../scripts/release/plan.mjs';
import {
  askVersion,
  bumpChoices,
  interpretAnswer,
  versionProblem,
} from '../scripts/release/prompt.mjs';
import {
  baseVersion,
  bumpVersion,
  compareSemver,
  isSemver,
  tagFor,
  versionOfTag,
} from '../scripts/release/semver.mjs';

const commit = (subject: string, body = '') => parseCommit({ hash: 'a'.repeat(40), subject, body });

describe('semver', () => {
  it.each(['1.0.0', '0.1.0', '12.34.56', '1.0.0-beta.1'])('accepts %s', (v) =>
    expect(isSemver(v)).toBe(true),
  );
  it.each(['1', '1.0', 'v1.0.0', '01.0.0', '1.0.0.0', '1.0.0-', 'latest', ''])('rejects %s', (v) =>
    expect(isSemver(v)).toBe(false),
  );

  it('orders versions, pre-releases below their release', () => {
    const ascending = [
      '1.0.0-alpha',
      '1.0.0-alpha.1',
      '1.0.0-alpha.beta',
      '1.0.0-beta',
      '1.0.0-beta.2',
      '1.0.0-beta.11',
      '1.0.0-rc.1',
      '1.0.0',
      '1.0.1',
      '1.1.0',
      '2.0.0',
    ];
    for (let index = 1; index < ascending.length; index++) {
      expect(compareSemver(ascending[index - 1] ?? '', ascending[index] ?? '')).toBe(-1);
      expect(compareSemver(ascending[index] ?? '', ascending[index - 1] ?? '')).toBe(1);
    }
    expect(compareSemver('1.2.3', '1.2.3')).toBe(0);
  });

  it('bumps a stable version and strips a pre-release', () => {
    expect(bumpVersion('1.4.2', 'major')).toBe('2.0.0');
    expect(bumpVersion('1.4.2', 'minor')).toBe('1.5.0');
    expect(bumpVersion('1.4.2', 'patch')).toBe('1.4.3');
    expect(baseVersion('1.1.0-beta.1')).toBe('1.1.0');
  });

  it('maps tags to versions and back, ignoring other tags', () => {
    expect(tagFor('1.0.0')).toBe('v1.0.0');
    expect(versionOfTag('v1.0.0')).toBe('1.0.0');
    expect(versionOfTag('v1.0')).toBeUndefined();
    expect(versionOfTag('release-1')).toBeUndefined();
  });
});

describe('reading commits', () => {
  it('parses type, scope, breaking mark and description', () => {
    expect(commit('feat(desktop): Connect always clears the cache (BKB-189)')).toMatchObject({
      type: 'feat',
      scope: 'desktop',
      breaking: false,
      description: 'Connect always clears the cache (BKB-189)',
    });
    expect(commit('refactor!: drop the old wire format')).toMatchObject({
      type: 'refactor',
      breaking: true,
    });
  });

  it('reads a BREAKING CHANGE footer', () => {
    expect(commit('fix: tidy', 'Explains.\n\nBREAKING CHANGE: the port moved').breaking).toBe(true);
  });

  it('keeps a subject that is not conventional as is', () => {
    expect(commit('Initial commit')).toMatchObject({ type: '', description: 'Initial commit' });
  });
});

describe('the recommended bump', () => {
  const bump = (...subjects: string[]) => recommendBump(subjects.map((subject) => commit(subject)));

  it('is major for a breaking change, whatever else is there', () => {
    expect(bump('feat: a', 'fix!: b').bump).toBe('major');
    expect(recommendBump([commit('chore: tidy', 'BREAKING CHANGE: x')]).bump).toBe('major');
  });

  it('is minor for a feature, patch for fixes, perf and refactors', () => {
    expect(bump('fix: a', 'feat(sdk): b').bump).toBe('minor');
    expect(bump('fix: a', 'perf: b').bump).toBe('patch');
    expect(bump('refactor: a').bump).toBe('patch');
  });

  it('is none when only housekeeping changed', () => {
    const result = bump('docs: a', 'test: b', 'chore: c', 'ci: d', 'style: e', 'build: f');
    expect(result).toMatchObject({ bump: 'none', reason: 'only docs, test or chore commits' });
  });

  it('ignores release commits and merges, and counts what is not conventional as a patch', () => {
    expect(bump('chore(release): v1.0.0', 'Merge branch x').bump).toBe('none');
    expect(bump('Fixed a thing')).toMatchObject({ bump: 'patch', unconventional: 1 });
  });

  it('explains itself', () => {
    expect(bump('feat: a', 'feat: b', 'fix: c', 'perf: d').reason).toBe(
      'minor: 2 feat, 1 fix, 1 perf',
    );
  });
});

describe('the recommended version', () => {
  const commits = (...subjects: string[]) => subjects.map((subject) => commit(subject));

  it('is the version the repository says for the first release', () => {
    expect(
      recommend({ lastVersion: undefined, currentVersion: '1.0.0', commits: commits('feat: a') }),
    ).toMatchObject({
      version: '1.0.0',
      reason: 'first release',
    });
  });

  it('follows the commits after a release', () => {
    const base = { lastVersion: '1.2.3', currentVersion: '1.2.3' };
    expect(recommend({ ...base, commits: commits('feat: a') }).version).toBe('1.3.0');
    expect(recommend({ ...base, commits: commits('fix: a') }).version).toBe('1.2.4');
    expect(recommend({ ...base, commits: commits('feat!: a') }).version).toBe('2.0.0');
  });

  it('offers a patch with a warning when nothing users would notice changed', () => {
    const result = recommend({
      lastVersion: '1.2.3',
      currentVersion: '1.2.3',
      commits: commits('docs: a'),
    });
    expect(result.version).toBe('1.2.4');
    expect(result.warning).toContain('nothing users will notice');
  });

  it('offers to release a pre-release as it is', () => {
    expect(
      recommend({
        lastVersion: '1.1.0-beta.2',
        currentVersion: '1.1.0-beta.2',
        commits: commits('fix: a'),
      }),
    ).toMatchObject({ version: '1.1.0', reason: 'releases 1.1.0-beta.2' });
  });
});

describe('choosing a version', () => {
  const tags = ['v1.0.0', 'v1.1.0'];

  it('refuses what cannot be released, and says why', () => {
    expect(versionProblem('1.2', { lastVersion: '1.1.0', tags })).toContain(
      'not a semantic version',
    );
    expect(versionProblem('1.1.0', { lastVersion: '1.0.0', tags })).toContain('already exists');
    expect(versionProblem('1.0.5', { lastVersion: '1.1.0', tags })).toContain('not greater');
    expect(versionProblem('1.1.0-beta.1', { lastVersion: '1.1.0', tags: [] })).toContain(
      'not greater',
    );
    expect(versionProblem('1.2.0', { lastVersion: '1.1.0', tags })).toBeUndefined();
    expect(versionProblem('1.0.0', { lastVersion: undefined, tags: [] })).toBeUndefined();
  });

  it('offers major, minor and patch only after a stable release', () => {
    expect(bumpChoices('1.1.0')).toEqual({ major: '2.0.0', minor: '1.2.0', patch: '1.1.1' });
    expect(bumpChoices('1.1.0-beta.1')).toBeUndefined();
    expect(bumpChoices(undefined)).toBeUndefined();
  });

  it('reads Enter, a word, a version and a v-prefixed tag', () => {
    expect(interpretAnswer('', '1.2.0', '1.1.0')).toBe('1.2.0');
    expect(interpretAnswer('major', '1.2.0', '1.1.0')).toBe('2.0.0');
    expect(interpretAnswer('patch', '1.2.0', '1.1.0')).toBe('1.1.1');
    expect(interpretAnswer(' v1.4.0 ', '1.2.0', '1.1.0')).toBe('1.4.0');
    expect(interpretAnswer('major', '1.0.0', undefined)).toBe('major');
  });

  it('asks again after a refusal until the answer is valid', async () => {
    const answers = ['nope', '1.0.5', '1.3.0'];
    const said: string[] = [];
    const version = await askVersion({
      ask: () => Promise.resolve(answers.shift() ?? ''),
      write: (text) => said.push(text),
      lastVersion: '1.1.0',
      recommended: '1.2.0',
      tags,
    });
    expect(version).toBe('1.3.0');
    expect(said.join('')).toContain(
      'Choose: Enter 1.2.0 · major 2.0.0 · minor 1.2.0 · patch 1.1.1',
    );
    expect(said.join('')).toContain('"nope" is not a semantic version');
    expect(said.join('')).toContain('1.0.5 is not greater');
  });
});
