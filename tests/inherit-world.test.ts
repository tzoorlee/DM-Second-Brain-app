import fs from 'fs';
import path from 'path';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildContext } from '../src/app/utils/studio-ai';
import { inheritedFrom } from '../src/app/utils/studio-inherited';
import { getStep, readStepContent, studioSteps } from '../src/app/utils/studio-steps';
import { isolateEnv, makeCampaign, makeTempDir, writeActive } from './helpers';

// Until 0.33.0 a campaign could start from the world of another. The app makes no more of
// them, but those there are still open.
describe('a campaign made from the world of another', () => {
  isolateEnv();
  beforeEach(() => {
    const dir = makeTempDir();
    process.env.CAMPAIGNS_DIR = dir;
    const root = makeCampaign(dir, 'second');
    const write = (rel: string, text: string) => {
      fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
      fs.writeFileSync(path.join(root, rel), text);
    };
    write('.dm-second-brain/studio/inherited.json', '{"id":"silverbrook","title":"Silverbrook Campaign"}');
    write('raw/setting/from-silverbrook/index.md', '# Silverbrook Campaign — Index\n');
    write('raw/setting/from-silverbrook/characters/npcs/maren.md', '# Elder Maren\n\nShe died in the great fire.');
    writeActive(dir, '{"id":"second"}');
  });

  it('keeps its first step', () => {
    expect(inheritedFrom()).toEqual({ id: 'silverbrook', title: 'Silverbrook Campaign' });
    expect(studioSteps().map(s => s.n)).toEqual([0, 1, 2, 3, 4, 12, 5, 6, 7, 8, 10, 11, 9]);
    expect(getStep(0)).toMatchObject({ id: 'inherited', title: 'Inherited world', file: 'raw/worldbuilding/inherited-world.md' });
    expect(readStepContent(0)).toContain('## When');
  });

  it('gives the AI the inherited history as context', () => {
    const context = buildContext(0, 'What happened to Maren?');
    expect(context).toContain('raw/setting/from-silverbrook/index.md');
    expect(context).toContain('died in the great fire');
  });
});
