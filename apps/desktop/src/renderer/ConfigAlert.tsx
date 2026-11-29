import type { AgentSnapshot, PairingFileState, Project } from '@bkb/protocol';
import { diffLines, trimmedDiff } from './config-diff';
import { Button } from './ui/Button';
import { Disclosure } from './ui/Layout';
import { useNotify } from './ui/Notifications';
import { StatusNote } from './ui/StatusNote';

type Run = (operation: () => Promise<AgentSnapshot | null>) => Promise<void>;

// The file needs the developer: it cannot be read, or its commands wait for a decision.
export function configNeedsDecision(file: PairingFileState | undefined): boolean {
  return file?.status === 'invalid' || file?.approval === 'pending';
}

function Diff({ before, after }: { before: string; after: string }): React.JSX.Element {
  const lines = trimmedDiff(diffLines(before, after));
  return (
    <pre className="config-diff" aria-label="Changes to bkb.config.json">
      {lines.map((line, index) => (
        <span key={index} className="config-diff__line" data-kind={line.kind}>
          {line.kind === 'added' ? '+ ' : line.kind === 'removed' ? '- ' : '  '}
          {line.text}
          {'\n'}
        </span>
      ))}
    </pre>
  );
}

function PendingAlert({
  project,
  file,
  run,
}: {
  project: Project;
  file: PairingFileState;
  run: Run;
}): React.JSX.Element {
  const notify = useNotify();
  const steps = file.preflight ?? [];
  const decide = (decision: 'approve' | 'reject'): void => {
    void run(async () => {
      const next =
        decision === 'approve'
          ? await window.bkb.approvePreflight(project.workspaceId, steps)
          : await window.bkb.rejectPreflight(project.workspaceId, steps);
      notify(
        decision === 'approve'
          ? 'Change approved.'
          : 'Change rejected. BKB keeps the approved config.',
      );
      return next;
    });
  };
  return (
    <div className="config-alert" role="alert" data-tone="danger">
      <p>
        bkb.config.json changed. Its preflight commands run in your shell before a build or Metro
        start, so BKB waits for your decision.
      </p>
      {file.diff && <Diff before={file.diff.before} after={file.diff.after} />}
      <div className="config-alert__actions">
        <Button size="compact" onClick={() => decide('reject')}>
          Reject
        </Button>
        <Button size="compact" variant="primary" onClick={() => decide('approve')}>
          Approve
        </Button>
      </div>
    </div>
  );
}

// What the file says about itself at the top of Config: invalid, waiting, or set aside.
export function ConfigAlert({
  project,
  file,
  run,
}: {
  project: Project;
  file: PairingFileState | undefined;
  run: Run;
}): React.JSX.Element | null {
  if (file?.status === 'invalid')
    return (
      <p className="config-alert" role="alert" data-tone="danger">
        {file.problem}
      </p>
    );
  if (file?.approval === 'pending') return <PendingAlert project={project} file={file} run={run} />;
  if (file?.approval === 'rejected')
    return (
      <StatusNote>
        BKB uses the last approved config; the file on disk differs.
        {file.diff && (
          <Disclosure label="View diff">
            <Diff before={file.diff.before} after={file.diff.after} />
          </Disclosure>
        )}
      </StatusNote>
    );
  return null;
}
