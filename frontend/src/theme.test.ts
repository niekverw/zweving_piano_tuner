import { describe, it, expect } from 'vitest';
import css from './index.css?raw';
import { COLOR_ROLES, cssVarName, type ColorRole } from './theme';
import { tokensOf } from './test/tokens';

const block = (start: string) => {
  const from = css.indexOf(start);
  return css.slice(from, css.indexOf('\n}', from));
};
const role = (name: string) => `color-${cssVarName(name)}`;
const light = tokensOf(block('@theme static {'));
const dark = { ...light, ...tokensOf(block('[data-theme="dark"] {\n')) };

type Rgb = [number, number, number];
/** A token as it is seen on `under`: the translucent ones are written rgb(r g b / a). */
function seen(value: string, under: string): Rgb {
  if (value.startsWith('#')) return [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16)) as Rgb;
  const [r, g, b, a] = value.match(/[\d.]+/g)!.map(Number);
  return seen(under, under).map((u, i) => [r, g, b][i] * a + u * (1 - a)) as Rgb;
}
const luminance = (c: Rgb) => {
  const [r, g, b] = c.map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
function contrast(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** [foreground, background, minimum, what lies under a translucent background] */
type Pair = [ColorRole, ColorRole, number, ColorRole?];
const TEXT = 4.5;
const LINE = 3;
const FIELDS: ColorRole[] = ['fieldAct', 'fieldGood', 'fieldWait'];
const PAIRS: Pair[] = [
  // The page
  ['ink', 'page', TEXT], ['inkSoft', 'page', TEXT], ['ink', 'wash', TEXT], ['inkSoft', 'wash', TEXT], ['onInk', 'ink', TEXT], ['disabled', 'page', TEXT], ['logo', 'page', TEXT],
  ['line', 'page', LINE], ['curve', 'page', LINE], ['grid', 'page', LINE], ['fieldGood', 'page', LINE],
  // The three fields: text, lines, the main button, and the in-tune band (also the hover of a button), on which the
  // pointer and any text lie
  ...FIELDS.flatMap((f): Pair[] => [
    ['onField', f, TEXT], ['onFieldSoft', f, TEXT], ['onFieldLine', f, LINE], ['onField', 'fieldZone', TEXT, f],
    ['fieldButton', f, LINE],
  ]),
  ['onFieldButton', 'fieldButton', TEXT],
  // Keys: the fills against their edge, the progress colour against not started, and the marks
  ['keyPassedWhite', 'keyEdge', LINE], ['keyDoubtfulWhite', 'keyEdge', LINE], ['keyUnmeasuredWhite', 'keyEdge', LINE], ['keyTunedWhite', 'keyEdge', LINE],
  ['keyTunedWhite', 'keyWhite', LINE], ['keyTunedBlack', 'keyBlack', LINE],
  ['keyMark', 'keyTunedWhite', LINE], ['keyOnMark', 'keyTunedBlack', LINE],
  ['keyOnMark', 'keyMark', TEXT], ['keyOnMark', 'keyDoubtfulWhite', TEXT], ['keyOnMark', 'keyUnmeasuredWhite', LINE], ['keyOnMark', 'keyPassedWhite', LINE],
];

describe('design tokens', () => {
  it('has a role for every colour in index.css and a colour for every role, in both themes', () => {
    expect(COLOR_ROLES.map(role).sort()).toEqual(Object.keys(light).sort());
    expect(Object.keys(dark).sort()).toEqual(Object.keys(light).sort());
  });

  it('every variable used in index.css is defined there', () => {
    const plain = css.replace(/\/\*[\s\S]*?\*\//g, '');
    const used = [...plain.matchAll(/var\(\s*--([a-z0-9-]+)/g)].map((m) => m[1]);
    const defined = new Set([...plain.matchAll(/--([a-z0-9-]+):/g)].map((m) => m[1]));
    expect(used.length).toBeGreaterThan(10);
    // --share is set on a partly tuned key by the keyboard.
    expect(used.filter((name) => !defined.has(name) && name !== 'share')).toEqual([]);
  });
});

describe.each([['light', light], ['dark', dark]] as const)('contrast, %s theme (WCAG 2.2 AA)', (_, tokens) => {
  it.each(PAIRS)('%s on %s reaches %s', (fg, bg, minimum, under) => {
    const base = tokens[role(under ?? bg)];
    const back = seen(tokens[role(bg)], base);
    expect(contrast(seen(tokens[role(fg)], tokens[role(under ?? bg)]), back)).toBeGreaterThanOrEqual(minimum);
  });

  it('keeps the three fields apart in brightness, so that they differ without colour', () => {
    const [act, good, wait] = FIELDS.map((f) => luminance(seen(tokens[role(f)], '')));
    expect(wait).toBeLessThan(act);
    expect(act).toBeLessThan(good);
  });
});

describe('no hardcoded colours in components', () => {
  it('keeps colour literals out of component and canvas code', () => {
    const files = import.meta.glob(['./**/*.tsx', './features/**/*.ts', './components/**/*.ts', './shared/**/*.ts', '!./**/*.test.*'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
    const offenders = Object.entries(files).filter(([, src]) => /#[0-9a-fA-F]{6}\b|rgba?\(/.test(src.replace(/\/\/.*$/gm, ''))).map(([file]) => file);
    expect(offenders).toEqual([]);
  });
});

describe('fonts and motion', () => {
  it('sets a visible focus ring, on the page and on a field', () => {
    expect(css).toMatch(/:focus-visible\s*\{[^}]*outline: var\(--stroke-frame\) solid var\(--color-ink\)/);
    expect(css).toMatch(/\.field :focus-visible \{ outline-color: var\(--color-on-field\)/);
  });
});
