// Make it match the wiki: the editors' fixed request to the AI, for a map drawn by the
// generator or by hand, with places that have no page yet

export const MATCH_REQUEST =
  'Fit this map to the page and the places inside it. Give an unnamed place the page it matches. Add the places that are not on it. Move or remove only what the text contradicts; keep everything else exactly as it is.';

// For the system prompts: how a place with no page is written
export const NO_PAGE_RULE =
  '- A place with page null and an id (p1, a1…) has no page yet: anyone sees it, with no name. Keep its id. When one of the pages is that place, write that page\'s id as its page and keep its id: the app joins them. Else its page stays null: never make up a page id, and never give two places the same page.';

// Make it match the draft: the World Studio's Map tab, before the place has a page
export const MATCH_DRAFT_REQUEST =
  'Fit this map to what the draft says about the place named in it. Move or remove only what the text contradicts; keep everything else exactly as it is. Name nothing the text does not name.';

// What the AI reads in place of the pages: the step's draft, and the map's name
export interface DraftSource {
  text: string;
  name: string;
}

export const draftBlock = ({ text, name }: DraftSource) =>
  `There is no wiki page for this place yet. The DM is writing about it in this draft, which may describe other places too: the map is the one of "${name}".\n<draft name=${JSON.stringify(name)}>\n${text}\n</draft>`;
