import { z } from 'zod';
import type { Project } from '@bkb/protocol';
import { assertMetroOwnership } from '../../../../packages/agent/src/metro-endpoint';
import { metroEndpointListening } from '../../../../packages/agent/src/metro-loopback';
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
// The Metro that served the frame's bundle, reached on this machine: 127.0.0.1 first, then ::1
// (a Metro may listen on one only). It needs no endpoint saved in the workspace, but an origin
// another workspace owns is refused. `projects` is every registered workspace.
function frameEndpoints(project: Project, bundle: URL, projects: Project[]): string[] {
  const origin = new URL(bundle.origin);
  if (['10.0.2.2', '10.0.3.2'].includes(origin.hostname)) origin.hostname = '127.0.0.1';
  assertMetroOwnership(projects, project.workspaceId, origin.origin);
  return ['127.0.0.1', '[::1]'].map((hostname) => {
    const endpoint = new URL(origin.origin);
    endpoint.hostname = hostname;
    return endpoint.origin;
  });
}

// The first endpoint where a Metro answers its `/status` check. The frame comes from the app, so
// BKB only posts to a port that proves to be a running Metro, never to another local service.
async function runningMetro(
  endpoints: string[],
  listening: (endpoint: string) => Promise<boolean>,
): Promise<string> {
  for (const endpoint of endpoints) if (await listening(endpoint)) return endpoint;
  throw new Error('No Metro is running for this frame on this machine.');
}

export async function symbolicateFrame(
  project: Project,
  frame: StackFrame,
  projects: Project[],
  listening: (endpoint: string) => Promise<boolean> = metroEndpointListening,
): Promise<StackFrame> {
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
  const endpoint = await runningMetro(frameEndpoints(project, url, projects), listening);
  const response = await fetch(new URL('/symbolicate', endpoint), {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(4000),
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      stack: [
        {
          file: new URL(url.pathname + url.search, endpoint).href,
          lineNumber: frame.line,
          column: frame.column - 1,
          methodName: '<unknown>',
        },
      ],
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
