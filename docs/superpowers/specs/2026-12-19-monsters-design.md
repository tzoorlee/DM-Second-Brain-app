# Monsters: search and adapt (0.40.0)

Status: approved by Fabio on 2026-12-19.

**Why.** A fight the DM didn't prepare, or a line of the plan that says only "Ghoul, 22 HP". The campaign already holds
some 330 stat blocks in `raw/srd/`, and the app never shows them. And an SRD monster is everyone's: the DM wants the one
that lives in *this* world.

## Decided by Fabio

- Search the SRD, then adapt: not a stock prepared in advance, not numbers invented by the AI.

## Approaches

1. **Search the SRD, and adapt one with the AI (chosen).** At once and offline; the numbers are tested ones. It always
   starts from a monster that exists.
2. A stock of creatures prepared by the AI. At the table one looks for a given monster or challenge, which a stock often lacks.
   It can be added over this later.
3. Whole stat blocks by the AI. The freest, but wrong numbers show only once the fight has begun.

## At the table

The box **Names and people** becomes **Names, NPCs and monsters**, with a third choice, **Monsters**; DM view only.

```
[Nomi] [PNG] [Mostri]
[ lupo                     ]  [GS: tutti v] [Tipo: tutti v]
  Lupo di cenere      GS 3   tuo, da Winter Wolf
  Winter Wolf         GS 3   Mostruosità Grande
  Wolf                GS 1/4 Bestia Media
```

- The search has no AI. It finds the English name of the SRD, and its Italian one (`scheletro` finds Skeleton): a list of
  names in the app, used only to search and shown beside the English one when the app is in Italian.
- Filters: challenge and type. The adapted creatures come first.
- A click opens the stat block over the plan, where the wiki's pages open: the box is too narrow for it. Esc closes it. The
  text of the block is the SRD's, in English.
- On the block: **Use** and **Adapt to my world**.
- **Use** writes one line in the notes, with no numbers: `Ghoul (SRD).` or, adapted, `Lupo di cenere (Winter Wolf) — looks.` and on its own
  line `I PG non lo sanno: behaviour; trait.`, as for people. A monster can be used again: wolves come in packs.

## Adapt to my world

The DM may write what they want ("vive nella cenere"), or nothing. The AI gives a name, looks, behaviour and one trait.

- **The numbers stay those of the SRD.** The trait may change how something looks or which damage type it deals, or add a habit that matters
  in a fight; it may only use numbers already in the block. The app checks it: an answer with a number of its own is
  refused, asked again once, then said.
- It opens over the block it comes from, with the block under it unchanged. **Keep** saves it; **Another** asks again; closing throws it away.
- The AI reads the naming conventions, the tone, what does not exist in the world, the style notes and the stat block: never the geography, the
  lore pillars or the wiki, as for people. The app leaves out names already taken.

## Where they are kept

`output/monsters.md`, DM only, read by no ingest and no other AI conversation.

```
# Monsters

## Lupo di cenere

- From: Winter Wolf
- Looks: pelo grigio che perde cenere a ogni passo
- Behaviour: segue il calore; lascia stare chi ha il fuoco spento
- Trait: il suo soffio è cenere rovente: danni da fuoco invece che da freddo
```

- `From`, `Looks`, `Behaviour` and `Trait` are a file format, in English. `From` is the SRD name: the numbers are always read from `raw/srd/`, never copied.
- Playing never writes in the world. One adapted at the table stays in its campaign. One adapted in the World Studio, step
  *Rules reference (SRD)*, belongs to the world, and all its campaigns see it. The step gets the same search, and the file to correct by hand.
- It becomes a page of the wiki as everything does: when the party meets it and the recap is ingested. The page has the field `srd`,
  and what the PCs don't know goes under its secrets.

## The stat blocks

- Read from what the app downloads, in both editions: `11_Monsters` and `13_Animals` of 5.2.1, `Monsters` of 5.1. Files the DM adds there,
  in the same form, are found too.
- Some blocks are damaged at the source: in 5.2.1, the Wraith has the Winter Wolf's numbers above its own, the Winter Wolf is empty, the Werewolf
  and the Ancient Blue Dragon have lost their first lines (seven blocks in all; in 5.1, the Young Red Dragon). A block is sound when it has exactly one type, AC, HP and challenge. One
  that isn't is listed as damaged, opens with a warning, and can't be adapted. Nothing is corrected in silence.
- With no SRD, the choice says so and points to the step that downloads it. The attribution the licence asks for is shown under each block.

## Not now

- Hit points and initiative during the fight, or the balance of an encounter.
- Stat blocks translated, or written by the AI.
- Links from the monsters of the plan to their blocks.

## Checks

- Every block of both editions is read, or listed as damaged; those above are.
- An answer of the AI with a new number is refused. Written ones ("two") count too, in English and Italian.
- The file: corrected by hand with no line lost; `From` a monster that isn't there.
- Players: the routes answer 404, and the box isn't there.
- In a campaign, nothing is written in its world; another campaign opened meanwhile is never written.
- A block at 420 px.
- With the real AI, on a copy of "Le Marche di Cenere": five monsters adapted, one fought and ingested: its page names the SRD monster, and trait and behaviour are under its secrets.
