/** What the first line of the Curves button names besides itself: the picked curve, else the one other drawn, else how many. */
export function curvesLine(visibleIds: readonly string[], picked: string | null, followed: string | null): { picked: string } | { one: string } | { others: number } | null {
  if (picked !== null && visibleIds.includes(picked)) return { picked };
  const others = visibleIds.filter((id) => id !== followed);
  if (others.length === 0) return null;
  return others.length === 1 ? { one: others[0] } : { others: others.length };
}
