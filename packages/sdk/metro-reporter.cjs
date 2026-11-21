const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const types = new Set(require('./metro-events.json'));
const observeBundleRequests = require('./metro-middleware.cjs');
module.exports = function createMetroReporter(options) {
  if (!path.isAbsolute(options.file) || !path.isAbsolute(options.root))
    throw new Error('Metro reporter needs absolute file and project root paths.');
  const origin = new URL(options.endpoint);
  if (
    !['127.0.0.1', 'localhost', '[::1]'].includes(origin.hostname) ||
    !['http:', 'https:'].includes(origin.protocol) ||
    origin.username ||
    origin.password ||
    origin.pathname !== '/' ||
    origin.search ||
    origin.hash
  )
    throw new Error('Use a registered loopback Metro origin.');
  const session = {
    version: 1,
    sessionId: crypto.randomBytes(16).toString('hex'),
    root: fs.realpathSync(options.root),
    endpoint: origin.origin,
  };
  const file = openOwnedOutput(options.file, session);
  let bytes = 0;
  let closed = false;
  let full = false;
  const reporter = {
    middleware(middleware) {
      return observeBundleRequests(
        middleware,
        (event) => reporter.update(event),
        Number(origin.port || (origin.protocol === 'https:' ? 443 : 80)),
      );
    },
    update(event) {
      const result = options.delegate?.update(event);
      if (!types.has(event.type) || closed || full) return result;
      try {
        const message = String(event.error?.message ?? event.message ?? event.type).slice(0, 4096);
        let frame =
          JSON.stringify({
            version: 1,
            sessionId: session.sessionId,
            type: event.type,
            message,
            timestamp: Date.now(),
          }) + '\n';
        if (bytes + Buffer.byteLength(frame) > 8 * 1024 * 1024) {
          frame =
            JSON.stringify({
              version: 1,
              sessionId: session.sessionId,
              type: 'bkb_limit_reached',
              message: 'Metro reporter reached its 8 MiB session limit.',
              timestamp: Date.now(),
            }) + '\n';
          full = true;
        }
        fs.writeSync(file, frame);
        bytes += Buffer.byteLength(frame);
      } catch {
        /* Reporting must not interrupt Metro's own event handling. */
      }
      return result;
    },
    close() {
      if (!closed) {
        closed = true;
        fs.closeSync(file);
      }
    },
  };
  return reporter;
};
function openOwnedOutput(filename, session) {
  const file = fs.openSync(
    filename,
    fs.constants.O_RDWR | fs.constants.O_CREAT | fs.constants.O_NOFOLLOW,
    0o600,
  );
  try {
    const stat = fs.fstatSync(file);
    if (!stat.isFile()) throw new Error('Reporter output must be a regular file.');
    if (stat.size) {
      const bytes = Buffer.alloc(Math.min(8192, stat.size));
      fs.readSync(file, bytes, 0, bytes.length, 0);
      const old = JSON.parse(bytes.subarray(0, bytes.indexOf(10)).toString('utf8'));
      if (
        old.version !== 1 ||
        typeof old.sessionId !== 'string' ||
        old.root !== session.root ||
        old.endpoint !== session.endpoint
      )
        throw new Error('Refusing to overwrite another file or reporter owner.');
    }
    fs.ftruncateSync(file, 0);
    fs.fchmodSync(file, 0o600);
    fs.writeSync(file, JSON.stringify(session) + '\n');
    return file;
  } catch (error) {
    fs.closeSync(file);
    throw error;
  }
}
