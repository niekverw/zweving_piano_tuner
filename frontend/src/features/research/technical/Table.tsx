import React from 'react';

/** A table: as wide as its text asks and the page has room for, and scrolling inside itself beyond that (`.wide-table`).
 *  The first cell of a row is its heading. */
const Table: React.FC<{ caption: React.ReactNode; name: string; head: string[]; rows: React.ReactNode[][]; numbers?: boolean }> = ({ caption, name, head, rows, numbers }) => {
  // In a table of numbers a column with words in it is still text.
  const isNumber = (i: number) => numbers && i > 0 && !rows.some(({ [i]: cell }) => typeof cell === 'string' && /[a-z]{2}/.test(cell));
  const align = (i: number) => `${isNumber(i) ? 'text-right tabular-nums' : 'text-left'} ${numbers ? '' : 'words'}`;
  return (
    <figure className="flex min-w-0 flex-col gap-2 py-2">
      <figcaption className="text-sm text-ink-soft">{caption}</figcaption>
      <div role="region" aria-label={name} tabIndex={0} className="wide-table">
        <table className="w-full border-collapse text-sm">
          <thead><tr className="border-b align-bottom">{head.map((h, i) => <th key={i} scope="col" className={`py-2 pr-4 font-semibold last:pr-0 ${align(i)}`}>{h}</th>)}</tr></thead>
          <tbody>
            {rows.map((row, r) => (
              <tr key={r} className="border-b align-top">
                {row.map((cell, i) => (i === 0
                  ? <th key={i} scope="row" className="py-2 pr-4 text-left font-medium words">{cell}</th>
                  : <td key={i} className={`py-2 pr-4 last:pr-0 ${align(i)}`}>{cell}</td>))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
};

export default Table;
