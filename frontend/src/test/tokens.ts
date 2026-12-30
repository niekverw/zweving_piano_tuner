import css from '../index.css?raw';

/** The `--color-*` declarations of one block of index.css. */
export function tokensOf(block: string): Record<string, string> {
  return Object.fromEntries([...block.matchAll(/--(color-[a-z0-9-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}

/** Puts the tokens of index.css on <html>, as a browser would: jsdom does not load the stylesheet. */
export function applyTokens(): void {
  for (const [name, value] of Object.entries(tokensOf(css))) document.documentElement.style.setProperty(`--${name}`, value);
}
