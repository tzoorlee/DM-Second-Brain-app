import { describe, expect, it } from 'vitest';
import { leftOut, publicFirst } from '../src/app/components/ingest/ReviewPanel';

describe('Review panel', () => {
  it('counts pages left out of apply, including those with a change request not sent', () => {
    expect(
      leftOut([
        { path: 'a.md', kind: 'new', review: 'approved' },
        { path: 'b.md', kind: 'new', review: 'pending' },
        { path: 'c.md', kind: 'changed', review: 'pending', note: 'fix' },
        { path: 'd.md', kind: 'changed', review: 'rejected' },
      ]),
    ).toEqual({ pending: ['b.md'], asked: ['c.md'] });
  });

  it('puts the pages that change what players see first', () => {
    const c = (path: string) => ({ path, kind: 'new', review: 'pending' }) as const;
    expect(publicFirst([c('a'), c('b'), c('c'), c('d')], ['d', 'b']).map(x => x.path)).toEqual(['b', 'd', 'a', 'c']);
  });
});
