import '@testing-library/jest-dom/vitest';

import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

import { stubSystemColorScheme } from './src/test/system-color-scheme';

stubSystemColorScheme('light');

afterEach(() => {
  // Specs that opt into `@vitest-environment node` have no DOM to reset.
  if (typeof document === 'undefined') {
    return;
  }
  cleanup();
  stubSystemColorScheme('light');
  localStorage.clear();
  document.documentElement.className = '';
  document.documentElement.removeAttribute('style');
});
