import { mkdir, mkdtemp, realpath, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import type { Project } from '@bkb/protocol';
import type {
  AssetPage,
  AssetGenerate,
  AssetJob,
  AssetQuery,
  AssetReport,
  AssetRow,
  AssetState,
} from '@bkb/protocol/assets-workbench';
import { analyzeInWorker } from './analysis-client';
import { planBundle, writeGeneratedManifest } from './generate';
import { runBundleCommand } from './process';
import { queryReport } from './query';

interface OwnedReport {
  report: AssetReport;
  token: string;
  root: string;
  bytes: number;
}
interface OwnedJob {
  state: AssetJob;
  controller: AbortController;
  finished: Promise<void>;
}
export class AssetsWorkbench {
  private readonly reports = new Map<string, OwnedReport>();
  private readonly jobs = new Map<string, OwnedJob>();
  constructor(
    private readonly directory: string,
    private readonly workerFile: string,
    private readonly findProject: (workspaceId: string) => Promise<Project | undefined>,
  ) {}

  async state(workspaceId: string): Promise<AssetState> {
    const project = await this.project(workspaceId);
    return {
      snapshots: [...this.reports.values()]
        .filter(
          (entry) =>
            entry.report.snapshot.scope.workspaceId === workspaceId &&
            entry.token === project.token,
        )
        .map((entry) => entry.report.snapshot),
      jobs: [...this.jobs.values()]
        .filter((entry) => entry.state.workspaceId === workspaceId)
        .map((entry) => ({ ...entry.state })),
    };
  }
  async preview(input: AssetGenerate): Promise<string> {
    const plan = await planBundle(await this.project(input.workspaceId), input, '<owned-output>');
    return JSON.stringify(
      { executable: plan.executable, arguments: plan.args, workingDirectory: plan.root },
      null,
      2,
    );
  }
  async import(workspaceId: string, manifestFile: string): Promise<string> {
    return this.start(await this.project(workspaceId), async () => realpath(manifestFile));
  }
  async generate(input: AssetGenerate): Promise<string> {
    const project = await this.project(input.workspaceId);
    return this.start(project, async (directory, id, signal) => {
      const plan = await planBundle(project, input, directory);
      signal.throwIfAborted();
      await runBundleCommand(plan, signal);
      return writeGeneratedManifest(project, input, plan, id, signal);
    });
  }
  private start(
    project: Project,
    prepare: (directory: string, id: string, signal: AbortSignal) => Promise<string>,
  ): string {
    if (
      [...this.jobs.values()].some(
        (job) => job.state.workspaceId === project.workspaceId && job.state.status === 'running',
      )
    )
      throw new Error('This workspace already has an active asset job.');
    if ([...this.jobs.values()].filter((job) => job.state.status === 'running').length >= 2)
      throw new Error('Two asset jobs are already active. Wait or cancel one.');
    const id = randomUUID();
    const controller = new AbortController();
    const job: OwnedJob = {
      state: {
        id,
        workspaceId: project.workspaceId,
        status: 'running',
        phase: 'Preparing artifacts / running the requested CLI',
      },
      controller,
      finished: Promise.resolve(),
    };
    this.jobs.set(id, job);
    job.finished = this.execute(project, job, prepare);
    this.trimJobs(project.workspaceId);
    return id;
  }
  private async execute(
    project: Project,
    job: OwnedJob,
    prepare: (directory: string, id: string, signal: AbortSignal) => Promise<string>,
  ): Promise<void> {
    let directory: string | undefined;
    try {
      await mkdir(this.directory, { recursive: true, mode: 0o700 });
      directory = await mkdtemp(join(this.directory, 'assets-'));
      const manifest = await prepare(directory, job.state.id, job.controller.signal);
      job.controller.signal.throwIfAborted();
      job.state.phase = 'Verifying checksums and analyzing source-map ranges';
      const report = await analyzeInWorker(
        this.workerFile,
        manifest,
        project,
        job.state.id,
        job.controller.signal,
      );
      const current = await this.project(project.workspaceId);
      job.controller.signal.throwIfAborted();
      if (current.token !== project.token || current.root !== project.root)
        throw new Error('Workspace registration changed during analysis.');
      this.reports.set(report.snapshot.id, {
        report,
        token: project.token,
        root: project.root,
        bytes: Buffer.byteLength(JSON.stringify(report)),
      });
      this.trimReports(project.workspaceId);
      job.state = {
        ...job.state,
        status: 'completed',
        phase: 'Analysis complete',
        snapshotId: report.snapshot.id,
      };
    } catch (error) {
      job.state = {
        ...job.state,
        status: job.controller.signal.aborted ? 'cancelled' : 'failed',
        phase: 'Job stopped',
        error: error instanceof Error ? error.message.slice(0, 1024) : 'Asset job failed.',
      };
    } finally {
      if (directory)
        await rm(directory, { recursive: true, force: true }).catch(() => {
          job.state.error = 'Could not remove the owned build directory.';
        });
    }
  }
  async page(input: AssetQuery): Promise<AssetPage> {
    const current = await this.report(input.workspaceId, input.snapshotId);
    const baseline = input.baselineId
      ? await this.report(input.workspaceId, input.baselineId)
      : undefined;
    return queryReport(current, input, baseline);
  }
  async source(
    workspaceId: string,
    snapshotId: string,
    rowId: string,
  ): Promise<{ project: Project; row: AssetRow }> {
    const report = await this.report(workspaceId, snapshotId);
    const row = report.rows.find((entry) => entry.id === rowId);
    if (!row?.source) throw new Error('This entry has no available module source.');
    return { project: await this.project(workspaceId), row };
  }
  async forget(workspaceId: string, snapshotId: string): Promise<void> {
    await this.report(workspaceId, snapshotId);
    this.reports.delete(snapshotId);
  }
  async cancel(workspaceId: string, jobId: string): Promise<void> {
    await this.project(workspaceId);
    const job = this.jobs.get(jobId);
    if (!job || job.state.workspaceId !== workspaceId)
      throw new Error('Asset job does not belong to this workspace.');
    if (job.state.status === 'running') job.controller.abort();
    await job.finished;
  }
  async removeWorkspace(workspaceId: string): Promise<void> {
    const jobs = [...this.jobs.values()].filter((job) => job.state.workspaceId === workspaceId);
    for (const job of jobs) job.controller.abort();
    await Promise.all(jobs.map((job) => job.finished));
    for (const [id, job] of this.jobs)
      if (job.state.workspaceId === workspaceId) this.jobs.delete(id);
    for (const [id, entry] of this.reports)
      if (entry.report.snapshot.scope.workspaceId === workspaceId) this.reports.delete(id);
  }
  async close(): Promise<void> {
    for (const job of this.jobs.values()) job.controller.abort();
    await Promise.all([...this.jobs.values()].map((job) => job.finished));
    this.jobs.clear();
    this.reports.clear();
  }
  private async project(workspaceId: string): Promise<Project> {
    const project = await this.findProject(workspaceId);
    if (!project) throw new Error('Select a registered workspace.');
    return project;
  }
  private async report(workspaceId: string, snapshotId: string): Promise<AssetReport> {
    const project = await this.project(workspaceId);
    const owned = this.reports.get(snapshotId);
    if (
      !owned ||
      owned.report.snapshot.scope.workspaceId !== workspaceId ||
      owned.token !== project.token ||
      owned.root !== project.root
    )
      throw new Error('Snapshot is unavailable in this workspace.');
    return owned.report;
  }
  private trimReports(workspaceId: string): void {
    const scoped = [...this.reports.values()].filter(
      (entry) => entry.report.snapshot.scope.workspaceId === workspaceId,
    );
    for (const entry of scoped.slice(0, Math.max(0, scoped.length - 8)))
      this.reports.delete(entry.report.snapshot.id);
    while (
      this.reports.size > 24 ||
      [...this.reports.values()].reduce((total, entry) => total + entry.bytes, 0) > 64 * 1024 * 1024
    ) {
      const id = this.reports.keys().next().value;
      if (id) this.reports.delete(id);
    }
  }
  private trimJobs(workspaceId: string): void {
    const scoped = [...this.jobs.values()].filter(
      (entry) => entry.state.workspaceId === workspaceId,
    );
    for (const job of scoped.slice(0, Math.max(0, scoped.length - 8)))
      if (job.state.status !== 'running') this.jobs.delete(job.state.id);
  }
}
