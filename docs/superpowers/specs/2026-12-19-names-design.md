# Names ready to use (0.38.0)

Status: waiting for Fabio's approval.

**Why.** The players talk to someone the DM didn't prepare, and that person needs a name that sounds
like the world, now. The World Studio already has the rules for names (*Naming conventions*), but only the AI
reads them. Districts, gates and places of a generated map stay without a name too.

## Decided by Fabio

- A stock of names prepared once by the AI, from which the app draws at once.
- During play, a name asked of the AI can take the place of those proposed.

## Approaches

1. **A stock prepared by the AI (chosen)**, with one to order at the table. Instant, works offline, can be
   corrected by hand. It must be filled again now and then.
2. The AI every time: made to measure, but a wait, a cost and a network in the middle of play.
3. Rules only, joining syllables: free, but can't follow rules with a meaning ("dwarves are named after dark
   stones", "places are named after what is missing").

## The stock

`output/names.md`, in the world; in a campaign with no world, in the campaign. One group for each people or
area of the naming conventions, and inside it the kinds that make sense there:

```
# Names

## Vetralba e il contado

### Women
- Nilde Sardi, detta «Crosta»

### Men
- Berto dei Pozzi

### Places
- la Vasca Muta
```

- The kinds are `Women`, `Men`, `Anyone`, `Places`, `Districts`, `Inns and shops`. Like the title, they are a file
  format, in English; the app shows them in its language. The groups are the DM's words.
- The DM can correct the file, in the Studio or with any editor. A line the app can't read is kept as it is.
- For the DM only. No ingest reads it: a name is not a fact until it is in a recap.

**Filling it.** In the Studio's *Naming conventions* step, once approved: **Prepare names**. The AI reads the naming
conventions, the geography and the names already in the wiki, and proposes about 20 names for each kind of each
group. The DM sees the list, removes what doesn't fit, and saves. **More names** adds to the stock and never
removes. When the conventions change, the step says that the stock is older; it changes nothing by itself.

Without AI, or before it is filled, the DM writes the list by hand in the same place.

## At the table

A **Names** box, in DM view only:

```
Names   [Vetralba ▾]  [Woman ▾]
  Nilde Sardi, detta «Crosta»      [Use]
  Gilda Morra                      [Use]
  Rina dei Pozzi                   [Use]
                       [Three more]
  A dwarf innkeeper, a bit shady…  [Ask the AI]
```

- It remembers the last group and kind. Opening it and **Three more** use no AI.
- **Use** adds the name on a line of its own at the end of the notes, for the DM to finish ("Nilde Sardi — "). From there it
  reaches the recap, and the wiki through the ingest.
- **Ask the AI**: the DM says who it is for, and three names made to measure **take the place** of the three shown, with
  the stock names one click away (**Back to the stock**). The AI gets the request, the naming conventions, the
  group and the names to avoid, never the plan or secrets. If it fails or is slow, the stock stays there to use.
- In Player Safe the box is not on the page, and the server answers 404.

**Never twice.** The app leaves out a name already used here, one that is the title of a page in the open campaign or in its
world, and one already on a map. Used names are kept in the campaign (`.dm-second-brain/names.json`): playing
never writes in the world. So another group can meet the same name until it becomes part of the world. A first name
alone may repeat, as in life: only the same whole name is left out.

## On the maps

In the editors, beside the empty name of a district, a gate or a place of a city, a button puts in a name from the
stock; pressing it again gives another. The kind follows what it is: a district from `Districts`, a temple or
a gate from `Places`, an inn or a shop from `Inns and shops`. Names still reach players only when the DM marks
them known.

A place with no page has no name on the map today. Its name from the stock is offered when the DM gives it a page, not
before: a name written only on the map is for districts, gates and rooms.

## The campaign's language

In a campaign whose output language is Italian:

- rooms added to a building or generated are called `Cucina` and `Sala comune`, not `Kitchen` and `Common room`;
- the title proposed for a session is `Sessione 02 — Senza titolo`.

It follows the campaign, never the language of the app. Other languages keep English. What is already saved doesn't change.

## Non-goals

- NPCs ready made, with looks and character: only names.
- Names that go into the wiki by themselves.
- Names for a world's calendar or for regions: the Studio's chat does that.

## Anti-goals

- A wait at the table to see the first names.
- A name that gives away a secret: the names to avoid include titles of hidden pages, so the AI never says why it left one out.

## Checks

- The file: read, written and corrected by hand without losing lines; groups with odd characters; an empty one.
- Never twice: titles, used names, names on maps; capitals and accents don't count.
- A campaign reads its world's stock and never writes there; one opened with `VAULT_PATH` uses its own.
- Player mode gets nothing; no ingest and no other AI conversation reads the stock.
- The same plan and the same seed still give the same map.
- With the real AI: the stock from rich rules like those of a real campaign (on a copy), and three requests in a row at the table.
