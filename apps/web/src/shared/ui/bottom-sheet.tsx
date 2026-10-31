'use client';

import { Dialog as DialogPrimitive } from 'radix-ui';
import { type ComponentProps } from 'react';

import { cn } from '@/shared/lib/cn';

import { DialogCloseButton, DialogOverlay } from './dialog';

/**
 * A modal panel that slides up from the bottom edge (mobile pattern for the start-walk and
 * user sheets). It is a Radix dialog underneath, so focus trapping, Escape and screen-reader
 * semantics come for free.
 */
export const BottomSheet = DialogPrimitive.Root;
export const BottomSheetTrigger = DialogPrimitive.Trigger;
export const BottomSheetClose = DialogPrimitive.Close;

export function BottomSheetContent({
  className,
  children,
  ...props
}: ComponentProps<typeof DialogPrimitive.Content>) {
  return (
    <DialogPrimitive.Portal>
      <DialogOverlay />
      <DialogPrimitive.Content
        className={cn(
          'fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[85dvh] w-full max-w-lg flex-col gap-4 overflow-y-auto rounded-t-xl border-t bg-popover px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-popover-foreground shadow-lg data-[state=closed]:animate-out data-[state=closed]:slide-out-to-bottom data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom motion-reduce:animate-none',
          className,
        )}
        {...props}
      >
        <div aria-hidden className="mx-auto h-1.5 w-10 shrink-0 rounded-full bg-muted" />
        {children}
        <DialogCloseButton />
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

export function BottomSheetTitle({
  className,
  ...props
}: ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      className={cn('pr-10 text-lg font-bold leading-tight', className)}
      {...props}
    />
  );
}

export function BottomSheetDescription({
  className,
  ...props
}: ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      className={cn('text-sm text-muted-foreground', className)}
      {...props}
    />
  );
}
