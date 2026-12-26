import { useId } from 'react';

import { type DogFieldsFragment } from '@/graphql/generated/graphql';
import { Badge } from '@/shared/ui/badge';
import { Button } from '@/shared/ui/button';
import { Card } from '@/shared/ui/card';

import {
  BREED_LABELS,
  dogAge,
  SIZE_LABELS,
  SOCIABILITY_LABELS,
  TEMPERAMENT_LABELS,
} from './dog-labels';

export type Dog = DogFieldsFragment;

/** `data-focus` of a dog's Edit button, where focus returns when its form closes. */
export function dogFocusKey(id: string): string {
  return `edit:${id}`;
}

/** `data-focus` of a dog's Remove button, where focus returns when removal is cancelled. */
export function removeFocusKey(id: string): string {
  return `remove:${id}`;
}

interface DogCardProps {
  readonly dog: Dog;
  readonly onEdit: () => void;
  readonly onRemove: () => void;
  /** While another dog's form is open: its unsaved edits must not be swapped away. */
  readonly locked: boolean;
}

/**
 * One dog. Every value is rendered as React text, so a name with markup shows as written and
 * never as HTML (PLAN §1.1; other owners see these cards from step 11).
 */
export function DogCard({ dog, onEdit, onRemove, locked }: DogCardProps) {
  const headingId = useId();
  const facts = [BREED_LABELS[dog.breed], dogAge(dog.birthDate, new Date()), SIZE_LABELS[dog.size]];
  return (
    <Card className="p-0">
      <article aria-labelledby={headingId} className="grid gap-3 p-4">
        <div className="grid gap-1">
          <h3 id={headingId} className="text-lg font-bold break-words">
            {dog.name}
          </h3>
          <p className="text-sm text-muted-foreground">
            {facts.filter((fact) => fact !== null).join(' · ')}
          </p>
          <p className="text-sm">{`${SOCIABILITY_LABELS[dog.sociability]} with other dogs`}</p>
        </div>
        {dog.temperament.length === 0 ? null : (
          <ul aria-label="Temperament" className="flex flex-wrap gap-2">
            {dog.temperament.map((trait) => (
              <li key={trait}>
                <Badge>{TEMPERAMENT_LABELS[trait]}</Badge>
              </li>
            ))}
          </ul>
        )}
        <div className="flex gap-2">
          <Button
            variant="outline"
            onClick={onEdit}
            disabled={locked}
            data-focus={dogFocusKey(dog.id)}
            aria-label={`Edit ${dog.name}`}
          >
            Edit
          </Button>
          <Button
            variant="ghost"
            onClick={onRemove}
            disabled={locked}
            data-focus={removeFocusKey(dog.id)}
            aria-label={`Remove ${dog.name}`}
          >
            Remove
          </Button>
        </div>
      </article>
    </Card>
  );
}
