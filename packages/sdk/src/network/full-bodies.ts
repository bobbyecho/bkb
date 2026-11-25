import { utf8Bytes } from '../environment';
import { createId } from '../types';
import type { JsonValue } from '../types';
import { fullBodyText, textPrefix } from './privacy';
import type { NetworkBody, NetworkEvent } from '../../../protocol/src/network-provider';

// Room for one network event: the transport drops events over 59,000 bytes and the agent keeps
// events up to 64 KiB. JSON escaping can make a 32 KB preview larger than that.
export const NETWORK_EVENT_BYTES = 56000;

export interface FullBody {
  bodyId: string;
  text: string;
}

export interface PreparedNetworkEvent {
  payload: JsonValue;
  // Full texts the event shows only a preview of, to send to the agent once.
  bodies: FullBody[];
}

interface BodyPart {
  body: NetworkBody;
  full: string | undefined;
}

// A plain JSON copy: undefined members and anything that is not JSON are left out.
export function jsonValue(value: unknown): JsonValue {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (Array.isArray(value)) return value.map((item: unknown) => jsonValue(item));
  if (typeof value !== 'object') return null;
  const result: { [key: string]: JsonValue } = {};
  for (const key of Object.keys(value)) {
    const member: unknown = Reflect.get(value, key);
    if (member === undefined || typeof member === 'function') continue;
    result[key] = jsonValue(member);
  }
  return result;
}

function part(body: NetworkBody | undefined): BodyPart | undefined {
  return body ? { body: { ...body }, full: fullBodyText(body) } : undefined;
}

function encodedBytes(event: NetworkEvent, parts: Array<BodyPart | undefined>): number {
  return utf8Bytes(JSON.stringify(withBodies(event, parts)));
}

function withBodies(event: NetworkEvent, [request, response]: Array<BodyPart | undefined>) {
  return {
    ...event,
    ...(event.request && request ? { request: { ...event.request, body: request.body } } : {}),
    ...(event.phase === 'end' && event.response && response
      ? { response: { ...event.response, body: response.body } }
      : {}),
  };
}

// Halves the longest preview that has its full text behind it; false when none is left.
function shortenLongestPreview(parts: Array<BodyPart | undefined>): boolean {
  let longest: BodyPart | undefined;
  for (const candidate of parts) {
    const value = candidate?.body.value;
    if (!candidate || candidate.full === undefined || typeof value !== 'string' || !value) continue;
    const current = longest?.body.value;
    if (typeof current !== 'string' || value.length > current.length) longest = candidate;
  }
  if (!longest || longest.full === undefined || typeof longest.body.value !== 'string')
    return false;
  const bytes = utf8Bytes(longest.body.value);
  longest.body.value = textPrefix(longest.full, Math.floor(bytes / 2));
  longest.body.truncated = true;
  longest.body.reason = 'Preview';
  if (!longest.body.bodyId) longest.body.bodyId = createId();
  return true;
}

// The event as it goes on the wire: previews shortened until it fits one event, and the full
// texts that must follow it.
export function prepareNetworkEvent(
  event: NetworkEvent,
  limitBytes = NETWORK_EVENT_BYTES,
): PreparedNetworkEvent {
  const parts = [
    part(event.request?.body),
    part(event.phase === 'end' ? event.response?.body : undefined),
  ];
  while (encodedBytes(event, parts) > limitBytes) if (!shortenLongestPreview(parts)) break;
  const bodies: FullBody[] = [];
  for (const candidate of parts)
    if (candidate?.body.truncated && candidate.body.bodyId && candidate.full !== undefined)
      bodies.push({ bodyId: candidate.body.bodyId, text: candidate.full });
  return { payload: jsonValue(withBodies(event, parts)), bodies };
}
