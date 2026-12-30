/** The rows of a CSV file with a header, as records. Knows quoted cells with commas and doubled quotes; no line breaks in cells. */
export function parseCsv(text: string): Record<string, string>[] {
  const [head, ...rows] = text.trim().split(/\r?\n/).map((line) =>
    [...line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map(([, quoted, plain]) => quoted?.replace(/""/g, '"') ?? plain));
  return rows.map((cells, i) => {
    if (cells.length !== head.length) throw new Error(`csv: row ${i + 2} has ${cells.length} cells, not ${head.length}`);
    return Object.fromEntries(head.map((name, k) => [name, cells[k]]));
  });
}
