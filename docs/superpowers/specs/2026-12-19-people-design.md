# People ready to play (0.39.0)

Status: approved by Fabio on 2026-12-19.

**Why.** The players talk to someone the DM didn't prepare. The app already gives a name; the DM still has
to make up, on the spot, who that person is and how to play them.

## Decided by Fabio

- NPCs first; monsters after, in a version of their own.
- At the table they come at once, from a stock prepared by the AI, like the names.

## Approaches

1. **A stock of people without a name, each given one from the stock of names (chosen).** Instant and offline. The
   same person can change name, a name is never given twice, and the rules for names stay in one place.
2. A stock of whole people, name included. Simpler, but it spends the names, and a person whose name doesn't fit is lost.
3. The AI every time. Made to measure, but a wait and a cost in the middle of play. It stays as a choice, not the way in.
4. Lists of parts joined by chance. Free, but gives people who make no sense and know nothing of the world.

## The stock

`output/people.md`, where the stock of names is: in the world, or in a campaign with no world. Same groups as the names.

```
# People

## Genti delle Marche (umani)

### Women

- **locandiera**
  - Looks: mani bruciate, grembiule troppo pulito
  - Manner: conta le monete mentre parla
  - Wants: vendere la locanda prima dell'inverno
```

- `Women`, `Men`, `Anyone` and the labels `Looks`, `Manner`, `Wants` are a file format, in English; the app shows them in its language.
- The DM can correct the file in the Studio or with any editor. What the app can't read is kept as it is, and not offered.
- DM only. No ingest and no other AI conversation reads it.

**Filling it.** In the Studio's *Naming conventions* step, under the names: **Prepare people**, about 10 for each kind of
each group; **More people** adds and never removes. The AI reads the naming conventions, the tone, what does not exist in
this world and the style notes (a world may ask that every NPC has lost something, or has a habit to act out).
It doesn't read the geography, the lore pillars or the wiki: they hold secrets, and a stranger must not give one away.
Different trades, few of them odd: most are people one meets every day.

## At the table

The **Names** box becomes **Names and people**, with a choice at the top, remembered. DM view only.

```
[ Names | People ]   [Marche ▾] [Woman ▾]

  Gilda Morra, locandiera
  Looks    mani bruciate, grembiule troppo pulito
  Manner   conta le monete mentre parla
  Wants    vendere la locanda prima dell'inverno
          [Use]  [Another name]  [Another person]

  A smuggler who has lost her ship…   [Ask the AI]
```

- One person at a time: it has to be read at a glance.
- **Another name** keeps the person. With no names left, the person is shown without one, and the box says where to prepare them.
- **Ask the AI** gives one person made to measure, name included, in place of the one shown; **Back to the stock** returns to it.
- **Use** adds to the notes:

```
Gilda Morra, locandiera — mani bruciate, grembiule troppo pulito; conta le monete mentre parla.
I PG non lo sanno: Gilda Morra vuole vendere la locanda prima dell'inverno.
```

  What the person wants is on a line of its own, so that the ingest keeps it under the page's Secrets until the DM says the
  players learned it. The line is in the campaign's language (Italian or English).
- A person used is not offered again in that campaign. Playing never writes in the world.

## Non-goals

- Numbers for fights: the next version, with the monsters.
- Pages made without a recap. A person enters the wiki through the notes and the ingest, or through **+ Prepare**.
- Portraits, voices, relationships between people of the stock.

## Anti-goals

- A wait before the first person.
- A person who reveals a secret of the world, or whose wish reaches the players by itself.

## Checks

- The file: read, written, corrected by hand with no line lost; an entry with a label missing (offered with the others; with none of the three it is not); an empty file.
- The same person and the same name never twice; another tab; another campaign opened meanwhile.
- A campaign reads its world's stock and never writes there; one opened with `VAULT_PATH` uses its own.
- Player mode gets nothing. The stock of names works as before.
- With the real AI: the stock of "Le Marche di Cenere" (a copy), three requests at the table, and a recap with a person
  used, ingested: the wish must end under Secrets.
