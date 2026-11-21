export class InspectorUnavailable extends Error {
  readonly inspectorCode = 'bkb-inspector-unavailable-v1';
}
export function inspectorFailureReason(error: unknown): string {
  if (error && typeof error === 'object') {
    const code = Object.getOwnPropertyDescriptor(error, 'inspectorCode');
    const message = Object.getOwnPropertyDescriptor(error, 'message');
    if (code?.value === 'bkb-inspector-unavailable-v1' && typeof message?.value === 'string')
      return message.value.slice(0, 512);
  }
  return 'Inspector unavailable. Check the mounted root and supported development renderer.';
}
