import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DetailFacts } from '../apps/desktop/src/renderer/ui/DetailFacts';
import { DetailPanel } from '../apps/desktop/src/renderer/ui/DetailPanel';

const facts = [
  { label: 'Store', value: 'cart' },
  { label: 'Time', value: '09:58:13.935', mono: true },
  { label: 'Created in', value: '', pathStart: 'src/cart-store.ts:7:22' },
];

describe('detail header and facts', () => {
  it('renders label and value rows, the path cut from its start with the full text as tooltip', () => {
    const html = renderToStaticMarkup(createElement(DetailFacts, { facts }));
    expect(html).toContain('<dt>Created in</dt>');
    expect(html).toContain('title="src/cart-store.ts:7:22"');
    expect(html).toContain('ui-detail-facts__path');
    expect(html).toContain('<dd class="code">09:58:13.935</dd>');
    expect(html).not.toContain(' · ');
  });

  it('puts the identity first and the close control last, Back in a narrow pane', () => {
    const wide = renderToStaticMarkup(
      createElement(DetailPanel, {
        label: 'Detail',
        lead: 'rename',
        facts,
        controls: { close: () => undefined },
      }),
    );
    expect(wide.indexOf('rename')).toBeLessThan(wide.indexOf('aria-label="Close details"'));
    expect(wide.indexOf('aria-label="Close details"')).toBeLessThan(
      wide.indexOf('ui-detail-facts'),
    );
    const narrow = renderToStaticMarkup(
      createElement(DetailPanel, {
        label: 'Detail',
        lead: 'rename',
        controls: { close: () => undefined, wide: false, label: 'Zustand' },
      }),
    );
    expect(narrow).toContain('aria-label="Back to Zustand"');
    expect(narrow).not.toContain('Close details');
  });

  it('keeps the facts in the footer when asked (Console logs)', () => {
    const html = renderToStaticMarkup(
      createElement(DetailPanel, {
        label: 'Event',
        lead: 'Error',
        facts,
        factsAt: 'footer',
        controls: { close: () => undefined },
        children: createElement('pre', null, 'payload'),
      }),
    );
    expect(html.indexOf('payload')).toBeLessThan(html.indexOf('ui-detail-facts'));
  });
});
