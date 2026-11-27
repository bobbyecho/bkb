import { PUBLISHED, ensureDraftRelease, npmTag, publishPackages } from './publish.mjs';
import { preflightProblems } from './preflight.mjs';
import { UNNOTARIZED_NOTES } from './notes.mjs';
import { clearState, loadState, newState, saveState } from './state.mjs';

// The release, step by step. State is saved after every step, so a failure at any point is
// recovered with `--resume`; the steps that reach outside this Mac come last, after everything
// that could fail locally (build, sign, verify) has passed, and the owner has typed the version.
// Everything outside is a port, so the order, the skips and the dry run are tested with fakes.

/** @typedef {import('./state.mjs').ReleaseState} ReleaseState */

/**
 * @typedef {object} Ports
 * @property {import('./preflight.mjs').GitPort & {
 *   commit: (files: string[], message: string) => void,
 *   tag: (name: string, message: string) => void,
 *   push: (tag: string) => void,
 *   reset: (sha: string) => void,
 *   deleteTag: (tag: string) => void,
 *   parent: (sha: string) => string,
 *   subject: (sha: string) => string,
 * }} git
 * @property {import('./publish.mjs').GhPort & { authenticated: () => boolean }} gh
 * @property {import('./publish.mjs').NpmPort & { whoami: () => string | undefined }} npm
 * @property {{
 *   runChecks: () => void,
 *   plan: () => Promise<{ version: string, tag: string, notes: string, prerelease: boolean }>,
 *   editNotes: (notes: string) => Promise<string>,
 *   prepare: (input: { version: string, notes: string }) => Promise<string[]>,
 *   buildArtifacts: (input: { version: string, unsigned: boolean }) => Promise<{ files: string[], directory: string }>,
 *   writeNotes: (version: string, notes: string) => Promise<string>,
 * }} local
 */

/**
 * @typedef {object} Options
 * @property {boolean} dryRun
 * @property {boolean} unsigned   builds unsigned apps; implies a dry run: it is never published
 * @property {boolean} unnotarized  builds unsigned apps and publishes them, with how to open them in the notes
 * @property {boolean} resume
 * @property {boolean} discard
 * @property {boolean} skipChecks
 */

/**
 * @typedef {object} Context
 * @property {string} root
 * @property {Ports} ports
 * @property {string} repository  `owner/repo`
 * @property {(text: string) => void} say
 * @property {(question: string) => Promise<string>} ask
 * @property {ReleaseState} state
 * @property {string} directory   where artifacts are written
 */

/** @param {Context} context */
const save = (context) => saveState(context.root, context.state);

/**
 * Undoes the local half of a release that was not pushed: the release commit and its tag.
 * @param {Ports['git']} git
 * @param {ReleaseState} state
 */
export function rollbackLocal(git, state) {
  if (state.done.push) throw new Error('The release was already pushed; undo it by hand.');
  const head = git.head();
  const ours =
    head !== state.startSha &&
    git.parent(head) === state.startSha &&
    git.subject(head) === `chore(release): v${state.version}`;
  if (ours) git.reset(state.startSha);
  if (git.hasTag(state.tag)) git.deleteTag(state.tag);
}

/** @param {Context} context */
async function stepPrepare({ ports, state, say }) {
  const head = ports.git.head();
  const committed =
    head !== state.startSha && ports.git.subject(head) === `chore(release): v${state.version}`;
  if (!committed) {
    const files = await ports.local.prepare({ version: state.version, notes: state.notes });
    ports.git.commit(files, `chore(release): v${state.version}`);
  }
  if (!ports.git.hasTag(state.tag)) ports.git.tag(state.tag, `BKB ${state.version}`);
  state.commitSha = ports.git.head();
  say(`+ committed and tagged ${state.tag}\n`);
}

/** @param {Context} context */
async function stepArtifacts({ ports, state, say }) {
  const built = await ports.local.buildArtifacts({
    version: state.version,
    unsigned: state.unsigned,
  });
  state.files = built.files;
  say(`+ built ${built.files.length} files in ${built.directory}\n`);
}

/**
 * What the owner is about to publish, in words.
 * @param {Context} context
 */
export function describeRelease({ state, repository }) {
  const packages = PUBLISHED.map((entry) => `${entry.name}@${state.version}`).join(', ');
  return [
    `Release     ${state.tag}${state.prerelease ? ' (pre-release)' : ''}  at ${state.commitSha?.slice(0, 7) ?? '?'}`,
    `Artifacts   ${state.files.map((file) => file.split('/').pop()).join(', ')}`,
    ...(state.unsigned
      ? ['Apps        NOT signed or notarized: macOS asks to confirm the first time they open']
      : []),
    `Will        push main and ${state.tag} to github.com/${repository}`,
    `            create a draft release with the notes and artifacts`,
    `            publish to npm (tag ${npmTag(state.version)}): ${packages}`,
    `            make the release public`,
  ].join('\n');
}

/** @param {Context} context */
async function stepConfirm(context) {
  const { state, say, ask } = context;
  if (state.confirmed) return;
  say(`\n${describeRelease(context)}\n\nThis cannot be undone: an npm version is never reused.\n`);
  const answer = await ask(`Type ${state.version} to publish: `);
  if (answer.trim() !== state.version)
    throw new Error(
      'Not confirmed. Nothing was published; run `pnpm release --resume` to be asked again.',
    );
  state.confirmed = true;
}

/** @param {Context} context */
async function stepPush({ ports, state, say }) {
  ports.git.push(state.tag);
  say(`+ pushed main and ${state.tag}\n`);
}

/** @param {Context} context */
async function stepDraft({ ports, state, say }) {
  const notes = state.unsigned ? `${state.notes}\n${UNNOTARIZED_NOTES}` : state.notes;
  const notesFile = await ports.local.writeNotes(state.version, notes);
  await ensureDraftRelease({
    gh: ports.gh,
    tag: state.tag,
    version: state.version,
    notesFile,
    prerelease: state.prerelease,
    files: state.files,
  });
  say(`+ draft release ${state.tag} has the notes and ${state.files.length} files\n`);
}

/** @param {Context} context */
async function stepNpm(context) {
  const { ports, state, say, directory } = context;
  await publishPackages({
    npm: ports.npm,
    version: state.version,
    directory,
    dryRun: state.dryRun,
    done: state.done.npm,
    say,
    finished: async (name) => {
      state.done.npm.push(name);
      await save(context);
    },
  });
}

/** @param {Context} context */
async function stepPublish({ ports, state, say }) {
  await ports.gh.publish(state.tag);
  say(`+ ${state.tag} is public\n`);
}

/** @type {Array<['prepare' | 'artifacts' | 'push' | 'draft' | 'publish', (context: Context) => Promise<void>]>} */
const ONCE = [
  ['prepare', stepPrepare],
  ['artifacts', stepArtifacts],
];
/** @type {Array<['push' | 'draft', (context: Context) => Promise<void>]>} */
const OUTSIDE = [
  ['push', stepPush],
  ['draft', stepDraft],
];

/**
 * Runs what is not done yet and remembers each step. A dry run builds and checks everything,
 * asks npm to rehearse the publish, then undoes the release commit and its tag.
 * @param {Context} context
 */
async function execute(context) {
  const { state, ports, say } = context;
  for (const [name, step] of ONCE) {
    if (!state.done[name]) await step(context);
    state.done[name] = true;
    await save(context);
  }
  if (state.dryRun) {
    await stepNpm(context);
    rollbackLocal(ports.git, state);
    await clearState(context.root);
    say(
      '\nDry run finished: nothing was pushed or published; the release commit and tag were undone.\n',
    );
    return;
  }
  await stepConfirm(context);
  await save(context);
  for (const [name, step] of OUTSIDE) {
    if (!state.done[name]) await step(context);
    state.done[name] = true;
    await save(context);
  }
  await stepNpm(context);
  if (!state.done.publish) await stepPublish(context);
  state.done.publish = true;
  await clearState(context.root);
  say(
    `\nReleased ${state.tag}: https://github.com/${context.repository}/releases/tag/${state.tag}\n`,
  );
}

/**
 * @param {{ root: string, ports: Ports, repository: string, options: Options, say: Context['say'], ask: Context['ask'], directory: (version: string) => string }} input
 */
export async function runRelease({ root, ports, repository, options, say, ask, directory }) {
  const existing = await loadState(root);
  if (options.discard) return discard({ root, ports, existing, say });
  if (existing && !options.resume)
    throw new Error(
      `A release of ${existing.tag} is in progress. Continue it with \`pnpm release --resume\`, or abandon it with \`pnpm release --discard\`.`,
    );
  if (options.resume && !existing) throw new Error('There is no release in progress to resume.');
  const problems = preflightProblems({
    git: ports.git,
    repository,
    authenticated: { gh: ports.gh.authenticated(), npm: ports.npm.whoami() },
    resuming: options.resume,
  });
  if (problems.length) throw new Error(`The release cannot start:\n- ${problems.join('\n- ')}`);
  const state = existing ?? (await begin({ ports, options, say }));
  if (!existing) await saveState(root, state);
  await execute({ root, ports, repository, say, ask, state, directory: directory(state.version) });
}

/**
 * Checks, chooses the version and drafts the notes; nothing is changed yet.
 * @param {{ ports: Ports, options: Options, say: Context['say'] }} input
 */
async function begin({ ports, options, say }) {
  if (!options.skipChecks) ports.local.runChecks();
  const plan = await ports.local.plan();
  const notes = await ports.local.editNotes(plan.notes);
  const dryRun = options.dryRun || options.unsigned;
  if (dryRun) say('Dry run: the release commit and tag will be undone at the end.\n');
  return newState({
    version: plan.version,
    tag: plan.tag,
    prerelease: plan.prerelease,
    dryRun,
    unsigned: options.unsigned || options.unnotarized,
    startSha: ports.git.head(),
    notes,
  });
}

/**
 * Abandons a release in progress: the local commit and tag go, the state file goes.
 * @param {{ root: string, ports: Ports, existing: ReleaseState | undefined, say: Context['say'] }} input
 */
async function discard({ root, ports, existing, say }) {
  if (!existing) return say('There is no release in progress.\n');
  rollbackLocal(ports.git, existing);
  await clearState(root);
  say(`Abandoned the release of ${existing.tag}. Anything already on GitHub or npm stays there.\n`);
}
