import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { Button, buttonVariants } from './button';

describe('Button', () => {
  it('renders a button that does not submit forms by default', () => {
    render(<Button>Say hi</Button>);

    expect(screen.getByRole('button', { name: 'Say hi' })).toHaveAttribute('type', 'button');
  });

  it('can still be a submit button when asked', () => {
    render(<Button type="submit">Log in</Button>);

    expect(screen.getByRole('button', { name: 'Log in' })).toHaveAttribute('type', 'submit');
  });

  it('calls onClick when pressed', async () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Say hi</Button>);

    await userEvent.click(screen.getByRole('button', { name: 'Say hi' }));

    expect(onClick).toHaveBeenCalledOnce();
  });

  it('ignores presses while disabled', async () => {
    const onClick = vi.fn();
    render(
      <Button disabled onClick={onClick}>
        Say hi
      </Button>,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Say hi' }));

    expect(onClick).not.toHaveBeenCalled();
  });

  it('renders its child instead of a button with asChild, keeping the styles', () => {
    render(
      <Button asChild>
        <a href="/map">Open map</a>
      </Button>,
    );

    const link = screen.getByRole('link', { name: 'Open map' });
    expect(link).toHaveClass(...buttonVariants().split(' '));
    expect(link).not.toHaveAttribute('type');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it.each(['default', 'lg', 'icon'] as const)('keeps a 44 px touch target at size %s', (size) => {
    expect(buttonVariants({ size }).split(' ')).toContain('min-h-11');
  });
});
