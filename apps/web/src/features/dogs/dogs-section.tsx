'use client';

import { type ApolloCache } from '@apollo/client';
import { useApolloClient, useMutation, useQuery } from '@apollo/client/react';
import { DOGS_PER_OWNER_MAX } from '@pawmap/shared-types';
import { useEffect, useId, useRef, useState } from 'react';

import { FormAlert } from '@/shared/forms/form-field';
import { Button } from '@/shared/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/ui/dialog';
import { Skeleton } from '@/shared/ui/skeleton';
import { toast } from '@/shared/ui/toaster';

import { type Dog, DogCard, dogFocusKey, removeFocusKey } from './dog-card';
import { dogGoneMessage, dogMutationFailure } from './dog-errors';
import { DogForm } from './dog-form';
import { DELETE_DOG_MUTATION, MY_DOGS_QUERY } from './dogs.documents';

type Editor =
  | { readonly kind: 'closed' }
  | { readonly kind: 'add' }
  | { readonly kind: 'edit'; readonly dog: Dog };

const CLOSED: Editor = { kind: 'closed' };

/** Removes `Dog:<id>` and every list reference to it from the normalised cache. */
function evictDog(cache: ApolloCache, id: string): void {
  const cacheId = cache.identify({ __typename: 'Dog', id });
  if (cacheId !== undefined) {
    cache.evict({ id: cacheId });
    cache.gc();
  }
}

/** A focus target inside the section, by `data-focus`: the heading, "Add a dog", or an Edit button. */
const HEADING_FOCUS = 'heading';
const ADD_FOCUS = 'add';

interface Removal {
  readonly dog: Dog;
  /** False while the dialog closes; the dog stays, so its title does not flash away. */
  readonly open: boolean;
  readonly pending: boolean;
}

/**
 * "Your dogs" on the profile screen: the list, the add and edit form, and removal. Mutations
 * update Apollo's cache from their results; only a dog found gone (another tab removed it)
 * refetches the list, once. Focus returns to the control that opened a form, or to the
 * heading when that control is gone, so keyboard and screen-reader users keep their place.
 */
export function DogsSection() {
  const headingId = useId();
  const sectionRef = useRef<HTMLElement>(null);
  const client = useApolloClient();
  const { data, error, refetch } = useQuery(MY_DOGS_QUERY);
  const [deleteDog] = useMutation(DELETE_DOG_MUTATION);
  const [editor, setEditor] = useState<Editor>(CLOSED);
  const [removal, setRemoval] = useState<Removal | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // Where focus goes after the next render. Every request comes with a state change (closing a
  // form or the dialog), so that render follows; a ref keeps the effect free of state updates.
  const focusTarget = useRef<string | null>(null);
  const setFocusTarget = (key: string): void => {
    focusTarget.current = key;
  };

  useEffect(() => {
    const key = focusTarget.current;
    if (key === null) {
      return;
    }
    focusTarget.current = null;
    const target =
      sectionRef.current?.querySelector<HTMLElement>(`[data-focus="${key}"]`) ??
      sectionRef.current?.querySelector<HTMLElement>(`[data-focus="${HEADING_FOCUS}"]`);
    target?.focus();
  });

  const closeEditor = (): void => {
    setFocusTarget(editor.kind === 'edit' ? dogFocusKey(editor.dog.id) : ADD_FOCUS);
    setEditor(CLOSED);
  };

  /** Drops the dog from the cache, says why, and syncs the list with the server once. */
  const forget = (dog: Dog): void => {
    evictDog(client.cache, dog.id);
    setEditor(CLOSED);
    setRemoval((current) => (current === null ? null : { ...current, open: false }));
    setNotice(dogGoneMessage(dog.name));
    setFocusTarget(HEADING_FOCUS);
    refetch().catch(() => undefined);
  };

  const remove = async (dog: Dog): Promise<void> => {
    setRemoval({ dog, open: true, pending: true });
    try {
      await deleteDog({
        variables: { id: dog.id },
        update: (cache) => {
          evictDog(cache, dog.id);
        },
      });
      setRemoval({ dog, open: false, pending: false });
      setFocusTarget(HEADING_FOCUS);
      toast.success(`${dog.name} removed`);
    } catch (failure: unknown) {
      const outcome = dogMutationFailure(failure);
      if (outcome.kind === 'not-found') {
        forget(dog);
        return;
      }
      setRemoval({ dog, open: false, pending: false });
      setNotice(outcome.message);
    }
  };

  return (
    <section ref={sectionRef} aria-labelledby={headingId} className="grid gap-4">
      <h2
        id={headingId}
        tabIndex={-1}
        data-focus={HEADING_FOCUS}
        className="text-lg font-bold outline-none"
      >
        Your dogs
      </h2>
      <FormAlert message={notice} />
      <DogsBody
        dogs={data?.myDogs.items}
        failed={error !== undefined}
        editor={editor}
        onRetry={() => {
          refetch().catch(() => undefined);
        }}
        onEditor={(next) => {
          setNotice(null);
          setEditor(next);
        }}
        onClose={closeEditor}
        onRemove={(dog) => {
          setNotice(null);
          setRemoval({ dog, open: true, pending: false });
        }}
        onGone={forget}
      />
      <RemoveDialog
        removal={removal}
        onCancel={() => {
          if (removal !== null) {
            setFocusTarget(removeFocusKey(removal.dog.id));
          }
          setRemoval((current) => (current === null ? null : { ...current, open: false }));
        }}
        onConfirm={(dog) => {
          if (removal?.pending !== true) {
            void remove(dog);
          }
        }}
      />
    </section>
  );
}

interface DogsBodyProps {
  readonly dogs: readonly Dog[] | undefined;
  readonly failed: boolean;
  readonly editor: Editor;
  readonly onRetry: () => void;
  readonly onEditor: (editor: Editor) => void;
  readonly onClose: () => void;
  readonly onRemove: (dog: Dog) => void;
  readonly onGone: (dog: Dog) => void;
}

function DogsBody({
  dogs,
  failed,
  editor,
  onRetry,
  onEditor,
  onClose,
  onRemove,
  onGone,
}: DogsBodyProps) {
  if (dogs === undefined) {
    return failed ? <LoadFailed onRetry={onRetry} /> : <Loading />;
  }
  const locked = editor.kind !== 'closed';
  return (
    <>
      {dogs.length === 0 && editor.kind !== 'add' ? (
        <p className="text-sm text-muted-foreground">
          No dogs yet. Add your first dog so other owners know who they’ll meet.
        </p>
      ) : null}
      <ul className="grid gap-3">
        {dogs.map((dog) => (
          <li key={dog.id}>
            {editor.kind === 'edit' && editor.dog.id === dog.id ? (
              <DogForm dog={dog} onDone={onClose} onGone={onGone} />
            ) : (
              <DogCard
                dog={dog}
                onEdit={() => {
                  onEditor({ kind: 'edit', dog });
                }}
                onRemove={() => {
                  onRemove(dog);
                }}
                locked={locked}
              />
            )}
          </li>
        ))}
      </ul>
      <AddDog
        atLimit={dogs.length >= DOGS_PER_OWNER_MAX}
        adding={editor.kind === 'add'}
        locked={locked}
        onAdd={() => {
          onEditor({ kind: 'add' });
        }}
        onDone={onClose}
        onGone={onGone}
      />
    </>
  );
}

interface AddDogProps {
  readonly atLimit: boolean;
  readonly adding: boolean;
  readonly locked: boolean;
  readonly onAdd: () => void;
  readonly onDone: () => void;
  readonly onGone: (dog: Dog) => void;
}

/** The add form, its button, or (at the server's limit) a hint instead. */
function AddDog({ atLimit, adding, locked, onAdd, onDone, onGone }: AddDogProps) {
  if (adding) {
    return <DogForm onDone={onDone} onGone={onGone} />;
  }
  if (atLimit) {
    return (
      <p className="text-sm text-muted-foreground">
        {`You’ve added the maximum of ${String(DOGS_PER_OWNER_MAX)} dogs.`}
      </p>
    );
  }
  return (
    <Button variant="outline" onClick={onAdd} disabled={locked} data-focus={ADD_FOCUS}>
      Add a dog
    </Button>
  );
}

interface RemoveDialogProps {
  readonly removal: Removal | null;
  readonly onCancel: () => void;
  readonly onConfirm: (dog: Dog) => void;
}

/**
 * Asks before removing, as an `alertdialog`: the action cannot be undone, so a click outside
 * does not dismiss it, and both buttons wait while the removal is in flight (a second click
 * would otherwise find the dog gone and report it "already removed").
 */
function RemoveDialog({ removal, onCancel, onConfirm }: RemoveDialogProps) {
  const pending = removal?.pending === true;
  return (
    <Dialog
      open={removal?.open === true}
      onOpenChange={(open) => {
        if (!open && !pending) {
          onCancel();
        }
      }}
    >
      {removal === null ? null : (
        <DialogContent
          role="alertdialog"
          onPointerDownOutside={(event) => {
            event.preventDefault();
          }}
          onCloseAutoFocus={(event) => {
            // The section moves focus itself: to the Remove button, or the heading once the
            // dog's card is gone (Radix would aim for an element that no longer exists).
            event.preventDefault();
          }}
        >
          <DialogHeader>
            <DialogTitle className="break-words">{`Remove ${removal.dog.name}?`}</DialogTitle>
            <DialogDescription>Their profile is deleted. This can’t be undone.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline" disabled={pending}>
                Cancel
              </Button>
            </DialogClose>
            <Button
              variant="destructive"
              disabled={pending}
              onClick={() => {
                onConfirm(removal.dog);
              }}
            >
              {pending ? 'Removing…' : 'Remove'}
            </Button>
          </DialogFooter>
        </DialogContent>
      )}
    </Dialog>
  );
}

function LoadFailed({ onRetry }: { readonly onRetry: () => void }) {
  return (
    <div className="grid gap-3">
      <p role="alert">Could not load your dogs. Check your connection and try again.</p>
      <Button variant="outline" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}

function Loading() {
  return (
    <div role="status" className="grid gap-3">
      <span className="sr-only">Loading your dogs…</span>
      <Skeleton className="h-24 w-full" />
    </div>
  );
}
