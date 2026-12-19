// What was last chosen in the box of names and people, in this browser

export const lastChoice = (key: string): Record<string, unknown> => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? '{}') ?? {};
  } catch {
    return {};
  }
};

export const keepChoice = (key: string, choice: object) => {
  try {
    localStorage.setItem(key, JSON.stringify(choice));
  } catch {
    // Storage can be unavailable: the choice lasts as long as the page
  }
};
