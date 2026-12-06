export const nativeError = new Error('Native XHR failure');
export class NetworkTestXhr extends EventTarget {
  readyState = 0;
  status = 0;
  sent = false;
  body: unknown;
  url: unknown;
  responseType = '';
  responseText = '';
  requestHeaders: Record<string, string> = {};
  responseHeaders = 'Content-Type: application/json\r\nSet-Cookie: private=value';
  getAllResponseHeaders(): string {
    return this.responseHeaders;
  }
  setRequestHeader(name: string, value: string): void {
    this.requestHeaders[name] = value;
  }
  open(method: unknown, url?: unknown): void {
    if (method === 'INVALID') throw nativeError;
    this.url = url;
    this.sent = false;
    this.status = 0;
    this.readyState = 1;
    this.dispatchEvent(new Event('readystatechange'));
  }
  send(body?: unknown): void {
    if (this.readyState !== 1 || this.sent) throw nativeError;
    this.sent = true;
    this.body = body;
  }
  abort(): void {
    this.readyState = 0;
    this.status = 0;
    this.dispatchEvent(new Event('abort'));
    this.dispatchEvent(new Event('loadend'));
  }
  complete(status = 200): void {
    this.readyState = 4;
    this.status = status;
    this.responseText = 'original body';
    this.dispatchEvent(new Event('load'));
    this.dispatchEvent(new Event('loadend'));
  }
  // React Native puts the native failure message in responseText; a browser leaves it empty.
  fail(type: 'error' | 'timeout', message = ''): void {
    this.readyState = 4;
    this.status = 0;
    this.responseText = message;
    this.dispatchEvent(new Event(type));
    this.dispatchEvent(new Event('loadend'));
  }
}
