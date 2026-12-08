// Tells whether an answer still matters: next() starts a request, and the function it
// returns is true until a newer one starts.
export function latestRequest() {
  let last = 0;
  return {
    next() {
      const id = ++last;
      return () => id === last;
    },
  };
}
