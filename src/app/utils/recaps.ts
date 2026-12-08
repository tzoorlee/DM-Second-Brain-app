import fs from 'fs';
import path from 'path';
import { getCampaignRoot } from './vault';

// The session recaps in raw/sessions/, found by number: session-2.md and session-02.md
// are both session 2

const RECAP = /^session-(\d+)\.md$/i;

const recapDir = () => path.join(getCampaignRoot(), 'raw', 'sessions');

const recapFiles = () =>
  (fs.existsSync(recapDir()) ? fs.readdirSync(recapDir()) : [])
    .map(file => ({ file, session: Number(RECAP.exec(file)?.[1] ?? NaN) }))
    .filter(r => !Number.isNaN(r.session))
    .sort((a, b) => a.session - b.session);

export const recapNumbers = (): number[] => recapFiles().map(r => r.session);

export const nextSessionNumber = (): number => (recapNumbers().at(-1) ?? 0) + 1;

export function readRecap(session: number): string | null {
  const found = recapFiles().find(r => r.session === session);
  return found ? fs.readFileSync(path.join(recapDir(), found.file), 'utf-8') : null;
}
