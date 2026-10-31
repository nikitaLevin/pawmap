import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { stubSystemColorScheme } from '@/test/system-color-scheme';

import { ThemeProvider } from './theme-provider';
import { ThemeToggle } from './theme-toggle';

function renderToggle() {
  render(
    <ThemeProvider>
      <ThemeToggle />
    </ThemeProvider>,
  );
}

const root = document.documentElement;

describe('ThemeToggle', () => {
  it('follows the system preference by default', async () => {
    stubSystemColorScheme('dark');

    renderToggle();

    expect(await screen.findByRole('radio', { name: 'System' })).toBeChecked();
    expect(root).toHaveClass('dark');
  });

  it('switches to dark mode', async () => {
    renderToggle();

    await userEvent.click(await screen.findByRole('radio', { name: 'Dark' }));

    expect(root).toHaveClass('dark');
    expect(screen.getByRole('radio', { name: 'Dark' })).toBeChecked();
  });

  it('switches back to light mode even when the system prefers dark', async () => {
    stubSystemColorScheme('dark');
    renderToggle();

    await userEvent.click(await screen.findByRole('radio', { name: 'Light' }));

    expect(root).not.toHaveClass('dark');
  });

  it('remembers the choice for the next visit', async () => {
    renderToggle();

    await userEvent.click(await screen.findByRole('radio', { name: 'Dark' }));

    expect(localStorage.getItem('pawmap-theme')).toBe('dark');
  });

  it('is a labelled radio group so screen readers announce the options', async () => {
    renderToggle();

    expect(await screen.findByRole('radiogroup', { name: 'Theme' })).toBeInTheDocument();
    expect(screen.getAllByRole('radio')).toHaveLength(3);
  });
});
