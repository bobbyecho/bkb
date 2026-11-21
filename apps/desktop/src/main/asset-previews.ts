import { nativeImage } from 'electron';
import { MAX_EXPLORER_PREVIEW_PIXELS } from '@bkb/protocol/asset-explorer';
import type {
  ExplorerFile,
  ExplorerFileRequest,
  ExplorerPreview,
} from '@bkb/protocol/asset-explorer';
import { readWorkspaceAsset } from '../../../../packages/agent/src/assets/authorization';
import {
  fontMetadata,
  rasterDimensions,
} from '../../../../packages/agent/src/assets/file-metadata';
import type { AgentClient } from './agent-client';

export class AssetPreviews {
  private readonly cache = new Map<string, ExplorerPreview>();
  private active = 0;
  private readonly queue: Array<() => void> = [];
  private closed = false;
  constructor(private readonly agent: AgentClient) {}
  async preview(request: ExplorerFileRequest): Promise<ExplorerPreview> {
    if (this.closed || this.queue.length >= 64)
      return {
        kind: 'unavailable',
        reason: 'Preview capacity reached. Select the asset to retry.',
      };
    if (this.active >= 2) await new Promise<void>((resolve) => this.queue.push(resolve));
    this.active++;
    try {
      if (this.closed) throw new Error('Asset previews are closed.');
      const receipt = await this.file(request);
      const { bytes } = await readWorkspaceAsset(
        receipt.workspaceRoot,
        receipt.path,
        receipt.extension,
        {
          expected: receipt,
        },
      );
      const key = JSON.stringify([request, receipt.sha256]);
      const result = this.cache.get(key) ?? renderAssetPreview(bytes, receipt.extension);
      await this.file(request);
      if (!this.closed && result.kind !== 'unavailable') {
        this.cache.delete(key);
        this.cache.set(key, result);
        this.trim();
      }
      return result;
    } catch (error) {
      return {
        kind: 'unavailable',
        reason: error instanceof Error ? error.message.slice(0, 256) : 'Preview is unavailable.',
      };
    } finally {
      this.active--;
      this.queue.shift()?.();
    }
  }
  private async file(request: ExplorerFileRequest): Promise<ExplorerFile> {
    const result = await this.agent.requestAssetExplorer({ operation: 'file', ...request });
    if (!result.file) throw new Error('No authorized measured file is available.');
    return result.file;
  }
  close(): void {
    this.closed = true;
    this.cache.clear();
    for (const release of this.queue.splice(0)) release();
  }
  private trim(): void {
    let bytes = [...this.cache.values()].reduce(
      (total, preview) => total + (preview.kind === 'unavailable' ? 0 : preview.data.length),
      0,
    );
    while (this.cache.size > 32 || bytes > 6 * 1024 * 1024) {
      const oldest = this.cache.entries().next().value;
      if (!oldest) break;
      bytes -= oldest[1].kind === 'unavailable' ? 0 : oldest[1].data.length;
      this.cache.delete(oldest[0]);
    }
  }
}
function renderAssetPreview(bytes: Buffer, extension: string): ExplorerPreview {
  const size = rasterDimensions(bytes, extension);
  if (size) {
    if (size.width * size.height > MAX_EXPLORER_PREVIEW_PIXELS)
      return { kind: 'unavailable', reason: 'Image exceeds the four-megapixel preview limit.' };
    const image = nativeImage.createFromBuffer(bytes);
    if (image.isEmpty()) return { kind: 'unavailable', reason: 'Image could not be decoded.' };
    const decoded = image.getSize();
    if (decoded.width !== size.width || decoded.height !== size.height)
      return {
        kind: 'unavailable',
        reason: 'Decoded dimensions differ from the validated image header.',
      };
    const ratio = Math.min(1, 160 / size.width, 160 / size.height);
    const thumbnail = image.resize({
      width: Math.max(1, Math.round(size.width * ratio)),
      height: Math.max(1, Math.round(size.height * ratio)),
      quality: 'good',
    });
    const data = thumbnail.toDataURL();
    if (data.length > 200000)
      return { kind: 'unavailable', reason: 'Thumbnail exceeds its output limit.' };
    return { kind: 'image', data, ...thumbnail.getSize() };
  }
  if (
    /^(ttf|otf|woff2?)$/.test(extension) &&
    bytes.length <= 2 * 1024 * 1024 &&
    fontMetadata(bytes, extension)
  )
    return { kind: 'font', data: `data:font/${extension};base64,${bytes.toString('base64')}` };
  return {
    kind: 'unavailable',
    reason:
      extension === 'svg'
        ? 'Active SVG content is not rendered. File metadata is available.'
        : 'Preview supports validated PNG, JPEG, GIF and bounded font files.',
  };
}
