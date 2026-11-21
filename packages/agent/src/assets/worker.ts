import { parentPort, workerData } from 'node:worker_threads';
import { z } from 'zod';
import { analyzeArtifacts } from './analyze';
const input = z
  .object({
    manifestFile: z.string(),
    snapshotId: z.string(),
    project: z.object({
      id: z.string(),
      workspaceId: z.string(),
      root: z.string(),
      framework: z.string(),
    }),
  })
  .parse(workerData);
async function run(): Promise<void> {
  try {
    const report = await analyzeArtifacts(input.manifestFile, input.project, input.snapshotId);
    if (Buffer.byteLength(JSON.stringify(report)) > 16 * 1024 * 1024)
      throw new Error('Analysis report exceeds its memory budget.');
    parentPort?.postMessage({ ok: true, report });
  } catch (error) {
    parentPort?.postMessage({
      ok: false,
      error: error instanceof Error ? error.message.slice(0, 1024) : 'Artifact analysis failed.',
    });
  }
}
void run();
