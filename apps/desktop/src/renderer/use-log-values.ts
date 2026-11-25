import { useEffect, useRef, useState } from 'react';
import type { JsonValue, LogEvent, LogValuePreview } from '@bkb/protocol';
import { NETWORK_BODY_ARRIVING, NETWORK_BODY_GONE } from '@bkb/protocol';
import { readFullBody } from './network-body';
import { operationError } from './use-agent';
import { consoleArguments, consoleText, loadsByItself, valuesToLoad } from './console-call';
import type { ConsoleArgument, FullValueState } from './console-call';
import { useCopyText } from './use-copy-text';
import { useNotify } from './ui/Notifications';

type Reading = ReadonlyMap<string, string>;

const ARRIVING_RETRIES = 8;
const ARRIVING_DELAY_MS = 400;

// A body still arriving from the app is asked for again shortly; other failures are final.
async function readValueWhenArrived(event: LogEvent, value: LogValuePreview): Promise<string> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await readValue(event, value);
    } catch (error) {
      const arriving = operationError(error).includes(NETWORK_BODY_ARRIVING);
      if (!arriving || attempt >= ARRIVING_RETRIES) throw error;
      await new Promise((resolve) => setTimeout(resolve, ARRIVING_DELAY_MS));
    }
  }
}

function readValue(event: LogEvent, value: LogValuePreview): Promise<string> {
  return readFullBody((request) => window.bkb.networkBody(request), {
    workspaceId: event.workspaceId,
    targetId: event.targetId,
    bodyId: value.bodyId,
  });
}

// The full texts of the selected log's cut arguments. Those up to 1 MB are read from the agent
// when the log is selected; larger ones stay previews until a Copy asks for them.
export function useLogValues(event: LogEvent, payload: JsonValue[]) {
  const [loaded, setLoaded] = useState<{ key: string; texts: Reading }>({
    key: '',
    texts: new Map(),
  });
  const [failed, setFailed] = useState<ReadonlyMap<string, string>>(new Map());
  const key = event.eventId + ':' + event.runtimeInstanceId;
  const latest = useRef(payload);
  latest.current = payload;
  useEffect(() => {
    let active = true;
    setFailed(new Map());
    for (const value of valuesToLoad(latest.current))
      readValueWhenArrived(event, value).then(
        (text) => {
          if (!active) return;
          setLoaded((previous) => ({
            key,
            texts: new Map([...(previous.key === key ? previous.texts : []), [value.bodyId, text]]),
          }));
        },
        (error: unknown) => {
          if (active)
            setFailed((previous) => new Map([...previous, [value.bodyId, operationError(error)]]));
        },
      );
    return () => {
      active = false;
    };
  }, [key]);
  const texts: Reading = loaded.key === key ? loaded.texts : new Map();
  const stateOf = (argument: ConsoleArgument): FullValueState => {
    if (!argument.cut) return 'large';
    const reason = failed.get(argument.cut.bodyId);
    if (reason !== undefined) return reason.includes(NETWORK_BODY_GONE) ? 'gone' : 'failed';
    return loadsByItself(argument.cut) ? 'loading' : 'large';
  };
  const reasonOf = (argument: ConsoleArgument): string =>
    (argument.cut && failed.get(argument.cut.bodyId)) || '';
  return { texts, stateOf, reasonOf };
}

// Copy actions of the Console detail: one argument, or the whole call, each with the full
// values. A value the agent no longer has is copied as its preview and the reason is shown.
export function useLogCopy(event: LogEvent, payload: JsonValue[], texts: Reading) {
  const copy = useCopyText();
  const notify = useNotify();
  // Reads the cut arguments still missing (only argument `position` when given).
  const fetchMissing = async (position?: number): Promise<Reading> => {
    const all = new Map(texts);
    for (const argument of consoleArguments(payload, texts)) {
      if (!argument.cut || (position !== undefined && argument.position !== position)) continue;
      try {
        all.set(argument.cut.bodyId, await readValue(event, argument.cut));
      } catch (error) {
        notify(operationError(error), 'error');
      }
    }
    return all;
  };
  return {
    copyArgument: (position: number): void => {
      void fetchMissing(position).then((full) => {
        const argument = consoleArguments(payload, full)[position - 1];
        if (argument) copy(argument.text, position === 1 ? 'the message' : `argument ${position}`);
      });
    },
    copyAll: (): void => {
      void fetchMissing().then((full) => copy(consoleText(payload, full), 'the log'));
    },
  };
}
