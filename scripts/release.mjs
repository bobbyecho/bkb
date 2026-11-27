// `pnpm release`: version, notes, build, sign, push, GitHub release, npm. Interactive, and every
// step is remembered so a failure is continued with --resume.
//   --dry-run      build and check everything, rehearse npm, then undo the release commit and tag
//   --unsigned     build unsigned apps (implies --dry-run: an unsigned release is never published)
//   --resume       continue the release in progress
//   --discard      abandon it (the local release commit and tag; nothing already published)
//   --skip-checks  skip `pnpm check` and the package checks (for rehearsals only)
//   --no-edit      do not open the release notes in $EDITOR
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { buildArtifacts } from './release/artifacts.mjs';
import { allTags, commitsSince, releaseTags } from './release/git.mjs';
import { changelogSection, prependChangelog } from './release/notes.mjs';
import { planRelease } from './release/plan.mjs';
import { repoSlug } from './release/preflight.mjs';
import { ghPort, gitPort, must, npmPort } from './release/ports.mjs';
import { editNotes, terminalAsk } from './release/prompt.mjs';
import { runRelease } from './release/run.mjs';
import { syncVersions } from './release/version-sync.mjs';

// What must pass before anything is published: the repository checks, and the packed SDK and
// CLI (the files that go to npm) on their oldest supported Node.
const CHECKS = [
  ['pnpm', ['check']],
  ['pnpm', ['test:sdk']],
  ['pnpm', ['test:cli-node14']],
];

const root = resolve('.');
const flags = new Set(process.argv.slice(2));
const manifest = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
const repoUrl = manifest.repository.url.replace(/^git\+/, '').replace(/\.git$/, '');
const repository = repoSlug(repoUrl) ?? '';
const say = (text) => process.stdout.write(text);
const prompt = terminalAsk();
const git = gitPort(root);

const local = {
  runChecks() {
    for (const [command, args] of CHECKS) must(command, args, { cwd: root, inherit: true });
  },
  plan: () =>
    planRelease({
      git: { releaseTags, allTags, commitsSince },
      currentVersion: manifest.version,
      repoUrl,
      ask: prompt.ask,
      write: say,
    }),
  async editNotes(notes) {
    if (flags.has('--no-edit') || !process.stdin.isTTY) return notes;
    return editNotes(notes, { editor: process.env.VISUAL || process.env.EDITOR || 'vi' });
  },
  async prepare({ version, notes }) {
    const changed = await syncVersions(root, version);
    const file = join(root, 'CHANGELOG.md');
    const existing = await readFile(file, 'utf8').catch(() => '');
    const section = changelogSection({
      version,
      date: new Date().toISOString().slice(0, 10),
      body: notes,
    });
    await writeFile(file, prependChangelog(existing, section, version));
    return [...changed, 'CHANGELOG.md'];
  },
  buildArtifacts: ({ version, unsigned }) => buildArtifacts({ root, version, unsigned, say }),
  async writeNotes(version, notes) {
    const file = join(root, '.bkb-local/release', version, 'NOTES.md');
    await mkdir(join(root, '.bkb-local/release', version), { recursive: true });
    await writeFile(file, notes + '\n');
    return file;
  },
};

try {
  await runRelease({
    root,
    repository,
    ports: { git, gh: ghPort(repository), npm: npmPort, local },
    options: {
      dryRun: flags.has('--dry-run'),
      unsigned: flags.has('--unsigned'),
      resume: flags.has('--resume'),
      discard: flags.has('--discard'),
      skipChecks: flags.has('--skip-checks'),
    },
    say,
    ask: prompt.ask,
    directory: (version) => join(root, '.bkb-local/release', version),
  });
  prompt.close();
} catch (error) {
  prompt.close();
  console.error(`\nbkb release: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
