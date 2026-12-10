import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';

const DIR = path.join(__dirname, '../src/app/utils/generate');

describe('the generators', () => {
  it('draw their chances from the seed only', () => {
    const files = fs.readdirSync(DIR).filter(f => f.endsWith('.ts'));
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) expect(fs.readFileSync(path.join(DIR, f), 'utf-8'), f).not.toMatch(/Math\.random|Date\.now|new Date/);
  });
});
