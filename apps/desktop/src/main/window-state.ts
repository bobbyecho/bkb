import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import type { Rect } from './window-bounds';

const boundsSchema = z
  .object({
    x: z.number().int(),
    y: z.number().int(),
    width: z.number().int().min(200).max(20000),
    height: z.number().int().min(200).max(20000),
  })
  .strict();

// The window's last normal (not maximized) bounds, kept in the app data directory.
export class WindowStateStore {
  private readonly file: string;

  constructor(directory: string) {
    this.file = join(directory, 'window-state.json');
  }

  load(): Rect | undefined {
    try {
      const parsed = boundsSchema.safeParse(JSON.parse(readFileSync(this.file, 'utf8')));
      return parsed.success ? parsed.data : undefined;
    } catch {
      return undefined;
    }
  }

  save(bounds: Rect): void {
    try {
      mkdirSync(join(this.file, '..'), { recursive: true, mode: 0o700 });
      const temporary = this.file + '.tmp';
      writeFileSync(temporary, JSON.stringify(bounds), { mode: 0o600 });
      renameSync(temporary, this.file);
    } catch {
      // The size is a convenience; failing to remember it must not affect the window.
    }
  }
}
