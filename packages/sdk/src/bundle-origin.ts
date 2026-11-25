// Where the running app loaded its JavaScript bundle from: scheme://host:port of the dev server
// script URL. It lets BKB tell which Metro serves which device when a project runs two Metros.
// Only the origin is kept, never the path or query. Plain string parsing: older React Native
// versions ship an incomplete URL class. A bundle embedded in the app (file:// or an asset
// path) has no origin.
const ORIGIN = /^(https?):\/\/([^\s/?#]+)/;

function scriptUrlOf(sourceCode: unknown): unknown {
  if (!sourceCode || typeof sourceCode !== 'object') return undefined;
  const direct = (sourceCode as { scriptURL?: unknown }).scriptURL;
  if (typeof direct === 'string') return direct;
  const constants = (sourceCode as { getConstants?: () => unknown }).getConstants?.();
  return constants && typeof constants === 'object'
    ? (constants as { scriptURL?: unknown }).scriptURL
    : undefined;
}

export function readBundleOrigin(sourceCode: unknown): string | undefined {
  try {
    const url = scriptUrlOf(sourceCode);
    const match = typeof url === 'string' ? ORIGIN.exec(url) : null;
    return match && match[0].length <= 256 ? match[1] + '://' + match[2] : undefined;
  } catch {
    return undefined;
  }
}
