import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import ChatText from '../src/app/components/ChatText';

const html = (text: string) => renderToStaticMarkup(createElement(ChatText, { text }));

describe('Chat text', () => {
  it('shows bold and code, and wikilinks as plain names', () => {
    const out = html('**Crane** has `status: alive`, see [[anna-teli|Anna]] and [[lia]].');
    expect(out).toContain('<strong>Crane</strong>');
    expect(out).toContain('<code>status: alive</code>');
    expect(out).toContain('see Anna and lia.');
  });

  it('keeps the numbers of the questions, so the DM can answer by number', () => {
    const out = html('1. One\n   - detail\n2. Two\n\nA remark.\n\n3. Three');
    for (const item of ['<li value="1">One', '<li value="2">Two', '<li value="3">Three']) expect(out).toContain(item);
    expect(out).toMatch(/list-style-type:disc[^>]*>detail/);
  });

  it('keeps the line breaks the AI writes', () => {
    expect(html('One.\nTwo.\n- a\n- b')).toMatch(/<p>One\.<\/p><p>Two\.<\/p><ul><li>a<\/li><li>b<\/li><\/ul>/);
  });
});
