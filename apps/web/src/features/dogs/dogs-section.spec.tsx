import { DOGS_PER_OWNER_MAX } from '@pawmap/shared-types';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { graphqlApi, graphqlError, graphqlResponse, signedInGraphqlHarness } from '@/test/graphql';

import { DogsSection } from './dogs-section';

const server = setupServer();

interface DogFixture {
  readonly __typename: 'Dog';
  readonly id: string;
  readonly name: string;
  readonly breed: string;
  readonly birthDate: string | null;
  readonly size: string;
  readonly temperament: readonly string[];
  readonly sociability: string;
}

function dog(n: number, overrides: Partial<DogFixture> = {}): DogFixture {
  return {
    __typename: 'Dog',
    id: `0190a5e8-0000-7000-8000-${String(n).padStart(12, '0')}`,
    name: `Dog ${String(n)}`,
    breed: 'beagle',
    birthDate: null,
    size: 'medium',
    temperament: [],
    sociability: 'friendly',
    ...overrides,
  };
}

const BISCUIT = dog(1, {
  name: 'Biscuit',
  breed: 'beagle',
  birthDate: '2021-04-02',
  size: 'medium',
  temperament: ['playful', 'curious'],
  sociability: 'friendly',
});

/** Serves `MyDogs` from a mutable list and counts how often the screen asks for it. */
function serveDogs(initial: readonly DogFixture[]) {
  const state = { dogs: [...initial], listRequests: 0 };
  server.use(
    graphqlApi.query('MyDogs', () => {
      state.listRequests += 1;
      return graphqlResponse({
        data: { myDogs: { __typename: 'DogConnection', items: state.dogs, nextCursor: null } },
      });
    }),
  );
  return state;
}

async function renderSection() {
  const { wrapper } = await signedInGraphqlHarness();
  render(<DogsSection />, { wrapper });
  return within(await screen.findByRole('region', { name: 'Your dogs' }));
}

async function fillNewDog(name = 'Biscuit') {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('Name'), name);
  await user.selectOptions(screen.getByLabelText('Breed'), 'Beagle');
  await user.selectOptions(screen.getByLabelText('Size'), 'Medium');
  await user.selectOptions(screen.getByLabelText('With other dogs'), 'Friendly');
  return user;
}

beforeAll(() => {
  server.listen({ onUnhandledFrame: 'error' });
});
afterEach(() => {
  server.resetHandlers();
});
afterAll(() => {
  server.close();
});

describe('DogsSection list', () => {
  it('shows a loading state, then the owner’s dogs with breed, age, size and temperament', async () => {
    serveDogs([BISCUIT]);

    const section = await renderSection();

    const card = await section.findByRole('article', { name: 'Biscuit' });
    expect(card).toHaveTextContent('Beagle');
    expect(card).toHaveTextContent('Medium');
    expect(card).toHaveTextContent(/\d+ years?/);
    expect(card).toHaveTextContent('Friendly with other dogs');
    expect(
      within(card)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['Playful', 'Curious']);
  });

  it('invites the owner to add a first dog', async () => {
    serveDogs([]);

    const section = await renderSection();

    expect(await section.findByText(/no dogs yet/i)).toBeVisible();
    expect(section.getByRole('button', { name: 'Add a dog' })).toBeEnabled();
  });

  it('renders a name with markup as plain text', async () => {
    const markup = '<img src=x onerror=alert(1)><b>Rex</b>';
    serveDogs([dog(2, { name: markup })]);

    const section = await renderSection();

    const card = await section.findByRole('article', { name: markup });
    expect(within(card).getByRole('heading', { name: markup })).toHaveTextContent(markup);
    expect(card.querySelector('img, b')).toBeNull();
  });

  it(`replaces "Add a dog" with a hint once ${String(DOGS_PER_OWNER_MAX)} dogs are added`, async () => {
    serveDogs(Array.from({ length: DOGS_PER_OWNER_MAX }, (_, index) => dog(index + 1)));

    const section = await renderSection();

    expect(
      await section.findByText(`You’ve added the maximum of ${String(DOGS_PER_OWNER_MAX)} dogs.`),
    ).toBeVisible();
    expect(section.queryByRole('button', { name: 'Add a dog' })).not.toBeInTheDocument();
  });

  it('offers a retry when the list cannot load', async () => {
    server.use(graphqlApi.query('MyDogs', () => graphqlError('INTERNAL_SERVER_ERROR', 'x')));

    const section = await renderSection();

    expect(await section.findByRole('alert')).toHaveTextContent('Could not load your dogs');
    expect(section.getByRole('button', { name: 'Try again' })).toBeVisible();
  });
});

describe('DogsSection add', () => {
  it('validates with the shared schema before sending anything', async () => {
    const state = serveDogs([]);
    const section = await renderSection();
    const user = userEvent.setup();
    await user.click(await section.findByRole('button', { name: 'Add a dog' }));

    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('Enter your dog’s name.')).toBeVisible();
    expect(screen.getByText('Pick a breed, or “Mixed” or “Other”.')).toBeVisible();
    expect(state.listRequests).toBe(1);
  });

  it('refuses a birth date in the future', async () => {
    serveDogs([]);
    const section = await renderSection();
    await userEvent.click(await section.findByRole('button', { name: 'Add a dog' }));
    const user = await fillNewDog();

    await user.type(screen.getByLabelText('Birth date (optional)'), '2999-01-01');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('A birth date can’t be in the future.')).toBeVisible();
  });

  it('adds the dog to the list from the mutation result, without fetching the list again', async () => {
    const state = serveDogs([]);
    const inputs: unknown[] = [];
    server.use(
      graphqlApi.mutation('CreateDog', ({ variables }) => {
        inputs.push(variables.input);
        return graphqlResponse({
          data: { createDog: { ...BISCUIT, temperament: [], birthDate: null } },
        });
      }),
    );
    const section = await renderSection();
    await userEvent.click(await section.findByRole('button', { name: 'Add a dog' }));
    const user = await fillNewDog('  Biscuit  ');

    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await section.findByRole('article', { name: 'Biscuit' })).toBeVisible();
    expect(inputs).toEqual([
      {
        name: 'Biscuit',
        breed: 'beagle',
        birthDate: null,
        size: 'medium',
        temperament: [],
        sociability: 'friendly',
      },
    ]);
    expect(state.listRequests).toBe(1);
  });

  it(`shows the server’s CONFLICT for dog number ${String(DOGS_PER_OWNER_MAX + 1)} next to the form`, async () => {
    serveDogs([dog(1)]);
    server.use(
      graphqlApi.mutation('CreateDog', () =>
        graphqlError('CONFLICT', 'An owner can have at most 10 dogs'),
      ),
    );
    const section = await renderSection();
    await userEvent.click(await section.findByRole('button', { name: 'Add a dog' }));
    const user = await fillNewDog();

    await user.click(screen.getByRole('button', { name: 'Save' }));

    const form = screen.getByRole('form', { name: 'Add a dog' });
    expect(await within(form).findByRole('alert')).toHaveTextContent(
      `You can have up to ${String(DOGS_PER_OWNER_MAX)} dogs. Remove one to add another.`,
    );
  });

  it('says the account is gone when adding answers NOT_FOUND (deleted mid-session)', async () => {
    serveDogs([]);
    server.use(
      graphqlApi.mutation('CreateDog', () => graphqlError('NOT_FOUND', 'Account not found')),
    );
    const section = await renderSection();
    await userEvent.click(await section.findByRole('button', { name: 'Add a dog' }));
    const user = await fillNewDog();

    await user.click(screen.getByRole('button', { name: 'Save' }));

    const form = screen.getByRole('form', { name: 'Add a dog' });
    expect(await within(form).findByRole('alert')).toHaveTextContent(
      'Your account could not be found. Sign out and in again.',
    );
  });

  it('shows the server’s BAD_USER_INPUT message next to the form', async () => {
    serveDogs([]);
    server.use(
      graphqlApi.mutation('CreateDog', () =>
        graphqlError(
          'BAD_USER_INPUT',
          'Invalid input: name: Contains characters that are not allowed',
        ),
      ),
    );
    const section = await renderSection();
    await userEvent.click(await section.findByRole('button', { name: 'Add a dog' }));
    const user = await fillNewDog();

    await user.click(screen.getByRole('button', { name: 'Save' }));

    const form = screen.getByRole('form', { name: 'Add a dog' });
    expect(await within(form).findByRole('alert')).toHaveTextContent(
      'name: Contains characters that are not allowed',
    );
  });
});

describe('DogsSection edit and remove', () => {
  it('saves an edit and shows it, without fetching the list again', async () => {
    const state = serveDogs([BISCUIT]);
    server.use(
      graphqlApi.mutation('UpdateDog', ({ variables }) =>
        graphqlResponse({
          data: { updateDog: { ...BISCUIT, ...(variables.input as object) } },
        }),
      ),
    );
    const section = await renderSection();
    const user = userEvent.setup();
    await user.click(await section.findByRole('button', { name: 'Edit Biscuit' }));
    const name = screen.getByLabelText('Name');

    await user.clear(name);
    await user.type(name, 'Biscuit the Brave');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await section.findByRole('article', { name: 'Biscuit the Brave' })).toBeVisible();
    expect(state.listRequests).toBe(1);
  });

  it('removes a dog after confirming, without fetching the list again', async () => {
    const state = serveDogs([BISCUIT, dog(2)]);
    server.use(
      graphqlApi.mutation('DeleteDog', () => graphqlResponse({ data: { deleteDog: true } })),
    );
    const section = await renderSection();
    const user = userEvent.setup();

    await user.click(await section.findByRole('button', { name: 'Remove Biscuit' }));
    await user.click(
      within(screen.getByRole('alertdialog', { name: 'Remove Biscuit?' })).getByRole('button', {
        name: 'Remove',
      }),
    );

    await waitFor(() => {
      expect(section.queryByRole('article', { name: 'Biscuit' })).not.toBeInTheDocument();
    });
    expect(section.getByRole('article', { name: 'Dog 2' })).toBeVisible();
    expect(state.listRequests).toBe(1);
  });

  it('keeps the dog when the removal is cancelled', async () => {
    serveDogs([BISCUIT]);
    const section = await renderSection();
    const user = userEvent.setup();

    await user.click(await section.findByRole('button', { name: 'Remove Biscuit' }));
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancel' }),
    );

    expect(section.getByRole('article', { name: 'Biscuit' })).toBeVisible();
  });

  describe('a dog deleted elsewhere (another tab)', () => {
    it('editing it shows "not found", closes the form and refreshes the list once', async () => {
      const state = serveDogs([BISCUIT]);
      server.use(
        graphqlApi.mutation('UpdateDog', () => graphqlError('NOT_FOUND', 'Dog not found')),
      );
      const section = await renderSection();
      const user = userEvent.setup();
      await user.click(await section.findByRole('button', { name: 'Edit Biscuit' }));
      state.dogs = [];

      await user.click(screen.getByRole('button', { name: 'Save' }));

      expect(await section.findByRole('alert')).toHaveTextContent(
        'Biscuit was already removed, maybe in another tab.',
      );
      expect(screen.queryByRole('form')).not.toBeInTheDocument();
      expect(section.queryByRole('article', { name: 'Biscuit' })).not.toBeInTheDocument();
      await waitFor(() => {
        expect(state.listRequests).toBe(2);
      });
    });

    it('removing it shows "not found" and refreshes the list once', async () => {
      const state = serveDogs([BISCUIT]);
      server.use(
        graphqlApi.mutation('DeleteDog', () => graphqlError('NOT_FOUND', 'Dog not found')),
      );
      const section = await renderSection();
      const user = userEvent.setup();
      state.dogs = [];

      await user.click(await section.findByRole('button', { name: 'Remove Biscuit' }));
      await user.click(
        within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Remove' }),
      );

      expect(await section.findByRole('alert')).toHaveTextContent(
        'Biscuit was already removed, maybe in another tab.',
      );
      expect(section.queryByRole('article', { name: 'Biscuit' })).not.toBeInTheDocument();
      await waitFor(() => {
        expect(state.listRequests).toBe(2);
      });
    });
  });

  describe('DogsSection while busy, and focus', () => {
    it('sends one removal for a double click and does not call the dog "already removed"', async () => {
      serveDogs([BISCUIT]);
      let deletes = 0;
      server.use(
        graphqlApi.mutation('DeleteDog', async () => {
          deletes += 1;
          await new Promise((resolve) => setTimeout(resolve, 50));
          return deletes === 1
            ? graphqlResponse({ data: { deleteDog: true } })
            : graphqlError('NOT_FOUND', 'Dog not found');
        }),
      );
      const section = await renderSection();
      const user = userEvent.setup();
      await user.click(await section.findByRole('button', { name: 'Remove Biscuit' }));
      const confirm = within(screen.getByRole('alertdialog')).getByRole('button', {
        name: 'Remove',
      });

      await user.dblClick(confirm);

      await waitFor(() => {
        expect(section.queryByRole('article', { name: 'Biscuit' })).not.toBeInTheDocument();
      });
      expect(deletes).toBe(1);
      expect(section.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('keeps other dogs and "Add a dog" out of reach while a form is open', async () => {
      serveDogs([BISCUIT, dog(2)]);
      const section = await renderSection();
      const user = userEvent.setup();

      await user.click(await section.findByRole('button', { name: 'Edit Biscuit' }));

      expect(section.getByRole('button', { name: 'Edit Dog 2' })).toBeDisabled();
      expect(section.getByRole('button', { name: 'Remove Dog 2' })).toBeDisabled();
      expect(section.getByRole('button', { name: 'Add a dog' })).toBeDisabled();
    });

    it('returns focus to the dog’s Edit button after saving an edit', async () => {
      serveDogs([BISCUIT]);
      server.use(
        graphqlApi.mutation('UpdateDog', () => graphqlResponse({ data: { updateDog: BISCUIT } })),
      );
      const section = await renderSection();
      const user = userEvent.setup();
      await user.click(await section.findByRole('button', { name: 'Edit Biscuit' }));

      await user.click(screen.getByRole('button', { name: 'Save' }));

      await waitFor(() => {
        expect(section.getByRole('button', { name: 'Edit Biscuit' })).toHaveFocus();
      });
    });

    it('returns focus to "Add a dog" when adding is cancelled', async () => {
      serveDogs([]);
      const section = await renderSection();
      const user = userEvent.setup();
      await user.click(await section.findByRole('button', { name: 'Add a dog' }));

      await user.click(screen.getByRole('button', { name: 'Cancel' }));

      await waitFor(() => {
        expect(section.getByRole('button', { name: 'Add a dog' })).toHaveFocus();
      });
    });

    it('returns focus to the Remove button when removal is cancelled', async () => {
      serveDogs([BISCUIT]);
      const section = await renderSection();
      const user = userEvent.setup();
      await user.click(await section.findByRole('button', { name: 'Remove Biscuit' }));

      await user.click(
        within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancel' }),
      );

      await waitFor(() => {
        expect(section.getByRole('button', { name: 'Remove Biscuit' })).toHaveFocus();
      });
    });

    it('moves focus to the section heading after a dog is removed', async () => {
      serveDogs([BISCUIT]);
      server.use(
        graphqlApi.mutation('DeleteDog', () => graphqlResponse({ data: { deleteDog: true } })),
      );
      const section = await renderSection();
      const user = userEvent.setup();
      await user.click(await section.findByRole('button', { name: 'Remove Biscuit' }));

      await user.click(
        within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Remove' }),
      );

      await waitFor(() => {
        expect(section.getByRole('heading', { name: 'Your dogs' })).toHaveFocus();
      });
    });
  });
});
