import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import HomePage from './page';

describe('HomePage', () => {
  it('shows the product name as the main heading', () => {
    render(<HomePage />);

    expect(screen.getByRole('heading', { level: 1, name: 'pawmap' })).toBeInTheDocument();
  });

  it('explains what walk mode is for', () => {
    render(<HomePage />);

    expect(screen.getByText(/find other dog owners nearby/i)).toBeInTheDocument();
  });
});

describe('HomePage links', () => {
  it('offers to create an account or log in', () => {
    render(<HomePage />);

    expect(screen.getByRole('link', { name: 'Create an account' })).toHaveAttribute(
      'href',
      '/register',
    );
    expect(screen.getByRole('link', { name: 'Log in' })).toHaveAttribute('href', '/login');
  });
});
