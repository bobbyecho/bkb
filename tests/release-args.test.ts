import { describe, expect, it } from 'vitest';
import { parseReleaseArgs } from '../scripts/release/args.mjs';

describe('the release command line', () => {
  it('has nothing switched on by default, and edits the notes', () => {
    expect(parseReleaseArgs([])).toEqual({
      options: {
        dryRun: false,
        unsigned: false,
        unnotarized: false,
        resume: false,
        discard: false,
        skipChecks: false,
      },
      edit: true,
      rehearse: undefined,
    });
  });

  it('reads every known flag', () => {
    const parsed = parseReleaseArgs(['--dry-run', '--unsigned', '--skip-checks', '--no-edit']);
    expect(parsed.options).toMatchObject({ dryRun: true, unsigned: true, skipChecks: true });
    expect(parsed.edit).toBe(false);
    expect(parseReleaseArgs(['--resume']).options.resume).toBe(true);
    expect(parseReleaseArgs(['--discard']).options.discard).toBe(true);
  });

  it('reads --unnotarized, and refuses it together with the rehearsal --unsigned', () => {
    expect(parseReleaseArgs(['--unnotarized']).options.unnotarized).toBe(true);
    expect(() => parseReleaseArgs(['--unsigned', '--unnotarized'])).toThrow('choose one');
  });

  it('refuses a flag it does not know, so a typo cannot start a real release', () => {
    expect(() => parseReleaseArgs(['--dry-ruun'])).toThrow('Unknown option "--dry-ruun"');
    expect(() => parseReleaseArgs(['dry-run'])).toThrow('Unknown option');
  });

  it('refuses contradictory flags', () => {
    expect(() => parseReleaseArgs(['--resume', '--discard'])).toThrow('cannot be combined');
  });

  it('needs an owner/repo after --rehearse', () => {
    expect(parseReleaseArgs(['--rehearse', 'me/throwaway']).rehearse).toBe('me/throwaway');
    expect(() => parseReleaseArgs(['--rehearse'])).toThrow('owner/repo');
    expect(() => parseReleaseArgs(['--rehearse', 'nonsense'])).toThrow('owner/repo');
    expect(() => parseReleaseArgs(['--rehearse', '--dry-run'])).toThrow('owner/repo');
  });
});
