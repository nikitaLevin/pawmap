/**
 * WCAG 2.2 contrast checks for the design tokens in `app/globals.css`. Used by `tokens.spec.ts`,
 * so a palette change that breaks AA contrast fails CI instead of shipping.
 */

const HEX_COLOUR = /^#[0-9a-f]{6}$/i;
const HEX_TOKEN = /--([a-z0-9-]+)\s*:\s*(#[0-9a-f]{6})\s*;/gi;

type TokenMap = Readonly<Record<string, string>>;

export interface ThemeTokens {
  readonly light: TokenMap;
  readonly dark: TokenMap;
}

/** Contrast ratio between two `#RRGGBB` colours, from 1 (same) to 21 (black on white). */
export function contrastRatio(a: string, b: string): number {
  const [lighter, darker] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x);
  return ((lighter ?? 0) + 0.05) / ((darker ?? 0) + 0.05);
}

/** Hex colour tokens declared in the `:root` (light) and `.dark` blocks of a stylesheet. */
export function parseThemeTokens(css: string): ThemeTokens {
  return {
    light: hexTokens(ruleBody(css, ':root', /:root\s*\{([^}]*)\}/)),
    dark: hexTokens(ruleBody(css, '.dark', /(?:^|[\s}])\.dark\s*\{([^}]*)\}/)),
  };
}

function relativeLuminance(hex: string): number {
  if (!HEX_COLOUR.test(hex)) {
    throw new Error(`${hex} is not a six-digit hex colour (#RRGGBB)`);
  }
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((start) => {
    const channel = parseInt(hex.slice(start, start + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function ruleBody(css: string, selector: string, pattern: RegExp): string {
  const body = pattern.exec(css)?.[1];
  if (body === undefined) {
    throw new Error(`no ${selector} block with theme tokens found`);
  }
  return body;
}

function hexTokens(body: string): TokenMap {
  const entries = Array.from(
    body.matchAll(HEX_TOKEN),
    ([, name = '', value = '']): [string, string] => [name, value],
  );
  return Object.fromEntries(entries);
}
