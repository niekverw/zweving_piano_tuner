import type { Method } from '../../methods';

interface ChipItem { id: string; label: string }
interface ChipGroup {
  /** `own`: the recommended method. `other`: other methods without a family. `reference`: published curves that are not computed from this piano. */
  kind: 'own' | 'family' | 'other' | 'reference';
  /** Printed before the row: "Recommended", "Other", "Reference", or the family's name ("2:1 octaves"). */
  heading: string;
  items: ChipItem[];
}

/** The short name of a variant inside its family: the family word and its separator, and any bracket, taken off. */
function variantLabel(name: string, head: string): string {
  const rest = name.replace(/\s*\(.*\)$/, '').replace(new RegExp(`^${head}\\b[:,]?\\s*`, 'i'), '').trim();
  return rest || name;
}

/**
 * Chips in rows: first the recommended method, then the families in the catalogue's own order, then methods without a
 * family, and last the reference curves (the catalogue's `reference` flag). A family is the methods that share `about.group`; its heading is
 * the family's name from the catalogue ("2:1 octaves") if its methods start with it, else its first word ("Entropy").
 * Nothing here names a method.
 */
export function chipGroups(ids: readonly string[], find: (id: string) => Method | undefined, nameOf: (id: string) => string): ChipGroup[] {
  const own: ChipItem[] = [];
  const other: ChipItem[] = [];
  const reference: ChipItem[] = [];
  const byFamily = new Map<string, ChipGroup>();
  for (const id of ids) {
    const m = find(id);
    const family = m?.about.group ?? null;
    if (m?.reference) { reference.push({ id, label: nameOf(id) }); continue; }
    if (family === null) { (m?.recommended ? own : other).push({ id, label: nameOf(id) }); continue; }
    let g = byFamily.get(family);
    if (!g) {
      const name = m?.about.group_name ?? family;
      g = { kind: 'family', heading: nameOf(id).startsWith(name) ? name : name.split(/\s+/)[0], items: [] };
      byFamily.set(family, g);
    }
    g.items.push({ id, label: variantLabel(nameOf(id), g.heading) });
  }
  // A family with one drawable member is just that method, under its full name.
  const families: ChipGroup[] = [];
  for (const g of byFamily.values()) {
    if (g.items.length > 1) families.push(g);
    else other.push({ id: g.items[0].id, label: nameOf(g.items[0].id) });
  }
  const rows: ChipGroup[] = [{ kind: 'own', heading: 'Recommended', items: own }, ...families, { kind: 'other', heading: 'Other', items: other }, { kind: 'reference', heading: 'Reference', items: reference }];
  return rows.filter((g) => g.items.length > 0);
}
