// @vitest-environment node
// Reads the stylesheet from disk; jsdom would turn import.meta.url into an http URL.
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { contrastRatio, parseThemeTokens } from './contrast';

const GLOBALS_CSS = readFileSync(new URL('../../app/globals.css', import.meta.url), 'utf8');
const themes = parseThemeTokens(GLOBALS_CSS);

/** WCAG 2.2 AA: 4.5:1 for body text (1.4.3), 3:1 for UI boundaries and focus rings (1.4.11). */
const AA_TEXT = 4.5;
const AA_NON_TEXT = 3;

const TEXT_PAIRS = [
  ['foreground', 'background'],
  ['card-foreground', 'card'],
  ['popover-foreground', 'popover'],
  ['primary-foreground', 'primary'],
  ['secondary-foreground', 'secondary'],
  ['muted-foreground', 'muted'],
  ['muted-foreground', 'background'],
  ['muted-foreground', 'card'],
  ['accent-foreground', 'accent'],
  ['destructive-foreground', 'destructive'],
  ['primary', 'background'],
  ['primary', 'card'],
  ['destructive', 'background'],
] as const;

const NON_TEXT_PAIRS = [
  ['input', 'background'],
  ['input', 'card'],
  ['ring', 'background'],
  ['ring', 'card'],
] as const;

function token(theme: 'light' | 'dark', name: string): string {
  const value = themes[theme][name];
  if (value === undefined) {
    throw new Error(`--${name} is not defined for the ${theme} theme`);
  }
  return value;
}

describe('design tokens (globals.css)', () => {
  it('defines every light token for the dark theme too, and nothing extra', () => {
    expect(Object.keys(themes.dark).sort()).toEqual(Object.keys(themes.light).sort());
  });

  describe.each(['light', 'dark'] as const)('%s theme', (theme) => {
    it.each(TEXT_PAIRS)('%s on %s meets AA for text', (fg, bg) => {
      expect(contrastRatio(token(theme, fg), token(theme, bg))).toBeGreaterThanOrEqual(AA_TEXT);
    });

    it.each(NON_TEXT_PAIRS)('%s on %s meets AA for UI components', (fg, bg) => {
      expect(contrastRatio(token(theme, fg), token(theme, bg))).toBeGreaterThanOrEqual(AA_NON_TEXT);
    });
  });
});
