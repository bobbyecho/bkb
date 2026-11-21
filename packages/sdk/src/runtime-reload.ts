export class RuntimeReload {
  private readonly replies: Record<string, { type: string; requestId: string; ok: boolean }> = {};
  constructor(
    private readonly runtimeInstanceId: string,
    private readonly reload?: () => void,
  ) {}
  receive(message: unknown, send: (reply: unknown) => boolean): boolean {
    if (
      !message ||
      typeof message !== 'object' ||
      !('type' in message) ||
      message.type !== 'runtime-reload'
    )
      return false;
    if (
      !('requestId' in message) ||
      typeof message.requestId !== 'string' ||
      !/^[a-f0-9-]{36}$/.test(message.requestId)
    )
      return true;
    if (
      !('runtimeInstanceId' in message) ||
      message.runtimeInstanceId !== this.runtimeInstanceId ||
      !this.reload
    )
      return true;
    const previous = this.replies[message.requestId];
    if (previous) {
      send(previous);
      return true;
    }
    const reply = { type: 'runtime-reload-result', requestId: message.requestId, ok: false };
    this.replies[message.requestId] = reply;
    const ids = Object.keys(this.replies);
    if (ids.length > 32) delete this.replies[ids[0] as string];
    try {
      this.reload();
      reply.ok = true;
    } catch {
      /* Report callback failure without throwing into the app. */
    }
    send(reply);
    return true;
  }
}
