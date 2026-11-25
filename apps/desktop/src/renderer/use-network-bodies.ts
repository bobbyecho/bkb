import type { NetworkBody, NetworkRow, Target } from '@bkb/protocol';
import { useNotify } from './ui/Notifications';
import { operationError } from './use-agent';
import { useCopyText } from './use-copy-text';
import { bodySize, formatBytes, prettyJson, readFullBody } from './network-body';
import { requestAsCurl, requestAsJson } from './network-copy';
import type { FullBodies } from './network-copy';

interface BodyText {
  text: string;
  // False when the agent no longer had the full text and the preview stands in.
  complete: boolean;
}

function previewText(body: NetworkBody): string {
  if (body.value === undefined) return '';
  return typeof body.value === 'string' ? body.value : JSON.stringify(body.value, null, 2);
}

// Copy actions of the Network detail. A body whose preview is the whole text is copied at once;
// a longer one is read from the agent first. When the agent no longer has it, the preview is
// copied and the reason is shown.
export function useNetworkCopy(target: Target, row: NetworkRow) {
  const copy = useCopyText();
  const notify = useNotify();
  const read = async (body: NetworkBody | undefined): Promise<BodyText | undefined> => {
    if (body?.state !== 'captured' || body.value === undefined) return undefined;
    if (!body.truncated || !body.bodyId) return { text: previewText(body), complete: true };
    try {
      const text = await readFullBody((request) => window.bkb.networkBody(request), {
        workspaceId: target.workspaceId,
        targetId: target.id,
        bodyId: body.bodyId,
      });
      return { text, complete: true };
    } catch (error) {
      notify(operationError(error), 'error');
      return { text: previewText(body), complete: false };
    }
  };
  const copyBody = (body: NetworkBody, label: string, asJson: boolean): void => {
    void read(body).then((result) => {
      if (!result) return;
      const text =
        asJson && result.complete ? (prettyJson(result.text) ?? result.text) : result.text;
      copy(
        text,
        result.complete
          ? `the ${label} body (${formatBytes(bodySize(body))})`
          : `the ${label} body preview`,
      );
    });
  };
  const fullBodies = async (): Promise<FullBodies> => ({
    request: (await read((row.start ?? row.latest).request?.body))?.text,
    response: (await read(row.end?.response?.body))?.text,
  });
  return {
    copyBody,
    copyText: copy,
    copyAsJson: (): void => {
      void fullBodies().then((bodies) => copy(requestAsJson(row, bodies), 'the request as JSON'));
    },
    copyAsCurl: (): void => {
      void fullBodies().then((bodies) => copy(requestAsCurl(row, bodies), 'the request as cURL'));
    },
  };
}

export type NetworkCopy = ReturnType<typeof useNetworkCopy>;
