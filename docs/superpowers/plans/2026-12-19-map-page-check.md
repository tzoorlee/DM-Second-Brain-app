# Map and page: plan

**Spec:** `docs/superpowers/specs/2026-12-19-map-page-check-design.md`. Test first, one commit a task.

1. `utils/map-check.ts` (pure): `namedIn(plan)`, `findings(items, texts)`, `isQuoted(text, quote)`. Test `tests/map-check.test.ts`.
2. `utils/atlas-check.ts` + `api/atlas/check`: read, ignore, look; `utils/map-check-ai.ts` and `StudioModel.findMissing`. Test `tests/atlas-check.test.ts`.
3. `city/check.ts`, `city-ai.ts`: new places with no page, by quote. Extend `tests/city-ai.test.ts`.
4. `components/atlas/check-fix.ts` (pure fixes), `CheckBox.tsx`, `EditPanel.tsx`, `atlas/page.tsx`. Test `tests/check-fix.test.ts`.
5. Names the PCs don't know: `ingest-prompts.ts`, map names in `atlasView`. Extend `tests/atlas.test.ts`.
6. Docs, version 0.32.0, then the trial campaign with the real AI and the browser.

**Review focus:** one name inside another; a secret floor or level; a page changed after Ignore;
a quote split by a link or bold; Player Safe switched on while the AI looks; a locked map.
