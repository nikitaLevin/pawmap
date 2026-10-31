import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { Avatar, AvatarFallback } from './avatar';
import { Button } from './button';
import { Skeleton } from './skeleton';
import { toast, Toaster } from './toaster';

describe('Avatar', () => {
  it('shows the fallback initials when there is no photo', () => {
    render(
      <Avatar>
        <AvatarFallback>BI</AvatarFallback>
      </Avatar>,
    );

    expect(screen.getByText('BI')).toBeInTheDocument();
  });
});

describe('Skeleton', () => {
  it('is hidden from assistive technology', () => {
    render(<Skeleton data-testid="skeleton" />);

    expect(screen.getByTestId('skeleton')).toHaveAttribute('aria-hidden', 'true');
  });
});

describe('Toaster', () => {
  it('announces a toast in a live region', async () => {
    render(
      <>
        <Toaster />
        <Button onClick={() => toast.success('Profile saved')}>Save</Button>
      </>,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('Profile saved')).toBeInTheDocument();
  });
});
