import type { Project } from '@bkb/protocol';
import { MAX_EXPLORER_SCAN_BYTES, MAX_EXPLORER_SCAN_FILES } from '@bkb/protocol/asset-explorer';
import type {
  ExplorerEntry,
  ExplorerFile,
  ExplorerVariantMeasurement,
} from '@bkb/protocol/asset-explorer';
import { readWorkspaceAsset } from './authorization';
import { fontMetadata, rasterDimensions } from './file-metadata';

export interface MeasuredInventory {
  entries: ExplorerEntry[];
  files: Map<string, ExplorerFile>;
  measuredFiles: number;
  unavailableFiles: number;
  readBytes: number;
}
export function explorerFileKey(entryId: string, variant: number): string {
  return JSON.stringify([entryId, variant]);
}
export async function measureInventory(
  project: Project,
  entries: ExplorerEntry[],
  signal: AbortSignal,
): Promise<MeasuredInventory> {
  const result: MeasuredInventory = {
    entries: [],
    files: new Map(),
    measuredFiles: 0,
    unavailableFiles: 0,
    readBytes: 0,
  };
  const cache = new Map<string, { file: ExplorerFile; metadata: ExplorerVariantMeasurement }>();
  let visited = 0;
  for (const entry of entries) {
    const variants: ExplorerEntry['variants'] = [];
    for (const [index, variant] of entry.variants.entries()) {
      signal.throwIfAborted();
      visited++;
      try {
        if (!variant.pathHint) throw new Error('Runtime metadata does not authorize a host file.');
        if (visited > MAX_EXPLORER_SCAN_FILES || result.readBytes >= MAX_EXPLORER_SCAN_BYTES)
          throw new Error('Measurement budget reached; this file is unavailable.');
        const key = JSON.stringify([variant.pathHint, entry.extension]);
        let measured = cache.get(key);
        if (!measured) {
          measured = await measureFile(project, variant.pathHint, entry.extension, result, signal);
          cache.set(key, measured);
        }
        result.files.set(explorerFileKey(entry.id, index), measured.file);
        result.measuredFiles++;
        variants.push({ ...variant, measurement: { ...measured.metadata } });
      } catch (error) {
        signal.throwIfAborted();
        result.unavailableFiles++;
        variants.push({
          ...variant,
          measurement: { status: 'unavailable', reason: safeMeasurementError(error) },
        });
      }
    }
    const complete = variants.every((variant) => variant.measurement?.status === 'available');
    result.entries.push({
      ...entry,
      variants,
      byteBasis: complete ? 'development-files' : 'unavailable',
      ...(complete
        ? {
            measuredBytes: variants.reduce(
              (bytes, variant) => bytes + (variant.measurement?.bytes ?? 0),
              0,
            ),
          }
        : {}),
    });
  }
  applyDuplicateCounts(result);
  result.measuredFiles = new Set([...result.files.values()].map((file) => file.path)).size;
  if (
    Buffer.byteLength(JSON.stringify([result.entries, [...result.files.values()]])) >
    4 * 1024 * 1024
  )
    throw new Error('Measured inventory exceeds its metadata limit.');
  return result;
}
async function measureFile(
  project: Project,
  hint: string,
  extension: string,
  result: MeasuredInventory,
  signal: AbortSignal,
): Promise<{ file: ExplorerFile; metadata: ExplorerVariantMeasurement }> {
  const { bytes, file } = await readWorkspaceAsset(project.root, hint, extension, {
    reserve: (size) => {
      if (size + result.readBytes > MAX_EXPLORER_SCAN_BYTES)
        throw new Error('Measurement byte budget reached.');
      result.readBytes += size;
    },
  });
  signal.throwIfAborted();
  const font = fontMetadata(bytes, extension);
  const dimensions = rasterDimensions(bytes, extension);
  return {
    file,
    metadata: {
      status: 'available',
      bytes: bytes.length,
      sha256: file.sha256,
      ...dimensions,
      ...(font ? { font } : {}),
    },
  };
}
function applyDuplicateCounts(result: MeasuredInventory): void {
  const contents = new Map<string, Set<string>>();
  for (const file of result.files.values()) {
    const paths = contents.get(file.sha256) ?? new Set();
    paths.add(file.path);
    contents.set(file.sha256, paths);
  }
  for (const entry of result.entries)
    for (const variant of entry.variants) {
      const measurement = variant.measurement;
      const count = measurement?.sha256 ? contents.get(measurement.sha256)?.size : 0;
      if (measurement && count && count > 1) measurement.duplicateFiles = count;
    }
}
function safeMeasurementError(error: unknown): string {
  if (!(error instanceof Error)) return 'Asset file is unavailable.';
  if ('code' in error) return 'Asset file is missing or cannot be read.';
  return error.message.slice(0, 256);
}
