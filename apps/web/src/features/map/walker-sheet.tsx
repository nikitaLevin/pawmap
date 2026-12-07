'use client';

import { Clock } from 'lucide-react';
import { useId } from 'react';

import { Badge } from '@/shared/ui/badge';
import {
  BottomSheet,
  BottomSheetContent,
  BottomSheetDescription,
  BottomSheetTitle,
} from '@/shared/ui/bottom-sheet';
import { Button } from '@/shared/ui/button';

import { type DemoWalker } from './demo-walkers';
import { DogAvatar } from './dog-avatar';
import { PREVIEW_LABEL } from './preview-label';

interface WalkerSheetProps {
  /** Kept while the sheet closes, so the card does not vanish mid-animation. */
  readonly walker: DemoWalker | null;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}

/** The dog card a marker opens. "Say hi" (a friend request) arrives in step 19. */
export function WalkerSheet({ walker, open, onOpenChange }: WalkerSheetProps) {
  const hintId = useId();
  if (walker === null) {
    return null;
  }
  const { dog, owner, walkingForMin } = walker;
  return (
    <BottomSheet open={open} onOpenChange={onOpenChange}>
      <BottomSheetContent
        // The container takes focus only to start reading there; its controls keep their ring.
        className="outline-none"
        // Radix would focus the first button, the ×, since "Say hi" is disabled. Focus the card
        // instead: screen readers start with the dog's name and no button looks pressed.
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          if (event.currentTarget instanceof HTMLElement) {
            event.currentTarget.focus();
          }
        }}
      >
        <div className="flex items-center gap-4">
          <DogAvatar dog={dog} className="size-16" />
          <div className="grid gap-1">
            <BottomSheetTitle>{dog.name}</BottomSheetTitle>
            <BottomSheetDescription>
              {dog.breed} · with {owner.name}
            </BottomSheetDescription>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge variant="solid">
            <Clock aria-hidden />
            Walking for {walkingForMin} min
          </Badge>
          <Badge variant="outline">{PREVIEW_LABEL}</Badge>
        </div>
        <p>{dog.bio}</p>
        <div className="grid gap-2">
          <Button size="lg" disabled aria-describedby={hintId}>
            Say hi
          </Button>
          <p id={hintId} className="text-center text-sm text-muted-foreground">
            Coming soon: say hi and send a friend request right from the map.
          </p>
        </div>
      </BottomSheetContent>
    </BottomSheet>
  );
}
