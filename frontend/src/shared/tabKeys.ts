/** Where a key moves to in a row of tabs. */
const MOVES: Record<string, (i: number) => number> = {
  ArrowLeft: (i) => i - 1, ArrowRight: (i) => i + 1, Home: () => 0, End: () => -1,
};

/** The tab that a key leads to from the open one, round the ends; null for a key that is not for the tabs. */
export function tabAfterKey<T>(key: string, tabs: readonly T[], open: T): T | null {
  const move = MOVES[key];
  return move ? tabs[(move(tabs.indexOf(open)) + tabs.length) % tabs.length] : null;
}
