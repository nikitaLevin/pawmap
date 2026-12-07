import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { DEMO_WALKERS } from './demo-walkers';
import { WalkerSheet } from './walker-sheet';

const [biscuit] = DEMO_WALKERS;
if (biscuit === undefined) {
  throw new Error('fixture is empty');
}

describe('WalkerSheet', () => {
  it('shows the dog card: name, breed, owner and walking time', () => {
    render(<WalkerSheet walker={biscuit} open onOpenChange={vi.fn()} />);

    const sheet = screen.getByRole('dialog', { name: 'Biscuit' });
    expect(sheet).toHaveTextContent('Beagle');
    expect(sheet).toHaveTextContent('with Anna');
    expect(sheet).toHaveTextContent('Walking for 12 min');
  });

  it('shows "Say hi" disabled, with a coming-soon hint tied to it', () => {
    render(<WalkerSheet walker={biscuit} open onOpenChange={vi.fn()} />);

    const sayHi = screen.getByRole('button', { name: 'Say hi' });
    expect(sayHi).toBeDisabled();
    expect(sayHi).toHaveAccessibleDescription(/coming soon/i);
  });

  it('moves focus to the card itself, so its name is read first and no button looks pressed', () => {
    render(<WalkerSheet walker={biscuit} open onOpenChange={vi.fn()} />);

    expect(screen.getByRole('dialog', { name: 'Biscuit' })).toHaveFocus();
  });

  it('labels the card as demo data', () => {
    render(<WalkerSheet walker={biscuit} open onOpenChange={vi.fn()} />);

    expect(screen.getByRole('dialog')).toHaveTextContent('Preview · demo data');
  });

  it('asks to close from the × button', async () => {
    const onOpenChange = vi.fn();
    render(<WalkerSheet walker={biscuit} open onOpenChange={onOpenChange} />);

    await userEvent.setup().click(screen.getByRole('button', { name: 'Close' }));

    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('renders nothing without a selected walker', () => {
    render(<WalkerSheet walker={null} open={false} onOpenChange={vi.fn()} />);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
