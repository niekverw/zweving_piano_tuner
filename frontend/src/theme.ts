/**
 * theme.ts: how code reaches the colour tokens of index.css. The values are defined there and nowhere else.
 * SVG and inline styles use `cssColor(role)`; a canvas needs resolved values and gets them as a `Palette`
 * (shared/usePalette.ts), read again whenever the theme changes. theme.test.ts keeps the role names in step.
 */
export const COLOR_ROLES = [
  'page', 'ink', 'onInk', 'inkSoft', 'line', 'grid', 'curve', 'wash', 'disabled', 'logo', 'fieldAct', 'fieldGood',
  'fieldWait', 'onField', 'onFieldSoft', 'onFieldLine', 'onFieldWash', 'fieldZone', 'fieldButton',
  'onFieldButton', 'keyEdge', 'keyWhite', 'keyBlack', 'keyPassedWhite', 'keyPassedBlack', 'keyDoubtfulWhite',
  'keyDoubtfulBlack', 'keyUnmeasuredWhite', 'keyUnmeasuredBlack', 'keyTunedWhite', 'keyTunedBlack', 'keyMark',
  'keyOnMark',
] as const;

export type ColorRole = (typeof COLOR_ROLES)[number];

/** A resolved colour per role: what a canvas draws with. */
export type Palette = Readonly<Record<ColorRole, string>>;

/** What a drawing lies on: the page, or a field of colour. */
export type Surface = 'page' | 'field';

/** On a field the roles for line work are taken by the field's own colours, so one drawing serves both. */
const ON_FIELD: Partial<Record<ColorRole, ColorRole>> = {
  ink: 'onField', inkSoft: 'onFieldSoft', line: 'onFieldLine', grid: 'onFieldLine', curve: 'onFieldLine', wash: 'onFieldWash',
};

/** 'surface1' -> 'surface-1', 'inkSoft' -> 'ink-soft': the CSS variable suffix. */
export function cssVarName(key: string): string {
  return key.replace(/([a-z])([A-Z0-9])/g, '$1-$2').toLowerCase();
}

/** The token as a CSS value: it follows the theme by itself. */
export const cssColor = (role: ColorRole): string => `var(--color-${cssVarName(role)})`;

/** The values in force on the document now. */
export function readPalette(surface: Surface = 'page'): Palette {
  const style = getComputedStyle(document.documentElement);
  return Object.fromEntries(COLOR_ROLES.map((role) => {
    const token = (surface === 'field' && ON_FIELD[role]) || role;
    return [role, style.getPropertyValue(`--color-${cssVarName(token)}`).trim()];
  })) as Palette;
}

/** Canvas text sizes in px: --text-xs for marks inside drawings, --text-sm for the rest. Nothing smaller anywhere. */
export const fontSizes = { label: 13, data: 15 } as const;

/** Canvas text: the same family as the page. */
const CANVAS_FONT = "'Atkinson Hyperlegible Next Variable', Verdana, sans-serif";
export const canvasFont = (px: number = fontSizes.label, weight = 400) => `${weight} ${px}px ${CANVAS_FONT}`;

/**
 * A token colour with transparency, for fills and overlays on a canvas: alpha(palette.good, 0.15). The tokens are hex
 * (a build may shorten them to three digits); anything else is returned as it is.
 */
export function alpha(color: string, a: number): string {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color)?.[1];
  if (!hex) return color;
  const n = parseInt(hex.length === 3 ? [...hex].map((d) => d + d).join('') : hex, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}
