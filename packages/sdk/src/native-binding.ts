declare const __DEV__: boolean;
declare const global: { nativeLoggingHook?: (message: string, level: number) => void };
export function nativeBindingAvailable(): boolean {
  return (
    typeof __DEV__ !== 'undefined' &&
    __DEV__ &&
    typeof global !== 'undefined' &&
    typeof global.nativeLoggingHook === 'function'
  );
}
export function handleNativeBinding(message: unknown): boolean {
  if (
    !message ||
    typeof message !== 'object' ||
    !('type' in message) ||
    message.type !== 'native-binding-challenge'
  )
    return false;
  if (
    !('nonce' in message) ||
    typeof message.nonce !== 'string' ||
    !/^[a-f0-9-]{36}$/.test(message.nonce)
  )
    return true;
  try {
    if (nativeBindingAvailable()) global.nativeLoggingHook?.('BKB_BINDING_V1:' + message.nonce, 1);
  } catch {
    /* Binding failure must not interrupt SDK logging. */
  }
  return true;
}
