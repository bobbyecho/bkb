import type { JsonValue } from '@bkb/protocol';

const OPEN_DEPTH = 2;
const MAX_CHILDREN = 200;

function isBranch(value: JsonValue): value is JsonValue[] | { [key: string]: JsonValue } {
  return typeof value === 'object' && value !== null;
}

function childrenOf(value: JsonValue[] | { [key: string]: JsonValue }): Array<[string, JsonValue]> {
  const entries: Array<[string, JsonValue]> = Array.isArray(value)
    ? value.map((item, index): [string, JsonValue] => [String(index), item])
    : Object.keys(value).map((key): [string, JsonValue] => [key, value[key] ?? null]);
  return entries.slice(0, MAX_CHILDREN);
}

function scalarText(value: string | number | boolean | null): string {
  return typeof value === 'string' ? JSON.stringify(value) : String(value);
}

// What a collapsed branch says about itself: `Array(3)` or `{3}`.
function branchHint(value: JsonValue[] | { [key: string]: JsonValue }): string {
  return Array.isArray(value)
    ? 'Array(' + value.length + ')'
    : '{' + Object.keys(value).length + '}';
}

function Node({ name, value, depth }: { name: string; value: JsonValue; depth: number }) {
  if (!isBranch(value))
    return (
      <li className="ui-tree__leaf">
        <span className="ui-tree__key">{name}</span>
        <span className="ui-tree__value" data-kind={value === null ? 'null' : typeof value}>
          {scalarText(value)}
        </span>
      </li>
    );
  const children = childrenOf(value);
  return (
    <li>
      <details open={depth < OPEN_DEPTH}>
        <summary>
          <span className="ui-tree__key">{name}</span>
          <span className="ui-tree__hint">{branchHint(value)}</span>
        </summary>
        <ul>
          {children.map(([childName, child]) => (
            <Node key={childName} name={childName} value={child} depth={depth + 1} />
          ))}
        </ul>
      </details>
    </li>
  );
}

// A value as a tree: objects and arrays fold, the first two levels start open. Plain
// `<details>` keeps the keyboard and screen reader behaviour of any disclosure.
export function ValueTree({
  value,
  label,
}: {
  value: JsonValue;
  label: string;
}): React.JSX.Element {
  return (
    <ul className="ui-tree" aria-label={label}>
      <Node name="data" value={value} depth={0} />
    </ul>
  );
}
