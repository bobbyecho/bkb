// What plugin packages need from the core to describe a value the way BKB shows it: bounded
// text with credential-like keys withheld. The state plugins import this, never a copy.
export { previewValue } from './value-preview';
export { isSensitiveKey } from '../../protocol/src/sensitive-key';
export type { ValuePreview } from '../../protocol/src/value-preview';
