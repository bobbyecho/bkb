import { mkdirSync, watch } from 'node:fs';
import type { FSWatcher } from 'node:fs';
import { join } from 'node:path';
import { REGISTRATIONS_FOLDER, dropRegistration, pendingRegistrations } from './registrations';
import type { RegistrationRequest } from './registrations';

const SETTLE_MS = 200;

// What happened to a request: `message` is the notice the developer sees.
export type RegistrationOutcome = { message: string };

// Handles the registration requests the command-line tool leaves in BKB's data folder, when the
// app starts and while it runs, so `npx @bkbdev/cli import` adds the project to an open app at
// once and to a closed one the next time it opens.
export class RegistrationInbox {
  private watcher: FSWatcher | undefined;
  private timer: NodeJS.Timeout | undefined;
  private busy = false;
  private again = false;

  constructor(
    private readonly folder: string,
    private readonly register: (request: RegistrationRequest) => Promise<RegistrationOutcome>,
    private readonly notice: (message: string) => void,
  ) {}

  start(): void {
    try {
      const inbox = join(this.folder, REGISTRATIONS_FOLDER);
      mkdirSync(inbox, { recursive: true, mode: 0o700 });
      this.watcher = watch(inbox, { persistent: false }, () => this.settle());
      this.watcher.on('error', () => this.stopWatching());
    } catch {
      // Without a watcher requests are still handled when the app starts.
    }
    void this.process();
  }

  private settle(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.process(), SETTLE_MS);
  }

  // One pass at a time; a request that arrives during a pass gets another one.
  async process(): Promise<void> {
    if (this.busy) {
      this.again = true;
      return;
    }
    this.busy = true;
    try {
      do {
        this.again = false;
        for (const { file, request } of await pendingRegistrations(this.folder)) {
          await this.handle(file, request);
        }
      } while (this.again);
    } finally {
      this.busy = false;
    }
  }

  private async handle(file: string, request: RegistrationRequest | undefined): Promise<void> {
    await dropRegistration(file);
    if (!request) {
      this.notice('A registration request was not valid and was dropped.');
      return;
    }
    try {
      this.notice((await this.register(request)).message);
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'unknown error';
      this.notice(`Could not add ${request.root}: ${reason}`);
    }
  }

  private stopWatching(): void {
    this.watcher?.close();
    this.watcher = undefined;
  }

  close(): void {
    clearTimeout(this.timer);
    this.stopWatching();
  }
}
