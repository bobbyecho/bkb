module.exports = function observeBundleRequests(middleware, update, port) {
  const emit = (event) => {
    try {
      update(event);
    } catch {
      /* Keep observer failures out of request handling. */
    }
  };
  return function (request, response, next) {
    const pathname = String(request.url ?? '').split('?')[0];
    if (
      request.method !== 'GET' ||
      !pathname.endsWith('.bundle') ||
      request.socket.localPort !== port
    )
      return Reflect.apply(middleware, this, [request, response, next]);
    let chunks = [];
    let bytes = 0;
    const write = response.write;
    const end = response.end;
    const observe = (chunk) => {
      if (
        response.statusCode < 400 ||
        bytes >= 8192 ||
        !(typeof chunk === 'string' || Buffer.isBuffer(chunk))
      )
        return;
      const value = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      const part = value.subarray(0, 8192 - bytes);
      chunks.push(part);
      bytes += part.length;
    };
    const observedWrite = function (...args) {
      try {
        observe(args[0]);
      } catch {
        /* Preserve the original response. */
      }
      return Reflect.apply(write, this, args);
    };
    const observedEnd = function (...args) {
      try {
        observe(args[0]);
      } catch {
        /* Preserve the original response. */
      }
      return Reflect.apply(end, this, args);
    };
    response.write = observedWrite;
    response.end = observedEnd;
    emit({ type: 'bundle_build_started', message: pathname });
    const complete = () => {
      if (response.write === observedWrite) response.write = write;
      if (response.end === observedEnd) response.end = end;
      const failed = response.statusCode >= 400;
      let message = pathname + ' · HTTP ' + response.statusCode;
      if (failed && bytes) {
        const text = Buffer.concat(chunks).toString('utf8');
        try {
          const body = JSON.parse(text);
          if (typeof body.message === 'string') message += '\n' + body.message;
        } catch {
          message += '\n' + text.slice(0, 4096);
        }
      }
      chunks = [];
      bytes = 0;
      emit({ type: failed ? 'bundling_error' : 'bundle_build_done', message });
    };
    response.once('finish', complete);
    response.once('close', () => {
      chunks = [];
      bytes = 0;
    });
    return Reflect.apply(middleware, this, [request, response, next]);
  };
};
