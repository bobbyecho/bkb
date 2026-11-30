declare const global: { HermesInternal?: unknown } | undefined;

// Only Hermes can be told apart reliably: it defines HermesInternal. Any other engine is reported
// as unknown rather than guessed.
export function runtimeEngine(): 'hermes' | 'unknown' {
  return typeof global !== 'undefined' && global.HermesInternal ? 'hermes' : 'unknown';
}
