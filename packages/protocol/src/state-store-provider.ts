import type { ValuePreview } from './value-preview';

// What the Zustand plugin reports about the stores of an app. Only the SDK side exists so far;
// the wire format and the desktop tool build on these types.

export type StateChangeKind = 'changed' | 'added' | 'removed';

// One changed path of a store's state. The side that does not exist is null: an added path has
// no `before`, a removed one no `after`.
export interface StateChange {
  path: string;
  kind: StateChangeKind;
  before: ValuePreview | null;
  after: ValuePreview | null;
}

export interface StateSource {
  file: string;
  line: number;
  column: number;
}

export interface StoreInfo {
  storeId: string;
  // The name shown to the developer: the variable (`useCartStore` becomes `cart`), else the
  // file and line of the creating call.
  store: string;
  source: StateSource | null;
}

export interface StoreUpdate {
  storeId: string;
  store: string;
  // The action key (`addItem`, `actions.reset`) or `setState` for an update from outside an action.
  action: string;
  // True while an async action was pending. An update made elsewhere in that window carries the
  // same label, so the label is a likely cause, not a proof.
  duringAsyncAction: boolean;
  changes: StateChange[];
  // Changed paths beyond the per-update limit.
  omittedChanges: number;
  timestamp: number;
  source: StateSource | null;
}
