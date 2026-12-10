// The World Studio steps whose Map tab draws maps next to the draft: geography,
// worldbuilding, the starting point, and every preparation. Shared by the server and the page.
export const MAP_STEPS: readonly number[] = [3, 7, 8];

export const hasMaps = (n: number, itemKind?: 'prepare' | 'interlude' | 'session') => MAP_STEPS.includes(n) || itemKind === 'prepare';
