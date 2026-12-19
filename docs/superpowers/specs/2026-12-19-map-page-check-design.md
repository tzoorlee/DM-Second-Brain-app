# Map and page: the cross-check

Status: approved by Fabio on 2026-12-19. Found while playing the trial campaign: maps and
pages of one place drift apart, and nothing tells the DM.

## What the DM gets

A DM-only box, **Map and page**, in **Edit**, on every map drawn by the app that has a page.
Nothing changes by itself. It lists:

| Entry | Found by | Fixes |
|---|---|---|
| The page tells players of a room the map keeps secret | the app | show it, or ignore |
| Only the page's secrets name what players see on the map | the app | make it secret (a district's or gate's name: hide it), or ignore |
| A name on the map the page never mentions | the app | rename, remove, or ignore |
| A thing the page names that the map lacks | the AI, only from a button | add it with the AI, or ignore |

- A fix opens the map's editor with the change made and not saved: the DM looks, and saves.
- An ignored entry comes back only when the page changes on that point.
- On a locked map the box reports and ignores; a fix needs **Unlock** first, as today.

With it:

- A castle's keep, chapel, stables and barracks are drawn also with no page of their own.
- When a page becomes public and the PCs don't know its name, the ingest asks what they call
  it: that becomes the title, and the true name stays in the secrets.

## Approaches

1. **A box beside the map (chosen).** The DM decides entry by entry; nothing in play changes.
2. Correct while saving or ingesting: fewer clicks, but maps would change behind the DM.
3. Everything with the AI: finds more, but costs money each time and answers differently each time.

## Calls made while building

- A page's text is the page and the pages of the places inside it. A page players don't know
  is secret all through.
- Rooms the AI guessed are listed apart, with **Ignore all**: a kitchen the page never names is
  seldom a mistake.
- A dungeon room the party found is not an entry: the table already shows it.
- The AI must quote the page for each missing thing; the app drops what it can't find there.
  For cities and regions it drops also what only the secrets name: anyone would see it.
- The AI may add to a city a place with no page only in a castle or when the DM asks for a
  change, and only quoting public text. Before, the app refused them all, because a nameless
  place could give away a hidden one.
- Players see a map under its page's title when its own name is only in the page's secrets.
- `<id>-check.json` in `output/maps/` keeps what was ignored and the AI's last answer. DM only,
  never in a version, deleted with the map.

Out: pictures added by hand (the app can't read them), the map of the whole world (no page),
maps with no page yet.
