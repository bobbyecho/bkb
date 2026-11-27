// `pnpm release:next`: what the next release would be, and nothing else. Changes no file and
// creates no tag. `--notes` also prints the draft release notes; `--choose` asks for the
// version the way `pnpm release` will (a terminal is required) and prints the result.
import { readFile } from 'node:fs/promises';
import { allTags, commitsSince, releaseTags } from './release/git.mjs';
import { describePlan, gatherPlan, planRelease } from './release/plan.mjs';
import { renderInitialNotes, renderNotes } from './release/notes.mjs';
import { terminalAsk } from './release/prompt.mjs';
import { tagFor } from './release/semver.mjs';

const flags = new Set(process.argv.slice(2));
const git = { releaseTags, allTags, commitsSince };
const manifest = JSON.parse(await readFile('package.json', 'utf8'));
const repoUrl = manifest.repository.url.replace(/^git\+/, '').replace(/\.git$/, '');
const write = (text) => process.stdout.write(text);

if (flags.has('--choose')) {
  if (!process.stdin.isTTY) throw new Error('--choose asks questions and needs a terminal.');
  const prompt = terminalAsk();
  const plan = await planRelease({
    git,
    currentVersion: manifest.version,
    repoUrl,
    ask: prompt.ask,
    write,
  });
  prompt.close();
  write(
    `\nWould release ${plan.tag}${plan.prerelease ? ' (pre-release)' : ''}.\n\n${plan.notes}\n`,
  );
} else {
  const { lastTag, commits, recommended } = gatherPlan({ git, currentVersion: manifest.version });
  write(`${describePlan({ lastTag, commits, recommended })}\n`);
  if (flags.has('--notes')) {
    const tag = tagFor(recommended.version);
    write(
      `\n${lastTag ? renderNotes({ commits, repoUrl, previousTag: lastTag, tag }) : renderInitialNotes({ repoUrl })}\n`,
    );
  }
}
