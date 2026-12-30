/** The server sends naive UTC timestamps; treat a missing zone as UTC. */
export function parseServerDate(iso: string): Date {
  return new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso}Z`);
}

const two = (n: number) => String(n).padStart(2, '0');

/** 2026-01-02, in local time. Unambiguous in every locale. */
export function formatDate(iso: string): string {
  const d = parseServerDate(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}
