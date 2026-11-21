import { createViewState } from './use-view-state';
import { useEffect, useRef, useState } from 'react';
import type { AssetGenerate, AssetState } from '@bkb/protocol/assets-workbench';
import { operationError } from './use-agent';

const useSnapshotSelection = createViewState(() => ({ snapshotId: '' }));

export function useAssets(workspaceId: string) {
  const [state, setState] = useState<AssetState>({ snapshots: [], jobs: [] });
  const { snapshotId, setSnapshotId } = useAssetSelection(workspaceId);
  const [waitingJob, setWaitingJob] = useState('');
  const epoch = useRef(0);
  const selectionRevision = useRef(0);
  const waitingSelectionRevision = useRef(0);
  const [revision, setRevision] = useState(0);
  const {
    error,
    dismiss,
    report: setError,
    operate,
  } = useAssetOperations(epoch, () => setRevision((value) => value + 1));
  useEffect(() => {
    let current = true;
    let fetching = false;
    async function refresh(): Promise<void> {
      if (fetching) return;
      fetching = true;
      try {
        const next = await window.bkb.assets.state(workspaceId);
        if (!current) return;
        setState(next);
        setSnapshotId((previous) => previous || next.snapshots.at(-1)?.id || '');
        const completed = next.jobs.find(
          (job) => job.id === waitingJob && job.status !== 'running',
        );
        if (completed) {
          if (
            completed.snapshotId &&
            selectionRevision.current === waitingSelectionRevision.current
          )
            setSnapshotId(completed.snapshotId);
          setWaitingJob('');
        }
      } catch (error) {
        if (current) setError(operationError(error));
      } finally {
        fetching = false;
      }
    }
    void refresh();
    const timer = setInterval(() => {
      void refresh();
    }, 750);
    return () => {
      current = false;
      clearInterval(timer);
      epoch.current++;
    };
  }, [workspaceId, waitingJob, revision]);
  const start = async (operation: () => Promise<string | null>): Promise<void> => {
    const selectionAtStart = selectionRevision.current;
    await operate(async () => {
      const id = await operation();
      if (id) {
        waitingSelectionRevision.current = selectionAtStart;
        setWaitingJob(id);
      }
    });
  };
  return {
    state,
    isStarting: Boolean(waitingJob),
    snapshotId,
    selectSnapshot: (id: string): void => {
      selectionRevision.current++;
      setSnapshotId(id);
    },
    error,
    dismiss,
    operate,
    import: () => start(() => window.bkb.assets.import(workspaceId)),
    generate: (input: AssetGenerate) => start(() => window.bkb.assets.generate(input)),
    cancel: (jobId: string) => operate(() => window.bkb.assets.cancel(workspaceId, jobId)),
    forget: () => operate(() => window.bkb.assets.forget(workspaceId, snapshotId)),
  };
}

function useAssetOperations(epoch: { current: number }, refresh: () => void) {
  const [error, setError] = useState('');
  async function operate(operation: () => Promise<unknown>): Promise<void> {
    const owner = epoch.current;
    setError('');
    try {
      await operation();
      if (owner === epoch.current) refresh();
    } catch (error) {
      if (owner === epoch.current) setError(operationError(error));
    }
  }
  return { error, report: setError, dismiss: () => setError(''), operate };
}

function useAssetSelection(workspaceId: string) {
  const [selection, setSelection] = useSnapshotSelection(workspaceId);
  const snapshotId = selection.snapshotId;
  const setSnapshotId = (next: string | ((id: string) => string)): void =>
    setSelection((previous) => ({
      snapshotId: typeof next === 'function' ? next(previous.snapshotId) : next,
    }));
  return { snapshotId, setSnapshotId };
}
