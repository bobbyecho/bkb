import { useEffect, useState } from 'react';
import type { ExplorerFileRequest, ExplorerPreview } from '@bkb/protocol/asset-explorer';

export function AssetPreview({
  request,
  name,
  kind,
  compact = false,
}: {
  request: ExplorerFileRequest;
  name: string;
  kind: string;
  compact?: boolean;
}): React.JSX.Element {
  const [preview, setPreview] = useState<ExplorerPreview>();
  const key = JSON.stringify(request);
  useEffect(() => {
    let current = true;
    setPreview(undefined);
    if (compact && kind !== 'image') return;
    void window.bkb.assetExplorer
      .preview(request)
      .then((preview) => {
        if (current) setPreview(preview);
      })
      .catch(() => {
        if (current)
          setPreview({
            kind: 'unavailable',
            reason: 'Asset preview is unavailable in this context.',
          });
      });
    return () => {
      current = false;
    };
  }, [key, compact, kind]);
  return (
    <div className={`ui-asset-preview ${compact ? 'ui-asset-preview--compact' : ''}`}>
      {preview?.kind === 'image' ? (
        <img
          src={preview.data}
          alt={compact ? '' : 'Preview of ' + name}
          width={preview.width}
          height={preview.height}
        />
      ) : preview?.kind === 'font' && !compact ? (
        <FontSample data={preview.data} />
      ) : (
        <span className="ui-asset-placeholder">
          {compact
            ? kind === 'font'
              ? 'Aa'
              : kind
            : preview?.kind === 'unavailable'
              ? preview.reason
              : 'Loading preview…'}
        </span>
      )}
    </div>
  );
}
function FontSample({ data }: { data: string }): React.JSX.Element {
  const [family, setFamily] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let current = true;
    const name = 'BkbAsset' + crypto.randomUUID().replaceAll('-', '');
    const face = new FontFace(name, `url(${data})`);
    void face
      .load()
      .then(() => {
        if (current) {
          document.fonts.add(face);
          setFamily(name);
        }
      })
      .catch(() => {
        if (current) setError('This font could not be decoded safely.');
      });
    return () => {
      current = false;
      document.fonts.delete(face);
    };
  }, [data]);
  return error ? (
    <p role="status">{error}</p>
  ) : (
    <p className="ui-font-sample" style={family ? { fontFamily: family } : undefined}>
      Aa Bb Cc 0123456789
      <br />
      The quick brown fox jumps over the lazy dog.
    </p>
  );
}
