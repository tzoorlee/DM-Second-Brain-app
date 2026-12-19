# The app in Italian (0.37.0)

**Why.** Fabio and other Italian DMs read the app in Italian. The app's language is not the
campaign's: an Italian app can open a campaign written in English, and the other way round.

## What the DM sees

- A choice **Italiano / English** in the campaign menu and on the first page, when nothing is open.
- The first time, the browser's language: Italian if it is Italian, otherwise English. Then the DM's choice, kept in a cookie of that browser.
- All the app follows it: pages, buttons, notices, errors, text for screen readers, plurals, numbers.

## What stays as it is

- Everything in the campaign's files: page headings (`Current State`, `Secrets (DM only)`), labels, frontmatter. They are file formats. Pages are shown as they are written.
- Names the DM gave, also inside an error: only the app's own words in it are translated.
- The values `alive`, `location`, `prepared` stay in the files; the badges and filters show them in Italian. A value the app doesn't know is shown as it is.
- What the AI is told, and the errors its tools give it, stay in English. It keeps writing in the campaign's language.
- Whatever the app writes in a file (log lines, titles of plans and interludes, names given by the generators) doesn't depend on the app's language: the same files must come out with either.
- The README and the CHANGELOG stay in English. The links to Watabou's generators keep their options; only the labels are translated.

## Approaches

1. **The English text is the key** (chosen): `t('Accept')`, with the Italian in one dictionary. The code stays readable, the tests that read English messages stay valid, and a missing text falls back to English. Changing an English text means changing its key: a test says so.
2. Invented keys (`news.accept`) with two dictionaries: tidier on paper, but about 1000 names to invent and the code no longer says what the screen shows.
3. A library (next-intl) with the language in the address: made for public sites and search engines. Here it would change every address and add a dependency.

## How

- `src/app/i18n/`: the dictionary `it.ts`, split by area; `t(text, values)` with `{name}` for values and a singular and a plural where needed. In pages the language comes from a context that the layout fills from the cookie, so the first paint is already right.
- Server errors stay plain English everywhere. The page translates them when it shows them, recognising each by the text around its values (`it-messages.ts`); a test finds every message of the server and wants its Italian. The AI's tools and the logs read the English. (Changed while building: the server never knows the language.)
- Titles the server makes for the screen (`Session 3`, `Initial design`, the Studio's steps) are translated when shown, never when saved.
- No file of a campaign is read or written differently.

## Checks

- A test reads the source and fails on a text on screen that doesn't go through `t`, on a text with no Italian, on an Italian with no text, and on values that differ between the two.
- A test checks that no code of the server, the AI's included, knows the language: so the files are the same with both. (Planned as a test that makes the files twice.)
- A look at every page in Italian, wide and narrow: Italian is about a fifth longer.

## Glossary

The app says "tu".

| English | Italian |
|---|---|
| World / Campaign / Session | Mondo / Campagna / Sessione |
| DM / Players / PC / NPC | DM / Giocatori / PG / PNG |
| DM View / Player Safe | Vista DM / Vista giocatori |
| Dashboard | Pagina principale |
| Atlas | Atlante |
| At the table | Al tavolo |
| Recap | Resoconto |
| Session plan | Piano della sessione |
| Interlude | Interludio |
| Front / Clue | Fronte / Indizio |
| Draft / Approve / Discard | Bozza / Approva / Scarta |
| prepared / established | preparato / confermato in gioco |
| News from the world | Novità dal mondo |
| Bring to the world | Porta nel mondo |
| Accept / Postpone / Ignore | Accetta / Rimanda / Ignora |
| House rules | Regole della casa |
| Locked map | Mappa bloccata |
| World Studio, Studio, Ingest, One-shot, Wiki, SRD | unchanged (Fabio's choice for the first four) |

## Release

All in 0.37.0: half an app in each language would be worse than either. The manual comes next, in both languages.
