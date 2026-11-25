import { useEffect, useRef, useState } from 'react';
import type { JsonValue, LogEvent, LogValuePreview } from '@bkb/protocol';
import { readFullBody } from './network-body';
import { operationError } from './use-agent';
import { consoleArguments, consoleText, loadsByItself, valuesToLoad } from './console-call';
import type { ConsoleArgument, FullValueState } from './console-call';
import { useCopyText } from './use-copy-text';
import { useNotify } from './ui/Notifications';

type Reading = ReadonlyMap<string, string>;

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
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set());
  const key = event.eventId + ':' + event.runtimeInstanceId;
  const latest = useRef(payload);
  latest.current = payload;
  useEffect(() => {
    let active = true;
    setGone(new Set());
    for (const value of valuesToLoad(latest.current))
      readValue(event, value).then(
        (text) => {
          if (!active) return;
          setLoaded((previous) => ({
            key,
            texts: new Map([...(previous.key === key ? previous.texts : []), [value.bodyId, text]]),
          }));
        },
        () => {
          if (active) setGone((previous) => new Set([...previous, value.bodyId]));
        },
      );
    return () => {
      active = false;
    };
  }, [key]);
  const texts: Reading = loaded.key === key ? loaded.texts : new Map();
  const stateOf = (argument: ConsoleArgument): FullValueState => {
    if (!argument.cut) return 'large';
    if (gone.has(argument.cut.bodyId)) return 'gone';
    return loadsByItself(argument.cut) ? 'loading' : 'large';
  };
  return { texts, stateOf };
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
