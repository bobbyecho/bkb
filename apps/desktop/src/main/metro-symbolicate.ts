import { z } from 'zod';
import type { Project } from '@bkb/protocol';
import {
  normalizeMetroEndpoint,
  metroEndpointKey,
} from '../../../../packages/agent/src/metro-endpoint';
import type { StackFrame } from './stack-frames';
const resultSchema = z.object({
  stack: z
    .array(
      z.object({
        file: z.string().max(4096),
        lineNumber: z.number().int().positive(),
        column: z.number().int().nonnegative(),
      }),
    )
    .length(1),
});
export async function symbolicateFrame(project: Project, frame: StackFrame): Promise<StackFrame> {
  const url = new URL(frame.file.replace(/\.bundle\/\/&/, '.bundle?'));
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    !url.pathname.endsWith('.bundle')
  )
    throw new Error('Unsupported bundle source URL.');
  if (!['127.0.0.1', 'localhost', '[::1]', '10.0.2.2', '10.0.3.2'].includes(url.hostname))
    throw new Error('Bundle source is not a local development endpoint.');
  const hint = new URL(url.origin);
  if (['10.0.2.2', '10.0.3.2'].includes(hint.hostname)) hint.hostname = '127.0.0.1';
  const endpoint = project.metroEndpoints.find(
    (entry) => metroEndpointKey(normalizeMetroEndpoint(entry)) === metroEndpointKey(hint.origin),
  );
  if (!endpoint) throw new Error('Register the frame’s Metro endpoint in this workspace first.');
  const file = new URL(url.pathname + url.search, endpoint).href;
  const response = await fetch(new URL('/symbolicate', endpoint), {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(4000),
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      stack: [{ file, lineNumber: frame.line, column: frame.column - 1, methodName: '<unknown>' }],
    }),
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error('Metro could not symbolicate this frame.');
  }
  const mapped = resultSchema.parse(JSON.parse(await readResponse(response))).stack[0];
  if (!mapped || /^https?:/.test(mapped.file))
    throw new Error('Metro returned no local source location.');
  return { file: mapped.file, line: mapped.lineNumber, column: mapped.column + 1 };
}
async function readResponse(response: Response): Promise<string> {
  if (!response.body) throw new Error('Metro returned an empty symbolication response.');
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      const value: unknown = chunk.value;
      if (!(value instanceof Uint8Array))
        throw new Error('Metro returned an invalid response body.');
      bytes += value.byteLength;
      if (bytes > 65536) throw new Error('Metro symbolication response exceeds 64 KiB.');
      chunks.push(value);
    }
    return Buffer.concat(chunks).toString('utf8');
  } finally {
    await reader.cancel();
  }
}
