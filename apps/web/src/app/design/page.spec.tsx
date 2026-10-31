import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import DesignPage from './page';

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

const SECTIONS = [
  'Colours',
  'Typography',
  'Button',
  'Input',
  'Textarea',
  'Select',
  'Card',
  'Avatar',
  'Badge',
  'Skeleton',
  'Tabs',
  'Dialog',
  'Bottom sheet',
  'Toast',
  'Bottom navigation',
];

describe('DesignPage', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('is not served in production', () => {
    vi.stubEnv('NODE_ENV', 'production');

    expect(() => DesignPage()).toThrow('NEXT_NOT_FOUND');
  });

  it('shows a theme switch so every component can be checked in light and dark', async () => {
    render(<DesignPage />);

    expect(await screen.findByRole('radiogroup', { name: 'Theme' })).toBeInTheDocument();
  });

  it.each(SECTIONS)('showcases the %s section', (section) => {
    render(<DesignPage />);

    expect(screen.getByRole('heading', { level: 2, name: section })).toBeInTheDocument();
  });
});
