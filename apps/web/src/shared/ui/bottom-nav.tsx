import { type LucideIcon } from 'lucide-react';
import Link from 'next/link';

import { cn } from '@/shared/lib/cn';

export interface BottomNavItem {
  readonly href: string;
  readonly label: string;
  readonly icon: LucideIcon;
}

interface BottomNavProps {
  readonly items: readonly BottomNavItem[];
  /** The current pathname; the `(app)` layout passes `usePathname()`. */
  readonly currentPath: string;
  readonly className?: string;
}

/** A section stays highlighted on its nested pages (`/messages/123` → Messages). */
export function isCurrentSection(href: string, currentPath: string): boolean {
  return currentPath === href || currentPath.startsWith(`${href}/`);
}

/** Mobile tab bar for the main app sections. */
export function BottomNav({ items, currentPath, className }: BottomNavProps) {
  return (
    <nav
      aria-label="Main"
      className={cn('border-t bg-card pb-[env(safe-area-inset-bottom)]', className)}
    >
      <ul className="mx-auto flex max-w-lg">
        {items.map(({ href, label, icon: Icon }) => {
          const isCurrent = isCurrentSection(href, currentPath);
          return (
            <li key={href} className="flex-1">
              <Link
                href={href}
                aria-current={isCurrent ? 'page' : undefined}
                className={cn(
                  'flex min-h-14 flex-col items-center justify-center gap-1 text-xs font-semibold transition-colors',
                  isCurrent ? 'text-primary' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <Icon aria-hidden className="size-6" />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
