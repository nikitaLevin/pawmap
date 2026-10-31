import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { Input } from './input';
import { Label } from './label';
import { NativeSelect } from './native-select';
import { Textarea } from './textarea';

describe('Input', () => {
  it('is reachable through its label and accepts typing', async () => {
    render(
      <>
        <Label htmlFor="name">Dog name</Label>
        <Input id="name" />
      </>,
    );

    await userEvent.type(screen.getByLabelText('Dog name'), 'Biscuit');

    expect(screen.getByLabelText('Dog name')).toHaveValue('Biscuit');
  });

  it('exposes an invalid state to assistive technology', () => {
    render(<Input aria-label="Email" aria-invalid />);

    expect(screen.getByLabelText('Email')).toBeInvalid();
  });
});

describe('Textarea', () => {
  it('is reachable through its label and accepts multi-line text', async () => {
    render(
      <>
        <Label htmlFor="bio">Bio</Label>
        <Textarea id="bio" />
      </>,
    );

    await userEvent.type(screen.getByLabelText('Bio'), 'Loves fetch{enter}Hates rain');

    expect(screen.getByLabelText('Bio')).toHaveValue('Loves fetch\nHates rain');
  });
});

describe('NativeSelect', () => {
  it('lets the user pick an option', async () => {
    render(
      <>
        <Label htmlFor="size">Size</Label>
        <NativeSelect id="size" defaultValue="small">
          <option value="small">Small</option>
          <option value="large">Large</option>
        </NativeSelect>
      </>,
    );

    await userEvent.selectOptions(screen.getByLabelText('Size'), 'Large');

    expect(screen.getByLabelText('Size')).toHaveValue('large');
  });
});
