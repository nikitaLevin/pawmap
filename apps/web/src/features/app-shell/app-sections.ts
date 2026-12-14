import { House, Map, UserRound } from 'lucide-react';

import { type BottomNavItem } from '@/shared/ui/bottom-nav';

/** The `(app)` area's main sections, in bottom-nav order. */
export const APP_SECTIONS: readonly BottomNavItem[] = [
  { href: '/home', label: 'Home', icon: House },
  { href: '/map', label: 'Map', icon: Map },
  { href: '/profile', label: 'Profile', icon: UserRound },
];
