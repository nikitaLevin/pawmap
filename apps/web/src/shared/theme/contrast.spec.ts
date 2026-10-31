import { describe, expect, it } from 'vitest';

import { contrastRatio, parseThemeTokens } from './contrast';

describe('contrastRatio', () => {
  it('is 21:1 for black on white', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
  });

  it('is 1:1 for identical colours', () => {
    expect(contrastRatio('#B4532A', '#B4532A')).toBeCloseTo(1, 5);
  });

  it('does not depend on argument order', () => {
    expect(contrastRatio('#B4532A', '#FFFFFF')).toBeCloseTo(contrastRatio('#FFFFFF', '#B4532A'), 5);
  });

  it('matches the WCAG reference value for mid grey on white', () => {
    expect(contrastRatio('#767676', '#ffffff')).toBeCloseTo(4.54, 2);
  });

  it.each(['red', '#fff', '#12345', '#GGGGGG', 'oklch(0.5 0.1 40)'])(
    'rejects %s because only six-digit hex is supported',
    (value) => {
      expect(() => contrastRatio(value, '#FFFFFF')).toThrow(/six-digit hex/);
    },
  );
});

describe('parseThemeTokens', () => {
  const css = `
    @import 'tailwindcss';
    :root {
      --radius: 1rem;
      --background: #FAF7F4;
      --primary: #b4532a;
    }
    .dark {
      --background: #171210;
      --primary: #E58A5F;
    }
  `;

  it('reads hex colour tokens from the light and dark blocks', () => {
    expect(parseThemeTokens(css)).toEqual({
      light: { background: '#FAF7F4', primary: '#b4532a' },
      dark: { background: '#171210', primary: '#E58A5F' },
    });
  });

  it('ignores tokens that are not colours', () => {
    expect(parseThemeTokens(css).light).not.toHaveProperty('radius');
  });

  it('throws when the dark block is missing', () => {
    expect(() => parseThemeTokens(':root { --background: #FFFFFF; }')).toThrow(/\.dark/);
  });

  it('throws when the light block is missing', () => {
    expect(() => parseThemeTokens('.dark { --background: #000000; }')).toThrow(/:root/);
  });
});
