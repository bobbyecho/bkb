// The one rule for key names whose values BKB never shows or sends: storage keys, JSON fields,
// tags, headers and object properties. Values that merely look like credentials are a separate
// check in the agent's text redaction.
const SENSITIVE_KEY = /authorization|cookie|password|passwd|secret|token|api[-_]?key|credential/i;

export function isSensitiveKey(key: string): boolean {
  return SENSITIVE_KEY.test(key);
}
