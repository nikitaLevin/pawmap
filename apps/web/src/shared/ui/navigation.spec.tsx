import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { House, MessageCircle, Users } from 'lucide-react';
import { describe, expect, it } from 'vitest';

import { BottomNav, type BottomNavItem } from './bottom-nav';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './tabs';

describe('Tabs', () => {
  function renderTabs() {
    render(
      <Tabs defaultValue="incoming">
        <TabsList aria-label="Friend requests">
          <TabsTrigger value="incoming">Incoming</TabsTrigger>
          <TabsTrigger value="outgoing">Outgoing</TabsTrigger>
        </TabsList>
        <TabsContent value="incoming">Requests to you</TabsContent>
        <TabsContent value="outgoing">Requests you sent</TabsContent>
      </Tabs>,
    );
  }

  it('shows the default panel first', () => {
    renderTabs();

    expect(screen.getByRole('tabpanel')).toHaveTextContent('Requests to you');
    expect(screen.getByRole('tab', { name: 'Incoming' })).toHaveAttribute('aria-selected', 'true');
  });

  it('switches panels when another tab is pressed', async () => {
    renderTabs();

    await userEvent.click(screen.getByRole('tab', { name: 'Outgoing' }));

    expect(screen.getByRole('tabpanel')).toHaveTextContent('Requests you sent');
  });

  it('moves between tabs with the arrow keys', async () => {
    renderTabs();
    await userEvent.click(screen.getByRole('tab', { name: 'Incoming' }));

    await userEvent.keyboard('{ArrowRight}');

    expect(screen.getByRole('tab', { name: 'Outgoing' })).toHaveFocus();
  });
});

describe('BottomNav', () => {
  const items: readonly BottomNavItem[] = [
    { href: '/map', label: 'Map', icon: House },
    { href: '/friends', label: 'Friends', icon: Users },
    { href: '/messages', label: 'Messages', icon: MessageCircle },
  ];

  it('is a labelled navigation landmark with a link per item', () => {
    render(<BottomNav items={items} currentPath="/map" />);

    const nav = screen.getByRole('navigation', { name: 'Main' });
    expect(nav).toBeInTheDocument();
    expect(screen.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual([
      '/map',
      '/friends',
      '/messages',
    ]);
  });

  it('marks the current page', () => {
    render(<BottomNav items={items} currentPath="/friends" />);

    expect(screen.getByRole('link', { name: 'Friends' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Map' })).not.toHaveAttribute('aria-current');
  });

  it('keeps a section marked on its nested pages', () => {
    render(<BottomNav items={items} currentPath="/messages/0193-abc" />);

    expect(screen.getByRole('link', { name: 'Messages' })).toHaveAttribute('aria-current', 'page');
  });

  it('does not mark a section whose path is only a prefix of the current one', () => {
    render(<BottomNav items={items} currentPath="/mapping" />);

    expect(screen.getByRole('link', { name: 'Map' })).not.toHaveAttribute('aria-current');
  });
});
