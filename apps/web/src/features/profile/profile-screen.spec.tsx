import { BIO_MAX, INTERESTS_MAX } from '@pawmap/shared-types';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { graphqlApi, graphqlError, graphqlResponse, signedInGraphqlHarness } from '@/test/graphql';

import { ProfileScreen } from './profile-screen';

/** The dogs section on the same screen asks for the owner's dogs; it has none here. */
const server = setupServer(
  graphqlApi.query('MyDogs', () =>
    graphqlResponse({
      data: { myDogs: { __typename: 'DogConnection', items: [], nextCursor: null } },
    }),
  ),
);

const PROFILE = {
  __typename: 'Me',
  id: '0192f5a0-0000-7000-8000-000000000001',
  email: 'alex@example.com',
  displayName: 'Alex',
  bio: 'Two dogs.\nEarly walks.' as string | null,
  interests: ['hiking', 'dog_friendly_cafes'] as string[],
  emailVerified: false,
};

type Profile = typeof PROFILE;

function serveProfile(profile: Profile = PROFILE) {
  server.use(graphqlApi.query('MyProfile', () => graphqlResponse({ data: { me: profile } })));
}

/** Records every `updateMe` input and answers with the profile it would produce. */
function acceptUpdates(inputs: unknown[]) {
  server.use(
    graphqlApi.mutation('UpdateMyProfile', ({ variables }) => {
      const input = variables.input as Partial<Profile>;
      inputs.push(input);
      return graphqlResponse({ data: { updateMe: { ...PROFILE, ...input } } });
    }),
  );
}

async function renderScreen() {
  const { wrapper } = await signedInGraphqlHarness();
  render(<ProfileScreen />, { wrapper });
  return within(await screen.findByRole('main'));
}

async function openEditor() {
  const main = await renderScreen();
  await userEvent.click(await main.findByRole('button', { name: 'Edit profile' }));
  return main;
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

describe('ProfileScreen view', () => {
  it('shows a loading state, then the owner’s profile', async () => {
    serveProfile();
    const { wrapper } = await signedInGraphqlHarness();

    render(<ProfileScreen />, { wrapper });

    // The dogs section below has its own loading status.
    expect(
      screen
        .getAllByRole('status')
        .some((status) => status.textContent.includes('Loading your profile')),
    ).toBe(true);
    expect(await screen.findByRole('heading', { name: 'Alex' })).toBeVisible();
    expect(screen.getByText('alex@example.com')).toBeVisible();
    expect(screen.getByText('Email not verified')).toBeVisible();
    const interests = screen.getByRole('list', { name: 'Interests' });
    expect(
      within(interests)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['Hiking', 'Dog-friendly cafés']);
  });

  it('renders the bio as plain text, keeping its line breaks', async () => {
    serveProfile();
    const main = await renderScreen();

    const bio = await main.findByTestId('profile-bio');

    expect(bio.textContent).toBe('Two dogs.\nEarly walks.');
    expect(bio).toHaveClass('whitespace-pre-line');
  });

  it('shows markup in a bio as text and never as HTML', async () => {
    const markup = '<img src=x onerror="window.pwned=1"><b>bold</b>';
    serveProfile({ ...PROFILE, bio: markup });
    const main = await renderScreen();

    const bio = await main.findByTestId('profile-bio');

    expect(bio.textContent).toBe(markup);
    expect(bio.querySelector('img, b')).toBeNull();
  });

  it('says when there is no bio or interest yet, and hides the badge once verified', async () => {
    serveProfile({ ...PROFILE, bio: null, interests: [], emailVerified: true });
    const main = await renderScreen();

    expect(await main.findByText('No bio yet.')).toBeVisible();
    expect(main.getByText('No interests yet.')).toBeVisible();
    expect(main.queryByText('Email not verified')).toBeNull();
  });

  it('offers a retry when the profile cannot be loaded', async () => {
    server.use(graphqlApi.query('MyProfile', () => HttpResponse.error()));
    const main = await renderScreen();

    expect(await main.findByRole('alert')).toHaveTextContent('Could not load your profile');
    serveProfile();
    await userEvent.click(main.getByRole('button', { name: 'Try again' }));

    expect(await main.findByRole('heading', { name: 'Alex' })).toBeVisible();
  });

  it('has the System / Light / Dark switch under Appearance', async () => {
    serveProfile();
    const main = await renderScreen();
    const appearance = main.getByRole('region', { name: 'Appearance' });

    await userEvent.click(await within(appearance).findByRole('radio', { name: 'Dark' }));

    expect(document.documentElement).toHaveClass('dark');
    expect(within(appearance).getByRole('radio', { name: 'Dark' })).toBeChecked();
  });
});

describe('ProfileScreen editing', () => {
  it('starts from the current values', async () => {
    serveProfile();
    const main = await openEditor();

    expect(main.getByLabelText('Name')).toHaveValue('Alex');
    expect(main.getByLabelText('About you')).toHaveValue('Two dogs.\nEarly walks.');
    expect(main.getByRole('checkbox', { name: 'Hiking' })).toBeChecked();
    expect(main.getByRole('checkbox', { name: 'Travel' })).not.toBeChecked();
  });

  it('saves name, bio and interests and shows the saved profile', async () => {
    serveProfile();
    const inputs: unknown[] = [];
    acceptUpdates(inputs);
    const main = await openEditor();

    await userEvent.clear(main.getByLabelText('Name'));
    await userEvent.type(main.getByLabelText('Name'), '  Sam ');
    await userEvent.clear(main.getByLabelText('About you'));
    await userEvent.click(main.getByRole('checkbox', { name: 'Hiking' }));
    await userEvent.click(main.getByRole('checkbox', { name: 'Travel' }));
    await userEvent.click(main.getByRole('button', { name: 'Save' }));

    expect(await main.findByRole('heading', { name: 'Sam' })).toBeVisible();
    expect(inputs).toEqual([
      { displayName: 'Sam', bio: null, interests: ['dog_friendly_cafes', 'travel'] },
    ]);
    expect(main.getByText('No bio yet.')).toBeVisible();
  });

  it('explains an empty name without calling the API', async () => {
    serveProfile();
    const inputs: unknown[] = [];
    acceptUpdates(inputs);
    const main = await openEditor();

    await userEvent.clear(main.getByLabelText('Name'));
    await userEvent.click(main.getByRole('button', { name: 'Save' }));

    expect(await main.findByText('Enter your name.')).toBeVisible();
    expect(inputs).toEqual([]);
  });

  it('explains a bio over the limit', async () => {
    serveProfile({ ...PROFILE, bio: null });
    const main = await openEditor();

    await userEvent.click(main.getByLabelText('About you'));
    await userEvent.paste('x'.repeat(BIO_MAX + 1));
    await userEvent.click(main.getByRole('button', { name: 'Save' }));

    expect(await main.findByText(`Use at most ${String(BIO_MAX)} characters.`)).toBeVisible();
  });

  it(`allows at most ${String(INTERESTS_MAX)} interests`, async () => {
    serveProfile({ ...PROFILE, interests: [] });
    const main = await openEditor();
    const boxes = main.getAllByRole('checkbox');

    for (const box of boxes.slice(0, INTERESTS_MAX)) {
      await userEvent.click(box);
    }

    expect(
      main.getByText(`${String(INTERESTS_MAX)} of ${String(INTERESTS_MAX)} picked`),
    ).toBeVisible();
    boxes.slice(INTERESTS_MAX).forEach((box) => {
      expect(box).toBeDisabled();
    });
    expect(boxes[0]).toBeEnabled();
  });

  it('shows the API’s message for input it refused, inside the form', async () => {
    serveProfile();
    server.use(
      graphqlApi.mutation('UpdateMyProfile', () =>
        graphqlError(
          'BAD_USER_INPUT',
          'Invalid input: displayName: Contains characters that are not allowed',
        ),
      ),
    );
    const main = await openEditor();

    await userEvent.click(main.getByRole('button', { name: 'Save' }));

    const form = main.getByRole('form', { name: 'Edit profile' });
    expect(await within(form).findByRole('alert')).toHaveTextContent(
      'Contains characters that are not allowed',
    );
  });

  it('asks the owner to slow down when the API rate-limits saves', async () => {
    serveProfile();
    server.use(
      graphqlApi.mutation('UpdateMyProfile', () =>
        graphqlError('RATE_LIMITED', 'Too many requests'),
      ),
    );
    const main = await openEditor();

    await userEvent.click(main.getByRole('button', { name: 'Save' }));

    expect(await main.findByRole('alert')).toHaveTextContent(
      'You’re saving too often. Wait a minute and try again.',
    );
  });

  it('keeps internals out of the message when the save fails for another reason', async () => {
    serveProfile();
    server.use(graphqlApi.mutation('UpdateMyProfile', () => HttpResponse.error()));
    const main = await openEditor();

    await userEvent.click(main.getByRole('button', { name: 'Save' }));

    expect(await main.findByRole('alert')).toHaveTextContent(
      'Could not save your profile. Check your connection and try again.',
    );
  });

  it('cancels without saving', async () => {
    serveProfile();
    const inputs: unknown[] = [];
    acceptUpdates(inputs);
    const main = await openEditor();

    await userEvent.type(main.getByLabelText('Name'), 'zzz');
    await userEvent.click(main.getByRole('button', { name: 'Cancel' }));

    await waitFor(() => {
      expect(main.getByRole('heading', { name: 'Alex' })).toBeVisible();
    });
    expect(inputs).toEqual([]);
  });

  it('moves focus into the form on Edit and back to the Edit button on Cancel', async () => {
    serveProfile();
    const main = await renderScreen();
    const edit = await main.findByRole('button', { name: 'Edit profile' });
    expect(edit).not.toHaveFocus();

    await userEvent.click(edit);
    expect(main.getByLabelText('Name')).toHaveFocus();

    await userEvent.click(main.getByRole('button', { name: 'Cancel' }));
    expect(await main.findByRole('button', { name: 'Edit profile' })).toHaveFocus();
  });

  it('returns focus to the Edit button after saving', async () => {
    serveProfile();
    acceptUpdates([]);
    const main = await openEditor();

    await userEvent.click(main.getByRole('button', { name: 'Save' }));

    expect(await main.findByRole('button', { name: 'Edit profile' })).toHaveFocus();
  });
});
