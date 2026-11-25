import type { NetworkBody } from '@bkb/protocol';
import { CopyButton } from './ui/DetailPanel';
import { bodyDisplayText, bodySize, formatBytes, isJsonBody, utf8Size } from './network-body';

function missingBodyText(body: NetworkBody | undefined): string | undefined {
  if (!body || (body.state === 'omitted' && body.reason === 'No body')) return 'No body';
  if (body.state === 'omitted') return body.reason;
  if (body.value === undefined) return 'The body preview is no longer kept.';
  if (body.value === '') return 'Empty body';
  return undefined;
}

// The body of one side of the exchange as raw text: complete JSON pretty printed, a long body
// as its preview with a notice. The box fills the remaining height and scrolls on its own.
export function NetworkBodyView({
  label,
  body,
  contentType,
  copyBody,
}: {
  label: 'request' | 'response';
  body: NetworkBody | undefined;
  contentType: string;
  copyBody: (body: NetworkBody, label: string, asJson: boolean) => void;
}): React.JSX.Element {
  const missing = missingBodyText(body);
  if (!body || missing !== undefined)
    return (
      <div className="network-body">
        <p className="network-body__line">{missing}</p>
      </div>
    );
  const json = isJsonBody(body, contentType);
  const size = formatBytes(bodySize(body));
  const preview = typeof body.value === 'string' ? body.value : '';
  return (
    <section className="network-body" aria-label={'The ' + label + ' body'}>
      <div className="network-body__head">
        <span className="network-body__title">Body</span>
        {contentType && <span className="network-body__meta">{contentType}</span>}
        <span className="network-body__meta">{size}</span>
        <span className="network-body__copy">
          <CopyButton
            label={json ? 'Copy JSON' : 'Copy text'}
            title={'Copy the whole ' + label + ' body'}
            onCopy={() => copyBody(body, label, json)}
          />
        </span>
      </div>
      <div className="network-body__box" tabIndex={0} aria-label={'The ' + label + ' body text'}>
        <pre className="network-body__text">{bodyDisplayText(body)}</pre>
        {body.truncated && (
          <p className="network-body__notice">
            Showing the first {formatBytes(utf8Size(preview))} of {size}.{' '}
            {json ? 'Copy JSON' : 'Copy text'} copies all.
          </p>
        )}
      </div>
    </section>
  );
}
