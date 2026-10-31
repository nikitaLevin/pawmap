import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import {
  BottomSheet,
  BottomSheetContent,
  BottomSheetDescription,
  BottomSheetTitle,
  BottomSheetTrigger,
} from './bottom-sheet';
import { Button } from './button';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from './dialog';

function renderDialog() {
  render(
    <Dialog>
      <DialogTrigger asChild>
        <Button>Block user</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle>Block Rex?</DialogTitle>
        <DialogDescription>You will no longer see each other.</DialogDescription>
      </DialogContent>
    </Dialog>,
  );
}

function renderSheet() {
  render(
    <BottomSheet>
      <BottomSheetTrigger asChild>
        <Button>Start walk</Button>
      </BottomSheetTrigger>
      <BottomSheetContent>
        <BottomSheetTitle>Start a walk</BottomSheetTitle>
        <BottomSheetDescription>Choose how long and who can see you.</BottomSheetDescription>
      </BottomSheetContent>
    </BottomSheet>,
  );
}

describe.each([
  { name: 'Dialog', renderOverlay: renderDialog, trigger: 'Block user', title: 'Block Rex?' },
  { name: 'BottomSheet', renderOverlay: renderSheet, trigger: 'Start walk', title: 'Start a walk' },
])('$name', ({ renderOverlay, trigger, title }) => {
  it('is closed until its trigger is pressed', () => {
    renderOverlay();

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('opens as a dialog named by its title', async () => {
    renderOverlay();

    await userEvent.click(screen.getByRole('button', { name: trigger }));

    expect(screen.getByRole('dialog', { name: title })).toBeInTheDocument();
  });

  it('moves focus into the dialog when it opens', async () => {
    renderOverlay();

    await userEvent.click(screen.getByRole('button', { name: trigger }));

    expect(screen.getByRole('dialog')).toContainElement(document.activeElement as HTMLElement);
  });

  it('closes with the Escape key', async () => {
    renderOverlay();
    await userEvent.click(screen.getByRole('button', { name: trigger }));

    await userEvent.keyboard('{Escape}');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('closes with its labelled close button', async () => {
    renderOverlay();
    await userEvent.click(screen.getByRole('button', { name: trigger }));

    await userEvent.click(screen.getByRole('button', { name: 'Close' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
