import type { NetworkRow } from '@bkb/protocol';
import { DetailFacts } from './ui/DetailFacts';
import type { DetailFact } from './ui/DetailFacts';
import { imageFactRows } from './network-image';

// The facts of an image request, above the Response and Request tabs. BKB shows no preview of
// the image: the address above is whole, for curl. Each number says in its note what it
// measures; a fact BKB does not know reads Unavailable, never zero.
export function NetworkImageFacts({ row }: { row: NetworkRow }): React.JSX.Element {
  const facts: DetailFact[] = imageFactRows(row).map((fact) => ({
    label: fact.label,
    value: (
      <>
        {fact.value}
        {fact.note && <span className="network-image-note">{fact.note}</span>}
      </>
    ),
  }));
  return <DetailFacts facts={facts} label="Image facts" />;
}
