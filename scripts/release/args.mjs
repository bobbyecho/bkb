// The command line of `pnpm release`. A flag nobody knows is an error: a typo such as
// `--dry-ruun` must never turn a rehearsal into a real release.

const FLAGS = new Set([
  '--dry-run',
  '--unsigned',
  '--unnotarized',
  '--resume',
  '--discard',
  '--skip-checks',
  '--no-edit',
]);
const REPOSITORY = /^[\w.-]+\/[\w.-]+$/;

/**
 * @param {string[]} argv
 * @returns {{
 *   options: { dryRun: boolean, unsigned: boolean, unnotarized: boolean, resume: boolean, discard: boolean, skipChecks: boolean },
 *   edit: boolean,
 *   rehearse: string | undefined,
 * }}
 */
export function parseReleaseArgs(argv) {
  const flags = new Set();
  let rehearse;
  for (let index = 0; index < argv.length; index++) {
    const argument = argv[index] ?? '';
    if (argument === '--rehearse') {
      rehearse = argv[++index];
      if (!rehearse || !REPOSITORY.test(rehearse))
        throw new Error('--rehearse needs the throwaway repository as owner/repo.');
    } else if (FLAGS.has(argument)) flags.add(argument);
    else
      throw new Error(
        `Unknown option "${argument}". Known: ${[...FLAGS, '--rehearse owner/repo'].join(', ')}`,
      );
  }
  if (flags.has('--resume') && flags.has('--discard'))
    throw new Error('--resume and --discard cannot be combined.');
  if (flags.has('--unsigned') && flags.has('--unnotarized'))
    throw new Error(
      '--unsigned is a rehearsal and --unnotarized is a real release; choose one of them.',
    );
  return {
    options: {
      dryRun: flags.has('--dry-run'),
      unsigned: flags.has('--unsigned'),
      unnotarized: flags.has('--unnotarized'),
      resume: flags.has('--resume'),
      discard: flags.has('--discard'),
      skipChecks: flags.has('--skip-checks'),
    },
    edit: !flags.has('--no-edit'),
    rehearse,
  };
}
