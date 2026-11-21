import { Worker } from 'node:worker_threads';
import { z } from 'zod';
import { assetRowSchema, assetSnapshotSchema } from '@bkb/protocol/assets-workbench';
import type { AssetReport } from '@bkb/protocol/assets-workbench';
import type { Project } from '@bkb/protocol';

const replySchema = z.discriminatedUnion('ok', [
  z.object({
    ok: z.literal(true),
    report: z.object({ snapshot: assetSnapshotSchema, rows: z.array(assetRowSchema).max(100000) }),
  }),
  z.object({ ok: z.literal(false), error: z.string().max(1024) }),
]);
export function analyzeInWorker(
  workerFile: string,
  manifestFile: string,
  project: Project,
  snapshotId: string,
  signal: AbortSignal,
): Promise<AssetReport> {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const worker = new Worker(workerFile, {
      workerData: { manifestFile, project, snapshotId },
      resourceLimits: { maxOldGenerationSizeMb: 512, maxYoungGenerationSizeMb: 64 },
    });
    let settled = false;
    const finish = (error?: Error, report?: AssetReport): void => {
      if (settled) return;
      settled = true;
      clearTimeout(deadline);
      signal.removeEventListener('abort', abort);
      worker
        .terminate()
        .then(() => {
          if (error) reject(error);
          else if (report) resolve(report);
        })
        .catch((error: unknown) =>
          reject(new Error('Could not stop the analysis worker.', { cause: error })),
        );
    };
    const abort = (): void => finish(new Error('Analysis cancelled.'));
    const deadline = setTimeout(
      () => finish(new Error('Analysis exceeded its 120-second limit.')),
      120000,
    );
    signal.addEventListener('abort', abort, { once: true });
    worker.on('message', (message: unknown) => {
      if (settled) return;
      try {
        if (Buffer.byteLength(JSON.stringify(message)) > 16 * 1024 * 1024)
          throw new Error('Analysis report exceeds its memory budget.');
        const reply = replySchema.parse(message);
        if (reply.ok) finish(undefined, reply.report);
        else finish(new Error(reply.error));
      } catch (error) {
        finish(error instanceof Error ? error : new Error('Invalid analysis result.'));
      }
    });
    worker.once('error', (error) => finish(error));
    worker.once('exit', () => {
      if (!settled) finish(new Error('Analysis worker stopped before returning a result.'));
    });
  });
}
